import { describe, expect, test } from 'vitest';
import { pastedKeys, shortKey, withKeys } from './pasted-keys.ts';

describe('pastedKeys', () => {
	test.each([
		['nothing', '', []],
		['only whitespace', ' \n\t ', []],
		['one key', 'age1one', ['age1one']],
		['one key with whitespace around it', '  age1one\n', ['age1one']],
		[
			'keys on lines of their own',
			'age1one\nage1two\r\nage1three',
			['age1one', 'age1two', 'age1three']
		],
		[
			'keys separated by spaces and tabs',
			'age1one age1two\tage1three',
			['age1one', 'age1two', 'age1three']
		]
	])('%s gives %j', (_, text, keys) => {
		expect(pastedKeys(text)).toEqual(keys);
	});
});

describe('withKeys', () => {
	test.each([
		['no keys added to none', [], [], []],
		['keys added to none', [], ['age1one'], ['age1one']],
		['new keys, after the list', ['age1one'], ['age1two'], ['age1one', 'age1two']],
		['a key the list has, kept once', ['age1one', 'age1two'], ['age1one'], ['age1one', 'age1two']],
		['a key pasted twice, kept once', [], ['age1one', 'age1one'], ['age1one']]
	])('%s', (_, list, keys, result) => {
		expect(withKeys(list, keys)).toEqual(result);
	});
});

describe('shortKey', () => {
	test('a public key shows its first 12 characters and its last 4', () => {
		expect(shortKey('age1ql3z7hjy54pw3hyww5ayyfg7zqgvc7w3j2elw8zmrj2kg5sfn9aqmcac8p')).toBe(
			'age1ql3z7hjy…ac8p'
		);
	});
});
