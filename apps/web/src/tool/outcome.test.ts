import type { JobFile, JobSnapshot } from '@encryptee/engine';
import { describe, expect, test } from 'vitest';
import { fileOutcome, finishedHeadline, listedFiles } from './outcome.ts';

const file = { size: 1000, bytesDone: 1000, outputSize: 1200 };

const done = (name: string): JobFile => ({
	...file,
	name,
	outputName: `${name}.age`,
	status: 'done',
	output: { kind: 'downloaded' }
});

const failed = (name: string): JobFile => ({
	...file,
	name,
	outputName: `${name}.age`,
	status: 'failed',
	error: { code: 'corrupted', message: 'tampered' }
});

const cancelled = (name: string): JobFile => ({
	...file,
	name,
	outputName: `${name}.age`,
	status: 'cancelled'
});

/** A finished job over three files. */
const job: JobSnapshot = {
	mode: 'decrypt',
	status: 'done',
	checksFirst: true,
	files: [done('a'), done('b'), done('c')],
	bytesTotal: 3000,
	bytesDone: 3000,
	workTotal: 6000,
	workDone: 6000,
	startedAt: 0,
	updatedAt: 1000,
	backend: 'webcrypto'
};

describe('finishedHeadline', () => {
	test.each<{ name: string; snapshot: JobSnapshot; headline: string }>([
		{ name: 'every file done', snapshot: job, headline: '3 files decrypted.' },
		{
			name: 'every file of an encrypt job done',
			snapshot: { ...job, mode: 'encrypt' },
			headline: '3 files encrypted.'
		},
		{
			name: 'some files done before a failure stopped it',
			snapshot: { ...job, status: 'failed', files: [done('a'), failed('b'), cancelled('c')] },
			headline: '1 of 3 files decrypted.'
		},
		{
			name: 'no file done',
			snapshot: { ...job, status: 'failed', files: [failed('a'), failed('b'), failed('c')] },
			headline: 'Couldn’t decrypt.'
		},
		{
			name: 'no file of an encrypt job done',
			snapshot: {
				...job,
				mode: 'encrypt',
				status: 'failed',
				files: [failed('a'), failed('b'), failed('c')]
			},
			headline: 'Couldn’t encrypt.'
		},
		{
			name: 'some files done, then cancelled',
			snapshot: {
				...job,
				status: 'cancelled',
				files: [done('a'), cancelled('b'), cancelled('c')]
			},
			headline: 'Cancelled.'
		}
	])('a job with $name reads $headline', ({ snapshot, headline }) => {
		expect(finishedHeadline(snapshot)).toBe(headline);
	});
});

describe('listedFiles', () => {
	test('no files list nothing', () => {
		expect(listedFiles([])).toEqual([]);
	});

	test('failed files come first and done ones last, each kept in its order', () => {
		const files = [done('a'), cancelled('b'), failed('c'), done('d'), failed('e')];

		expect(listedFiles(files)).toEqual([
			failed('c'),
			failed('e'),
			cancelled('b'),
			done('a'),
			done('d')
		]);
	});
});

describe('fileOutcome', () => {
	test.each([
		['a done file', '✓', done('a')],
		[
			'a failed file, by its error',
			'This file was changed or is incomplete. Nothing was saved.',
			failed('a')
		],
		['a cancelled file', 'Cancelled.', cancelled('a')]
	])('%s reads %s', (_, text, outcome) => {
		expect(fileOutcome(outcome)).toBe(text);
	});
});
