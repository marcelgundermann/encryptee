import { describe, expect, test } from 'vitest';
import { checksFirst } from '../src/sinks/sink.ts';

describe('checksFirst', () => {
	test.each([
		['decrypt', 'sw-download', true],
		['encrypt', 'sw-download', false],
		['decrypt', 'file', false],
		['decrypt', 'directory', false],
		['decrypt', 'memory', false]
	] as const)(
		'a job that %ss into %s checks each file whole before its output opens: %s',
		(mode, output, checks) => {
			expect(checksFirst(mode, output)).toBe(checks);
		}
	);
});
