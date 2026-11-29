import { describe, expect, test } from 'vitest';
import { encryptCredentials } from './encrypt-credentials.ts';

const KEY = 'age1ql3z7hjy54pw3hyww5ayyfg7zqgvc7w3j2elw8zmrj2kg5sfn9aqmcac8p';

describe('encryptCredentials', () => {
	test('a passphrase chosen is encrypted with', () => {
		expect(encryptCredentials('passphrase', 'correct horse', [KEY])).toEqual({
			kind: 'passphrase',
			passphrase: 'correct horse'
		});
	});

	test('no usable passphrase yet encrypts with nothing', () => {
		expect(encryptCredentials('passphrase', null, [KEY])).toBeNull();
	});

	test('public keys are encrypted for, whatever passphrase there is', () => {
		expect(encryptCredentials('public-keys', 'correct horse', [KEY])).toEqual({
			kind: 'public-keys',
			publicKeys: [KEY]
		});
	});
});
