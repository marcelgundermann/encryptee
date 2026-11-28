import { describe, expect, test } from 'vitest';
import { generatePassphrase } from '../src/keys/passphrase.ts';
import { WORDS } from '../src/keys/wordlist.ts';

describe('generatePassphrase', () => {
	test('the wordlist is BIP39’s 2048 words', () => {
		expect(WORDS).toHaveLength(2048);
	});

	test('a passphrase is ten hyphenated words from the list', () => {
		const words = generatePassphrase().split('-');

		expect(words).toEqual(Array.from({ length: 10 }, () => expect.toBeOneOf(WORDS)));
	});

	test('a passphrase of a given length has that many words', () => {
		expect(generatePassphrase(3).split('-')).toEqual([
			expect.toBeOneOf(WORDS),
			expect.toBeOneOf(WORDS),
			expect.toBeOneOf(WORDS)
		]);
	});

	test('two passphrases differ', () => {
		expect(generatePassphrase()).not.toBe(generatePassphrase());
	});
});
