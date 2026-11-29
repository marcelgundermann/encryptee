import { describe, expect, test } from 'vitest';
import { server } from 'vitest/browser';
import { EngineError } from '../src/errors.ts';
import {
	createChunkCipher,
	derivePayloadKey,
	nativeChaChaAvailable,
	writeChunkNonce
} from '../src/payload/cipher.ts';

const native = await nativeChaChaAvailable();
const key = new Uint8Array(32).map((_, i) => i);

describe('derivePayloadKey', () => {
	test('the payload key is HKDF-SHA-256 of the file key, salted with the payload nonce', () => {
		const fileKey = new Uint8Array(16).map((_, i) => i);
		const nonce = new Uint8Array(16).map((_, i) => 255 - i);

		expect(derivePayloadKey(fileKey, nonce).toHex()).toBe(
			'b77d9ae7c27da7f7a2fb84892c8efcd15deea3b2032a3ecdb12ced97756b4b8c'
		);
	});
});

describe('writeChunkNonce', () => {
	test.each([
		['the first chunk', 0, false, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
		['the second chunk', 1, false, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0]],
		['a last chunk', 1, true, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1]],
		['a chunk past 2³²', 2 ** 40 + 258, true, [0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 2, 1]]
	])('the nonce of %s is BE88(index) ‖ lastFlag', (_, index, last, nonce) => {
		expect(Array.from(writeChunkNonce(new Uint8Array(12), index, last))).toEqual(nonce);
	});
});

describe('createChunkCipher', () => {
	test('a cipher is native where the browser has ChaCha20-Poly1305', async () => {
		expect((await createChunkCipher(key)).backend).toBe(native ? 'webcrypto' : 'noble');
	});

	test('the noble cipher can be asked for anywhere', async () => {
		expect((await createChunkCipher(key, 'noble')).backend).toBe('noble');
	});

	test.runIf(!native)(
		'the native cipher asked for where there is none is unsupported',
		async () => {
			await expect(createChunkCipher(key, 'webcrypto')).rejects.toEqual(
				new EngineError('unsupported', 'native ChaCha20-Poly1305 is not available')
			);
		}
	);
});

describe('nativeChaChaAvailable', () => {
	test.runIf(server.browser === 'chromium')(
		'Chromium has native ChaCha20-Poly1305, so the webcrypto backend gets tested',
		() => {
			expect(native).toBe(true);
		}
	);
});
