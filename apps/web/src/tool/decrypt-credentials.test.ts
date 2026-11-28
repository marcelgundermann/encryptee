import { describe, expect, test } from 'vitest';
import { decryptCredentials } from './decrypt-credentials.ts';
import type { Keys } from './key-file.ts';

const keys: Keys = {
	protected: false,
	privateKeys: ['AGE-SECRET-KEY-1QQQ', 'AGE-SECRET-KEY-1RRR'],
	publicKeys: ['age1qqq', 'age1rrr']
};

describe('decryptCredentials', () => {
	test('a passphrase typed is checked', () => {
		expect(decryptCredentials('passphrase', 'hunter2', null)).toEqual({
			kind: 'passphrase',
			passphrase: 'hunter2'
		});
	});

	test('no passphrase typed yet checks nothing', () => {
		expect(decryptCredentials('passphrase', '', keys)).toBeNull();
	});

	test('a loaded key file’s private keys are checked', () => {
		expect(decryptCredentials('private-key', '', keys)).toEqual({
			kind: 'private-keys',
			privateKeys: ['AGE-SECRET-KEY-1QQQ', 'AGE-SECRET-KEY-1RRR']
		});
	});

	test('no key file loaded yet checks nothing, whatever passphrase there is', () => {
		expect(decryptCredentials('private-key', 'hunter2', null)).toBeNull();
	});
});
