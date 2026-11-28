import { Encrypter } from 'age-encryption';
import { describe, expect, test } from 'vitest';
import { headerLength } from '../src/format/age.ts';
import { serveHeaders } from '../src/workers/serve-headers.ts';
import type { HeaderResponse, Source, TaskOperation } from '../src/workers/protocol.ts';
import { TEST_LOG_N, passphrase } from './helpers.ts';

/** A header worker served on a port in this page, and a way to ask it for a header. */
function headerWorker() {
	const { port1, port2 } = new MessageChannel();
	serveHeaders(port2);
	let next = 0;

	return (operation: TaskOperation, source: Source, batchChunks = 2) =>
		new Promise<HeaderResponse>((resolve) => {
			port1.onmessage = ({ data }: MessageEvent<HeaderResponse>) => resolve(data);
			port1.postMessage({ type: 'prepare', request: next++, source, operation, batchChunks });
		});
}

const decrypt = { mode: 'decrypt', credentials: passphrase.decrypt } as const;
const blob = (contents: BlobPart) => ({ kind: 'blob', blob: new Blob([contents]) }) as const;

/** An age file of `size` zero bytes encrypted with the tests' passphrase, by typage. */
async function ageFile(size: number): Promise<Uint8Array<ArrayBuffer>> {
	const encrypter = new Encrypter();
	encrypter.setScryptWorkFactor(TEST_LOG_N);
	encrypter.setPassphrase(passphrase.decrypt.passphrase);

	return new Uint8Array(await encrypter.encrypt(new Uint8Array(size)));
}

describe('serveHeaders', () => {
	test('a header sealed for a file comes with its payload’s layout, key and prefix', async () => {
		const prepare = headerWorker();

		const response = await prepare(
			{ mode: 'encrypt', credentials: passphrase.encrypt },
			{ kind: 'synthetic', size: 200_000 }
		);

		const prefix = response.type === 'prepared' ? response.prepared.prefix! : new Uint8Array();

		expect(response).toEqual({
			type: 'prepared',
			request: 0,
			prepared: {
				layout: {
					batchChunks: 2,
					inputOffset: 0,
					inputSize: 200_000,
					outputSize: 200_064,
					batchInputSize: 131_072,
					batches: 2
				},
				payloadKey: expect.objectContaining({ length: 32 }),
				prefix: expect.objectContaining({ length: headerLength(prefix)! + 16 }),
				outputSize: prefix.length + 200_064
			}
		});
	});

	test('a header opened for a file comes with its payload’s layout and key, and no prefix', async () => {
		const prepare = headerWorker();
		const file = await ageFile(100);
		const payloadAt = headerLength(file)! + 16;

		expect(await prepare(decrypt, blob(file))).toEqual({
			type: 'prepared',
			request: 0,
			prepared: {
				layout: {
					batchChunks: 2,
					inputOffset: payloadAt,
					inputSize: 116,
					outputSize: 100,
					batchInputSize: 131_104,
					batches: 1
				},
				payloadKey: expect.objectContaining({ length: 32 }),
				prefix: null,
				outputSize: 100
			}
		});
	});

	test('a header that doesn’t open with the passphrase fails as wrong-credentials', async () => {
		const prepare = headerWorker();
		const credentials = { kind: 'passphrase', passphrase: 'wrong' } as const;

		expect(await prepare({ mode: 'decrypt', credentials }, blob(await ageFile(100)))).toEqual({
			type: 'failed',
			request: 0,
			error: { code: 'wrong-credentials', message: expect.stringContaining('no identity matched') }
		});
	});

	test.each([
		['a plaintext file', 'not-encrypted', 'plain text', 'not an age file: plain'],
		[
			'an armored age file',
			'armored',
			'-----BEGIN AGE ENCRYPTED FILE-----\nYWdl\n',
			'not an age file: age-armored'
		],
		[
			'an age file whose header never ends',
			'corrupted',
			'age-encryption.org/v1\n-> scrypt',
			'the header is incomplete'
		]
	])('%s fails as %s', async (_, code, contents, message) => {
		const prepare = headerWorker();

		expect(await prepare(decrypt, blob(contents))).toEqual({
			type: 'failed',
			request: 0,
			error: { code, message }
		});
	});

	test('an age file that ends before its payload’s nonce is corrupted', async () => {
		const prepare = headerWorker();
		const file = await ageFile(100);

		expect(await prepare(decrypt, blob(file.slice(0, headerLength(file)! + 15)))).toEqual({
			type: 'failed',
			request: 0,
			error: { code: 'corrupted', message: 'the file is truncated' }
		});
	});

	test('a header for a public key that isn’t one fails as invalid-public-key', async () => {
		const prepare = headerWorker();
		const credentials = { kind: 'public-keys' as const, publicKeys: ['age1notakey'] };

		expect(await prepare({ mode: 'encrypt', credentials }, blob('hello'))).toEqual({
			type: 'failed',
			request: 0,
			error: { code: 'invalid-public-key', message: 'invalid public key: age1notakey' }
		});
	});
});
