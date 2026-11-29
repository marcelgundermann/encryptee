import { describe, expect, test } from 'vitest';
import { EngineError } from '../src/errors.ts';
import { noIdentityMatched, openHeader, sealHeader } from '../src/format/header.ts';
import { generateKeyPair } from '../src/keys/keys.ts';
import {
	NO_IDENTITY_MATCHED,
	OTHER_PRIVATE_KEY,
	PRIVATE_KEY,
	PUBLIC_KEY,
	passphrase
} from './helpers.ts';

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe('sealHeader', () => {
	test('a header for a passphrase has one scrypt stanza at the work factor asked for', async () => {
		const { header } = await sealHeader(passphrase.encrypt);

		expect(text(header)).toEqual(
			expect.stringMatching(
				/^age-encryption\.org\/v1\n-> scrypt [A-Za-z0-9+/]{22} 10\n[A-Za-z0-9+/]{43}\n--- [A-Za-z0-9+/]{43}\n$/
			)
		);
	});

	test('a header holds a new 16-byte file key', async () => {
		const { fileKey } = await sealHeader(passphrase.encrypt);

		expect(fileKey).toHaveLength(16);
	});

	test('a header sealed for a passphrase opens with it, to its file key', async () => {
		const { header, fileKey } = await sealHeader(passphrase.encrypt);

		expect(await openHeader(header, passphrase.decrypt)).toEqual(fileKey);
	});

	test('a header sealed for several public keys opens with each private key', async () => {
		const pq = await generateKeyPair('pq');

		const sealed = await sealHeader({
			kind: 'public-keys',
			publicKeys: [pq.publicKey, PUBLIC_KEY]
		});

		const opened = await Promise.all(
			[pq.privateKey, PRIVATE_KEY].map((key) =>
				openHeader(sealed.header, { kind: 'private-keys', privateKeys: [key] })
			)
		);

		expect(opened).toEqual([sealed.fileKey, sealed.fileKey]);
	});

	test('a header for no public keys is refused', async () => {
		await expect(sealHeader({ kind: 'public-keys', publicKeys: [] })).rejects.toEqual(
			new EngineError('invalid-public-key', 'at least one public key is required')
		);
	});

	test('a header for a public key that isn’t one is refused', async () => {
		await expect(
			sealHeader({ kind: 'public-keys', publicKeys: [PUBLIC_KEY, 'age1notakey'] })
		).rejects.toEqual(new EngineError('invalid-public-key', 'invalid public key: age1notakey'));
	});
});

describe('openHeader', () => {
	test('a wrong passphrase doesn’t match', async () => {
		const { header } = await sealHeader(passphrase.encrypt);

		await expect(openHeader(header, { kind: 'passphrase', passphrase: 'wrong' })).rejects.toEqual(
			new EngineError('wrong-credentials', NO_IDENTITY_MATCHED)
		);
	});

	test('a wrong private key doesn’t match', async () => {
		const { header } = await sealHeader({ kind: 'public-keys', publicKeys: [PUBLIC_KEY] });

		await expect(
			openHeader(header, { kind: 'private-keys', privateKeys: [OTHER_PRIVATE_KEY] })
		).rejects.toEqual(new EngineError('wrong-credentials', NO_IDENTITY_MATCHED));
	});

	test('a header whose MAC was changed is corrupted', async () => {
		const { header } = await sealHeader(passphrase.encrypt);
		// The MAC's first base64 character, swapped for another valid one.
		const mac = text(header).indexOf('\n--- ') + 5;
		header[mac] = header[mac] === 0x41 ? 0x42 : 0x41;

		await expect(openHeader(header, passphrase.decrypt)).rejects.toEqual(
			new EngineError('corrupted', 'invalid header: invalid header HMAC')
		);
	});

	test('a private key that isn’t one is an invalid key file', async () => {
		const { header } = await sealHeader({ kind: 'public-keys', publicKeys: [PUBLIC_KEY] });

		await expect(
			openHeader(header, { kind: 'private-keys', privateKeys: ['AGE-SECRET-KEY-1QQQQ'] })
		).rejects.toEqual(new EngineError('invalid-key-file', 'unrecognized private key'));
	});
});

describe('noIdentityMatched', () => {
	test('typage’s error for a header nothing opened is one', () => {
		expect(noIdentityMatched(new Error(NO_IDENTITY_MATCHED))).toBe(true);
	});

	test.each([
		['another error of typage’s', new Error('invalid header HMAC')],
		['a thrown value that isn’t an error, with those words', NO_IDENTITY_MATCHED]
	])('%s isn’t one', (_, cause) => {
		expect(noIdentityMatched(cause)).toBe(false);
	});
});
