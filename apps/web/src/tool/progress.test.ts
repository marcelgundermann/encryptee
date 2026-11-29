import type { JobFile, JobSnapshot } from '@encryptee/engine';
import { describe, expect, test } from 'vitest';
import { jobProgress, stepLine } from './progress.ts';

const waiting: JobFile = {
	name: 'a.txt',
	size: 1000,
	outputName: 'a.txt.age',
	status: 'waiting',
	bytesDone: 0,
	outputSize: null
};

const running: JobFile = { ...waiting, name: 'b.txt', outputName: 'b.txt.age', status: 'running' };

const checking: JobFile = { ...waiting, name: 'c.age', outputName: 'c', status: 'checking' };

const done: JobFile = { ...waiting, status: 'done', output: { kind: 'saved' } };

/** A job over three files of 1 kB that has run for no time and read nothing yet. */
const job: JobSnapshot = {
	mode: 'encrypt',
	status: 'running',
	checksFirst: false,
	files: [waiting, waiting, waiting],
	bytesTotal: 3000,
	bytesDone: 0,
	workTotal: 3000,
	workDone: 0,
	startedAt: 10_000,
	updatedAt: 10_000,
	backend: null
};

describe('jobProgress', () => {
	test('a job with nothing to read has made no progress', () => {
		const empty = { ...job, bytesTotal: 0, workTotal: 0, files: [waiting] };

		expect(jobProgress(empty)).toEqual({ fraction: 0, percent: 0, current: waiting, rate: null });
	});

	test('a job half way through its work is at 50%', () => {
		expect(jobProgress({ ...job, workDone: 1500 })).toEqual({
			fraction: 0.5,
			percent: 50,
			current: waiting,
			rate: null
		});
	});

	test('a job just short of its end is at 99%, never rounded up to 100%', () => {
		const almost = { ...job, workTotal: 1000, workDone: 999 };

		expect(jobProgress(almost)).toEqual({
			fraction: 0.999,
			percent: 99,
			current: waiting,
			rate: null
		});
	});

	test('a job on a file is on the one that runs', () => {
		expect(jobProgress({ ...job, files: [done, running, waiting] })).toEqual({
			fraction: 0,
			percent: 0,
			current: running,
			rate: null
		});
	});

	test('a job on a file is on the one being checked', () => {
		expect(jobProgress({ ...job, files: [checking, waiting] })).toEqual({
			fraction: 0,
			percent: 0,
			current: checking,
			rate: null
		});
	});

	test('a job that has read for exactly a second has no rate yet', () => {
		expect(jobProgress({ ...job, workDone: 1500, updatedAt: 11_000 })).toEqual({
			fraction: 0.5,
			percent: 50,
			current: waiting,
			rate: null
		});
	});

	test('a job that has read for over a second has a rate and the time left at it', () => {
		expect(jobProgress({ ...job, workDone: 1500, updatedAt: 12_000 })).toEqual({
			fraction: 0.5,
			percent: 50,
			current: waiting,
			rate: { perSecond: 750, secondsLeft: 2 }
		});
	});

	test('a job that has read nothing for seconds has no rate', () => {
		expect(jobProgress({ ...job, updatedAt: 15_000 })).toEqual({
			fraction: 0,
			percent: 0,
			current: waiting,
			rate: null
		});
	});
});

/** A decrypt job over the same files that checks each before its output opens. */
const checkedJob: JobSnapshot = { ...job, mode: 'decrypt', checksFirst: true, workTotal: 6000 };

describe('stepLine', () => {
	test.each<{ name: string; snapshot: JobSnapshot; line: string }>([
		{ name: 'a job that hasn’t read anything', snapshot: job, line: 'Preparing…' },
		{
			name: 'a job that has read some',
			snapshot: { ...job, files: [running, waiting, waiting], bytesDone: 1000 },
			line: '1.0 KB of 3.0 KB'
		},
		{
			name: 'a file running in a job that doesn’t check first',
			snapshot: { ...job, files: [running, waiting, waiting] },
			line: 'Preparing…'
		},
		{
			name: 'a file checked before anything is read',
			snapshot: { ...checkedJob, files: [checking, waiting, waiting] },
			line: 'Checking the file…'
		},
		{
			name: 'a file being checked',
			snapshot: { ...checkedJob, files: [checking, waiting, waiting], bytesDone: 1000 },
			line: 'Checking the file… 1.0 KB of 3.0 KB'
		},
		{
			name: 'a checked file decrypted before anything is read',
			snapshot: { ...checkedJob, files: [running, waiting, waiting] },
			line: 'Decrypting…'
		},
		{
			name: 'a checked file being decrypted',
			snapshot: { ...checkedJob, files: [done, running, waiting], bytesDone: 2000 },
			line: 'Decrypting… 2.0 KB of 3.0 KB'
		}
	])('$name reads $line', ({ snapshot, line }) => {
		expect(stepLine(snapshot)).toBe(line);
	});
});
