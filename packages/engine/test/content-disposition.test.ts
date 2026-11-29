import { describe, expect, test } from 'vitest';
import { contentDisposition } from '../src/sinks/content-disposition.ts';

describe('contentDisposition', () => {
	test.each([
		['a plain name', 'notes.txt.age', "attachment; filename*=UTF-8''notes.txt.age"],
		[
			'a name with accents, quotes and parentheses',
			"Müller's (1).txt",
			"attachment; filename*=UTF-8''M%C3%BCller%27s%20%281%29.txt"
		],
		['a name with a star', 'a*.txt', "attachment; filename*=UTF-8''a%2a.txt"],
		[
			'a name with what ends a header parameter',
			'a "b"; c.txt',
			"attachment; filename*=UTF-8''a%20%22b%22%3B%20c.txt"
		],
		['a name outside the BMP', '📄.txt', "attachment; filename*=UTF-8''%F0%9F%93%84.txt"]
	])('%s is sent as an attachment, its name in UTF-8: %s', (_, name, header) => {
		expect(contentDisposition(name)).toBe(header);
	});
});
