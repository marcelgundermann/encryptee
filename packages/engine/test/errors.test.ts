import { describe, expect, test } from 'vitest';
import {
	EngineError,
	afterFileFailure,
	deserializeError,
	saveError,
	serializeError,
	type EngineErrorCode
} from '../src/errors.ts';

describe('serializeError', () => {
	test('an engine error keeps its code and message', () => {
		expect(serializeError(new EngineError('corrupted', 'a tag failed'))).toEqual({
			code: 'corrupted',
			message: 'a tag failed'
		});
	});

	test('a full disk is storage-full', () => {
		expect(serializeError(new DOMException('no room', 'QuotaExceededError'))).toEqual({
			code: 'storage-full',
			message: 'no room'
		});
	});

	test('any other error is internal, with its message', () => {
		expect(serializeError(new TypeError('broken'))).toEqual({
			code: 'internal',
			message: 'broken'
		});
	});

	test('a thrown value that isn’t an error is internal, as text', () => {
		expect(serializeError(42)).toEqual({ code: 'internal', message: '42' });
	});
});

describe('saveError', () => {
	test.each([
		// What `close()` rejects with when the browser's own checks turn a file down.
		['an AbortError', new DOMException('blocked', 'AbortError'), 'save-failed', 'blocked'],
		['a full disk', new DOMException('full', 'QuotaExceededError'), 'storage-full', 'full'],
		['anything else the browser throws', new TypeError('broken'), 'save-failed', 'broken'],
		['a cancelled download', new EngineError('cancelled', 'cancelled'), 'cancelled', 'cancelled']
	])('while saving, %s fails as %s', (_, cause, code, message) => {
		expect(saveError(cause)).toEqual({ code, message });
	});
});

describe('deserializeError', () => {
	test('a serialized error comes back as an engine error with its code and message', () => {
		expect(deserializeError({ code: 'read-failed', message: 'gone' })).toEqual(
			new EngineError('read-failed', 'gone')
		);
	});
});

describe('afterFileFailure', () => {
	test.each<EngineErrorCode>([
		'wrong-credentials',
		'not-encrypted',
		'armored',
		'corrupted',
		'read-failed'
	])('a file that fails as %s leaves the job to go on to the next', (code) => {
		expect(afterFileFailure(code)).toBe('next');
	});

	test.each<EngineErrorCode>([
		'cancelled',
		'invalid-public-key',
		'invalid-key-file',
		'save-failed',
		'storage-full',
		'unsupported',
		'internal'
	])('a file that fails as %s stops the job', (code) => {
		expect(afterFileFailure(code)).toBe('stop');
	});
});
