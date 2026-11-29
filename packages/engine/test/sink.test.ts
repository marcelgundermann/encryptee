import { describe, expect, test } from 'vitest';
import { checksFirst } from '../src/sinks/sink.ts';

describe('checksFirst', () => {
	test('a job that decrypts into a streamed download checks each file whole before its output opens', () => {
		expect(checksFirst('decrypt', 'sw-download')).toBe(true);
	});

	test.each([
		['encrypt', 'sw-download'],
		['decrypt', 'file'],
		['decrypt', 'directory'],
		['decrypt', 'memory']
	] as const)('a job that %ss into %s opens its output without a check first', (mode, output) => {
		expect(checksFirst(mode, output)).toBe(false);
	});
});
