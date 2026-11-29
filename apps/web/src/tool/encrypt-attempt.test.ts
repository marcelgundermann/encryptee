import { describe, expect, test } from 'vitest';
import { canEncrypt, IDLE, nextAttempt, type Attempt, type Method } from './encrypt-attempt.ts';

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

const adding: Attempt = { status: 'adding', pasted: KEY };
const starting: Attempt = { status: 'starting', pasted: KEY };

const pasteFailed: Attempt = {
	status: 'failed',
	kind: 'paste',
	message: 'That isn’t a valid public key.'
};

const jobFailed: Attempt = { status: 'failed', kind: 'job', message: 'Saving failed.' };

describe('nextAttempt', () => {
	test('Add checks the paste field’s text', () => {
		expect(nextAttempt(IDLE, { type: 'add', pasted: KEY })).toEqual({
			status: 'adding',
			pasted: KEY
		});
	});

	test('Encrypt for public keys checks the paste field’s text', () => {
		expect(nextAttempt(IDLE, { type: 'encrypt', method: 'public-keys', draft: KEY })).toEqual({
			status: 'starting',
			pasted: KEY
		});
	});

	test('Encrypt with a passphrase leaves the paste field out', () => {
		expect(nextAttempt(IDLE, { type: 'encrypt', method: 'passphrase', draft: KEY })).toEqual({
			status: 'starting',
			pasted: ''
		});
	});

	test('keys added once they’re all valid leave nothing going on', () => {
		expect(nextAttempt(adding, { type: 'checked' })).toEqual(IDLE);
	});

	test('an Encrypt whose keys are all valid goes on starting', () => {
		expect(nextAttempt(starting, { type: 'checked' })).toEqual(starting);
	});

	test('pasted text that isn’t valid is an error about it', () => {
		expect(
			nextAttempt(adding, { type: 'refused', message: 'That isn’t a valid public key.' })
		).toEqual(pasteFailed);
	});

	test('a job started leaves nothing going on', () => {
		expect(nextAttempt(starting, { type: 'started' })).toEqual(IDLE);
	});

	test('a job that failed to start is an error about it', () => {
		expect(nextAttempt(starting, { type: 'failed', message: 'Saving failed.' })).toEqual(jobFailed);
	});

	test.each<[string, Attempt]>([
		['a check of the keys being added', adding],
		['an Encrypt still checking the keys', starting],
		['an error about the pasted text', pasteFailed],
		['an error from starting the job', jobFailed]
	])('switching the method leaves behind %s', (_, attempt) => {
		expect(nextAttempt(attempt, { type: 'switched' })).toEqual(IDLE);
	});

	test.each<[string, Attempt]>([
		['nothing going on', IDLE],
		['a check of the keys being added', adding],
		['an Encrypt still checking the keys', starting],
		['an error about the pasted text', pasteFailed]
	])('editing the paste field leaves behind %s', (_, attempt) => {
		expect(nextAttempt(attempt, { type: 'edited' })).toEqual(IDLE);
	});

	test('editing the paste field leaves an error from starting the job up', () => {
		expect(nextAttempt(jobFailed, { type: 'edited' })).toEqual(jobFailed);
	});
});
