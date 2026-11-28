import { describe, expect, test } from 'vitest';
import {
	afterEdit,
	canEncrypt,
	IDLE,
	startAttempt,
	type Attempt,
	type Method
} from './encrypt-attempt.ts';

const KEY = 'age1ql3z7hjy54pw3hyww5ayyfg7zqgvc7w3j2elw8zmrj2kg5sfn9aqmcac8p';

describe('canEncrypt', () => {
	test.each<[string, Method, string | null, string[], string, boolean]>([
		['a usable passphrase can be encrypted with', 'passphrase', 'correct horse', [], '', true],
		['no usable passphrase yet can’t', 'passphrase', null, [], '', false],
		['a passphrase method ignores the public keys', 'passphrase', null, [KEY], KEY, false],
		['a public key in the list can be encrypted to', 'public-keys', null, [KEY], '', true],
		[
			'a public key still in the paste field can be encrypted to',
			'public-keys',
			null,
			[],
			KEY,
			true
		],
		['no public key can’t', 'public-keys', null, [], '', false],
		[
			'a paste field of only whitespace holds no public key',
			'public-keys',
			null,
			[],
			' \n\t',
			false
		]
	])('%s', (_, method, passphrase, publicKeys, draft, ready) => {
		expect(canEncrypt(method, passphrase, publicKeys, draft)).toBe(ready);
	});
});

describe('startAttempt', () => {
	test('Encrypt for public keys checks the paste field’s text', () => {
		expect(startAttempt('public-keys', KEY)).toEqual({ status: 'starting', pasted: KEY });
	});

	test('Encrypt with a passphrase leaves the paste field out', () => {
		expect(startAttempt('passphrase', KEY)).toEqual({ status: 'starting', pasted: '' });
	});
});

describe('afterEdit', () => {
	test.each<[string, Attempt]>([
		['nothing going on', IDLE],
		['a check of the keys being added', { status: 'adding', pasted: 'age1…' }],
		['an Encrypt still checking the keys', { status: 'starting', pasted: 'age1…' }],
		[
			'an error about the pasted text',
			{ status: 'failed', kind: 'paste', message: 'That isn’t a valid public key.' }
		]
	])('editing the paste field leaves behind %s', (_, attempt) => {
		expect(afterEdit(attempt)).toEqual({ status: 'idle' });
	});

	test('editing the paste field leaves an error from starting the job up', () => {
		const failed: Attempt = { status: 'failed', kind: 'job', message: 'Saving failed.' };

		expect(afterEdit(failed)).toEqual({ status: 'failed', kind: 'job', message: 'Saving failed.' });
	});
});
