import { describe, expect, test } from 'vitest';
import { numberedName, outputName } from '../src/format/names.ts';

describe('outputName', () => {
	test.each([
		['encrypt', 'notes.txt', 'notes.txt.age'],
		['encrypt', 'notes.txt.age', 'notes.txt.age.age'],
		['decrypt', 'notes.txt.age', 'notes.txt'],
		['decrypt', 'notes.txt.AGE', 'notes.txt'],
		['decrypt', 'notes.txt', 'notes.txt.decrypted'],
		['decrypt', '.age', '.age.decrypted'],
		['decrypt', 'a.age', 'a']
	] as const)('%s turns %s into %s', (mode, name, output) => {
		expect(outputName(mode, name)).toBe(output);
	});
});

describe('numberedName', () => {
	test.each([
		['photo.jpg', 'photo (1).jpg'],
		['photo.jpg.age', 'photo (1).jpg.age'],
		['archive.tar.gz', 'archive.tar (1).gz'],
		['README', 'README (1)'],
		['README.age', 'README (1).age'],
		['.bashrc', '.bashrc (1)'],
		['.age', '.age (1)']
	])('the first numbered name for %s is %s', (name, numbered) => {
		expect(numberedName(name, 1)).toBe(numbered);
	});

	test('a file’s own name is its numbered name 0', () => {
		expect(numberedName('photo.jpg', 0)).toBe('photo.jpg');
	});

	test('a later number replaces nothing in the name, it only counts up', () => {
		expect(numberedName('photo.jpg', 12)).toBe('photo (12).jpg');
	});
});
