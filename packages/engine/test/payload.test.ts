import { Decrypter, Encrypter, generateX25519Identity, identityToRecipient } from 'age-encryption';
import { describe, expect, test } from 'vitest';
import { EngineError } from '../src/errors.ts';
import { PAYLOAD_NONCE_SIZE, SEALED_CHUNK_SIZE, headerLength } from '../src/format/age.ts';
import { openBatch, sealBatch } from '../src/payload/batch.ts';
import {
	createChunkCipher,
	derivePayloadKey,
	nativeChaChaAvailable,
	type Backend
} from '../src/payload/cipher.ts';
import { batchRange, openLayout, sealLayout } from '../src/payload/layout.ts';
import { CHUNK, concat, randomBytes, sha256Hex } from './helpers.ts';

const SIZES = [
	0,
	1,
	CHUNK - 1,
	CHUNK,
	CHUNK + 1,
	3 * CHUNK - 1,
	3 * CHUNK,
	3 * CHUNK + 1,
	9 * CHUNK + 7
];

const BATCH_CHUNKS = [1, 2, 4];

/** Encrypts with typage and recovers the payload key, so the engine can re-seal with the same key and nonce. */
async function typageReference(size: number) {
	const plain = randomBytes(size);
	const identity = await generateX25519Identity();
	const encrypter = new Encrypter();
	encrypter.addRecipient(await identityToRecipient(identity));
	const file = await encrypter.encrypt(plain);
	const length = headerLength(file)!;
	const decrypter = new Decrypter();
	decrypter.addIdentity(identity);
	const fileKey = await decrypter.decryptHeader(file.subarray(0, length));
	const nonce = file.slice(length, length + PAYLOAD_NONCE_SIZE);

	return {
		plain,
		key: derivePayloadKey(fileKey, nonce),
		payload: file.slice(length + PAYLOAD_NONCE_SIZE)
	};
}

/** typage's payload for a file of each size, made once: every test only reads them. */
const references = new Map(
	await Promise.all(SIZES.map(async (size) => [size, await typageReference(size)] as const))
);

const reference = (size: number) => references.get(size)!;

async function sealAll(
	backend: Backend,
	key: Uint8Array<ArrayBuffer>,
	plain: Uint8Array<ArrayBuffer>,
	batchChunks: number
) {
	const cipher = await createChunkCipher(key, backend);
	const layout = sealLayout(plain.length, batchChunks);
	const parts: Uint8Array[] = [];

	for (let i = 0; i < layout.batches; i++) {
		const range = batchRange(layout, i);
		parts.push(await sealBatch(cipher, plain.subarray(range.start, range.end), range));
	}

	return concat(parts);
}

async function openAll(
	backend: Backend,
	key: Uint8Array<ArrayBuffer>,
	sealed: Uint8Array<ArrayBuffer>,
	batchChunks: number
) {
	const cipher = await createChunkCipher(key, backend);
	const layout = openLayout(0, sealed.length, batchChunks);
	const parts: Uint8Array[] = [];

	for (let i = 0; i < layout.batches; i++) {
		const range = batchRange(layout, i);
		parts.push(await openBatch(cipher, sealed.subarray(range.start, range.end), range));
	}

	return concat(parts);
}

const backends: Backend[] = (await nativeChaChaAvailable()) ? ['noble', 'webcrypto'] : ['noble'];
const cases = SIZES.flatMap((size) => BATCH_CHUNKS.map((batchChunks) => [size, batchChunks]));
const corrupted = new EngineError('corrupted', 'chunk authentication failed');

describe.each(backends)('%s backend', (backend) => {
	describe('sealBatch', () => {
		test.each(cases)(
			'a payload of %i bytes, sealed in batches of %i chunks, is byte-identical to typage’s',
			async (size, batchChunks) => {
				const { plain, key, payload } = reference(size);

				expect(await sha256Hex(await sealAll(backend, key, plain, batchChunks))).toBe(
					await sha256Hex(payload)
				);
			}
		);

		test('a batch that isn’t whole chunks and isn’t the last is a bug', async () => {
			const cipher = await createChunkCipher(reference(1).key, backend);

			await expect(
				sealBatch(cipher, new Uint8Array(100), { firstChunk: 0, final: false })
			).rejects.toEqual(new EngineError('internal', 'non-final batch of 100 bytes'));
		});
	});

	describe('openBatch', () => {
		test.each(cases)(
			'typage’s payload of %i bytes opens in batches of %i chunks',
			async (size, batchChunks) => {
				const { plain, key, payload } = reference(size);

				expect(await sha256Hex(await openAll(backend, key, payload, batchChunks))).toBe(
					await sha256Hex(plain)
				);
			}
		);

		test.each([
			[
				'a flipped byte',
				(payload: Uint8Array<ArrayBuffer>) => {
					const flipped = payload.slice();
					flipped[SEALED_CHUNK_SIZE + 5]! ^= 1;

					return flipped;
				}
			],
			[
				'swapped chunks',
				(payload: Uint8Array<ArrayBuffer>) => {
					const swapped = payload.slice();
					swapped.set(payload.subarray(SEALED_CHUNK_SIZE, 2 * SEALED_CHUNK_SIZE), 0);
					swapped.set(payload.subarray(0, SEALED_CHUNK_SIZE), SEALED_CHUNK_SIZE);

					return swapped;
				}
			],
			// The new last chunk was not sealed as final.
			[
				'a dropped final chunk',
				(payload: Uint8Array<ArrayBuffer>) => payload.slice(0, 3 * SEALED_CHUNK_SIZE)
			]
		])('a payload with %s is corrupted', async (_, tamper) => {
			const { key, payload } = reference(3 * CHUNK + 1);

			await expect(openAll(backend, key, tamper(payload), 2)).rejects.toEqual(corrupted);
		});

		test('a payload cut short inside its last chunk is corrupted', async () => {
			const { key, payload } = reference(3 * CHUNK);

			await expect(openAll(backend, key, payload.slice(0, -1000), 2)).rejects.toEqual(corrupted);
		});

		test('a dropped final chunk is corrupted when the file is a whole number of chunks', async () => {
			const { key, payload } = reference(3 * CHUNK);
			const dropped = payload.slice(0, 2 * SEALED_CHUNK_SIZE);

			await expect(openAll(backend, key, dropped, 4)).rejects.toEqual(corrupted);
		});

		test('a batch that isn’t the last and ends inside a chunk is truncated', async () => {
			const cipher = await createChunkCipher(reference(1).key, backend);

			await expect(
				openBatch(cipher, new Uint8Array(SEALED_CHUNK_SIZE + 20), { firstChunk: 0, final: false })
			).rejects.toEqual(new EngineError('corrupted', 'payload is truncated'));
		});

		test('a last chunk that is a lone tag after other chunks is empty, so corrupted', async () => {
			const cipher = await createChunkCipher(reference(1).key, backend);

			await expect(
				openBatch(cipher, new Uint8Array(SEALED_CHUNK_SIZE + 16), { firstChunk: 0, final: true })
			).rejects.toEqual(new EngineError('corrupted', 'final chunk is empty'));
		});
	});
});
