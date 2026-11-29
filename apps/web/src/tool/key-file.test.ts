import { describe, expect, test } from 'vitest';
import {
	keyFileRead,
	keyFileRefused,
	pickedKeyFile,
	readingKeyFile,
	type KeyFile,
	type Keys
} from './key-file.ts';

const file = new File(['AGE-SECRET-KEY-1…'], 'key.txt');

const keys: Keys = {
	protected: false,
	privateKeys: ['AGE-SECRET-KEY-1QQQ'],
	publicKeys: ['age1qqq']
};

const INVALID = 'That isn’t a valid key file.';

describe('readingKeyFile', () => {
	test('a key file chosen is read', () => {
		expect(readingKeyFile(file, undefined)).toEqual({ status: 'reading', file });
	});

	test('a key file given its passphrase is decrypted', () => {
		expect(readingKeyFile(file, 'pass')).toEqual({ status: 'decrypting', file });
	});

	test('a key file given an empty passphrase is decrypted with it', () => {
		expect(readingKeyFile(file, '')).toEqual({ status: 'decrypting', file });
	});
});

describe('keyFileRead', () => {
	test('a plain key file has its keys loaded', () => {
		expect(keyFileRead(file, keys)).toEqual({ status: 'loaded', file, keys });
	});

	test('a protected key file waits for its passphrase', () => {
		expect(keyFileRead(file, { protected: true })).toEqual({
			status: 'protected',
			file,
			error: null
		});
	});
});

describe('keyFileRefused', () => {
	test('a file that isn’t a key file fails, and keeps no file', () => {
		expect(keyFileRefused(file, undefined, INVALID)).toEqual({ status: 'failed', error: INVALID });
	});

	test('a wrong passphrase leaves the key file waiting for another, saying why', () => {
		const wrong = 'That doesn’t match. Check the passphrase or key file.';

		expect(keyFileRefused(file, 'nope', wrong)).toEqual({
			status: 'protected',
			file,
			error: wrong
		});
	});
});

describe('pickedKeyFile', () => {
	test.each<[string, ReturnType<typeof pickedKeyFile>, KeyFile]>([
		['no key file chosen', null, { status: 'none' }],
		['one that failed', null, { status: 'failed', error: INVALID }],
		['one being read', { name: 'key.txt', keys: null }, { status: 'reading', file }],
		[
			'a protected one',
			{ name: 'key.txt', keys: null },
			{ status: 'protected', file, error: null }
		],
		['one being decrypted', { name: 'key.txt', keys: null }, { status: 'decrypting', file }],
		['a loaded one', { name: 'key.txt', keys }, { status: 'loaded', file, keys }]
	])('%s is picked as %j', (_, picked, keyFile) => {
		expect(pickedKeyFile(keyFile)).toEqual(picked);
	});
});
