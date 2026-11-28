import { describe, expect, test } from 'vitest';
import { shownFiles } from './shown-files.ts';

describe('shownFiles', () => {
	test.each([
		['no files, which show nothing', [], []],
		['five files, which all show', [1, 2, 3, 4, 5], [1, 2, 3, 4, 5]],
		[
			'six files, which all show rather than “and 1 more file”',
			[1, 2, 3, 4, 5, 6],
			[1, 2, 3, 4, 5, 6]
		],
		['seven files, of which the first five show', [1, 2, 3, 4, 5, 6, 7], [1, 2, 3, 4, 5]]
	])('%s', (_, files, shown) => {
		expect(shownFiles(files)).toEqual(shown);
	});
});
