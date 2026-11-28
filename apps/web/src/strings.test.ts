import { EngineError, type EngineErrorCode } from '@encryptee/engine';
import { beforeAll, describe, expect, test } from 'vitest';
import { errorMessage, formatBytes, formatDuration, strings } from './strings.ts';

describe('errorMessage', () => {
	test.each<[EngineErrorCode, string]>([
		['wrong-credentials', 'That doesn’t match. Check the passphrase or key file.'],
		['corrupted', 'This file was changed or is incomplete. Nothing was saved.'],
		['storage-full', 'There isn’t enough space to save the file.'],
		['save-failed', 'Saving failed.']
	])(
		'an engine error shows the text for its code, %s, not its message for developers',
		(code, text) => {
			expect(errorMessage(new EngineError(code, 'detail for the logs'))).toBe(text);
		}
	);

	test.each([new Error('boom'), 'a thrown string', undefined])(
		'anything thrown that isn’t an engine error shows the generic text: %s',
		(cause) => {
			expect(errorMessage(cause)).toBe('Something went wrong.');
		}
	);
});

describe('formatBytes', () => {
	test.each([
		['no bytes', 0, '0 B'],
		['the most bytes shown as bytes', 999, '999 B'],
		['a kilobyte, the first size in a larger unit', 1000, '1.0 KB'],
		['the most bytes that still round below a megabyte', 999_949, '999.9 KB'],
		['a megabyte', 1_000_000, '1.0 MB'],
		['a size between units, to one decimal', 3_145_745, '3.1 MB'],
		['a gigabyte', 1e9, '1.0 GB'],
		['a size past the largest unit, which stays in it', 1e16, '10000.0 TB']
	])('%s, %i, reads %s', (_, bytes, text) => {
		expect(formatBytes(bytes)).toBe(text);
	});

	test('a size that rounds up to the next unit (today: 1000.0 KB)', () => {
		expect(formatBytes(999_950)).toBe('1000.0 KB');
	});

	test.fails('a size that rounds up to the next unit (bug: should read 1.0 MB)', () => {
		expect(formatBytes(999_950)).toBe('1.0 MB');
	});
});

describe('formatDuration', () => {
	test.each([
		['no time at all, which still reads a second', 0, '1 s'],
		['part of a second, rounded up to one', 0.4, '1 s'],
		['the most seconds that round below a minute', 59.4, '59 s'],
		['a minute', 60, '1 min'],
		['minutes, rounded to whole ones', 150, '3 min'],
		['the most minutes that round below an hour', 3569, '59 min'],
		['an hour', 3600, '1.0 h'],
		['hours, to one decimal', 5400, '1.5 h']
	])('%s, %d s, reads %s', (_, seconds, text) => {
		expect(formatDuration(seconds)).toBe(text);
	});

	test('seconds that round up to a minute (today: 60 s)', () => {
		expect(formatDuration(59.5)).toBe('60 s');
	});

	test.fails('seconds that round up to a minute (bug: should read 1 min)', () => {
		expect(formatDuration(59.5)).toBe('1 min');
	});

	test('minutes that round up to an hour (today: 60 min)', () => {
		expect(formatDuration(3570)).toBe('60 min');
	});

	test.fails('minutes that round up to an hour (bug: should read 1.0 h)', () => {
		expect(formatDuration(3570)).toBe('1.0 h');
	});
});

describe('strings', () => {
	// The first number formatted in English loads the locale's data, which no one test should pay for.
	beforeAll(() => {
		(0).toLocaleString('en');
	});

	test.each([
		['one file', () => strings.selection.encrypt(1), 'Encrypting 1 file'],
		['several files', () => strings.selection.encrypt(2), 'Encrypting 2 files'],
		['one more file', () => strings.selection.more(1), 'and 1 more file'],
		['thousands more files, grouped', () => strings.selection.more(1234), 'and 1,234 more files'],
		['one file that can’t be used', () => strings.selection.unusable(1), 'Can’t use this file.'],
		[
			'several files that can’t be used',
			() => strings.selection.unusable(2),
			'Can’t use these files.'
		],
		[
			'saving one file',
			() => strings.encrypt.savePicker(1),
			'You’ll choose where to save it next.'
		],
		['saving several files', () => strings.encrypt.savePicker(2), 'You’ll choose a folder next.'],
		['some of the files done', () => strings.done.partial.decrypt(1, 3), '1 of 3 files decrypted.']
	])('the text for %s reads as it should', (_, text, expected) => {
		expect(text()).toBe(expected);
	});
});
