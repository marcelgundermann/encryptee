import { describe, expect, test } from 'vitest';
import { EngineError } from '../src/errors.ts';
import { batchRange, openLayout, sealLayout } from '../src/payload/layout.ts';
import { thrown } from './helpers.ts';

/** Two chunks of 64 KiB per batch. */
const BATCH = 131_072;

/** Two sealed chunks of 64 KiB and their tags per batch. */
const SEALED_BATCH = 131_104;

describe('sealLayout', () => {
	test('an empty file is one batch that seals to a lone tag', () => {
		expect(sealLayout(0, 2)).toEqual({
			batchChunks: 2,
			inputOffset: 0,
			inputSize: 0,
			outputSize: 16,
			batchInputSize: BATCH,
			batches: 1
		});
	});

	test('a file of exactly one batch is one batch', () => {
		expect(sealLayout(BATCH, 2)).toEqual({
			batchChunks: 2,
			inputOffset: 0,
			inputSize: BATCH,
			outputSize: 131_104,
			batchInputSize: BATCH,
			batches: 1
		});
	});

	test('a file one byte over a batch is two', () => {
		expect(sealLayout(BATCH + 1, 2)).toEqual({
			batchChunks: 2,
			inputOffset: 0,
			inputSize: 131_073,
			outputSize: 131_121,
			batchInputSize: BATCH,
			batches: 2
		});
	});
});

describe('openLayout', () => {
	test('a payload of a lone tag after the header is one batch that opens to nothing', () => {
		expect(openLayout(100, 116, 2)).toEqual({
			batchChunks: 2,
			inputOffset: 100,
			inputSize: 16,
			outputSize: 0,
			batchInputSize: SEALED_BATCH,
			batches: 1
		});
	});

	test('a payload of exactly one sealed batch is one batch', () => {
		expect(openLayout(100, 100 + SEALED_BATCH, 2)).toEqual({
			batchChunks: 2,
			inputOffset: 100,
			inputSize: SEALED_BATCH,
			outputSize: BATCH,
			batchInputSize: SEALED_BATCH,
			batches: 1
		});
	});

	test('a payload with one more chunk than a batch is two batches', () => {
		expect(openLayout(100, 100 + SEALED_BATCH + 17, 2)).toEqual({
			batchChunks: 2,
			inputOffset: 100,
			inputSize: 131_121,
			outputSize: 131_073,
			batchInputSize: SEALED_BATCH,
			batches: 2
		});
	});

	test('a payload no file can seal to is corrupted', () => {
		expect(thrown(() => openLayout(100, 100 + 65_553, 2))).toEqual(
			new EngineError('corrupted', 'payload size is invalid')
		);
	});
});

describe('batchRange', () => {
	test('the first of several batches is whole and not final', () => {
		expect(batchRange(sealLayout(300_000, 2), 0)).toEqual({
			start: 0,
			end: BATCH,
			firstChunk: 0,
			final: false
		});
	});

	test('the last batch ends with the file and is final', () => {
		expect(batchRange(sealLayout(300_000, 2), 2)).toEqual({
			start: 262_144,
			end: 300_000,
			firstChunk: 4,
			final: true
		});
	});

	test('an empty file’s only batch is empty and final', () => {
		expect(batchRange(sealLayout(0, 2), 0)).toEqual({
			start: 0,
			end: 0,
			firstChunk: 0,
			final: true
		});
	});

	test('a batch of a payload starts after the header', () => {
		expect(batchRange(openLayout(100, 100 + SEALED_BATCH + 17, 2), 1)).toEqual({
			start: 100 + SEALED_BATCH,
			end: 100 + SEALED_BATCH + 17,
			firstChunk: 2,
			final: true
		});
	});
});
