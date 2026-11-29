import { describe, expect, test } from 'vitest';
import {
	fileDone,
	fileFailed,
	fileOpened,
	fileProgress,
	fileStarted,
	jobEnded,
	startSnapshot,
	type JobFile,
	type JobSnapshot
} from '../src/snapshot.ts';

const corrupted = { code: 'corrupted', message: 'corrupted' } as const;
const crash = { code: 'internal', message: 'a worker failed' } as const;
const saved = { kind: 'saved' } as const;

const a: JobFile = {
	name: 'a',
	size: 100,
	outputName: 'a.age',
	status: 'waiting',
	bytesDone: 0,
	outputSize: null
};

const b: JobFile = {
	name: 'b',
	size: 50,
	outputName: 'b.age',
	status: 'waiting',
	bytesDone: 0,
	outputSize: null
};

/** An encrypt job over a 100-byte and a 50-byte file, before either starts. */
const started: JobSnapshot = {
	mode: 'encrypt',
	status: 'running',
	checksFirst: false,
	files: [a, b],
	bytesTotal: 150,
	bytesDone: 0,
	workTotal: 150,
	workDone: 0,
	startedAt: 0,
	updatedAt: 0,
	backend: null
};

/** That job, its first file running with its output open, 40 of its bytes done. */
const halfway: JobSnapshot = {
	...started,
	files: [{ ...a, status: 'running', bytesDone: 40, outputSize: 140 }, b],
	bytesDone: 40,
	workDone: 40,
	backend: 'noble'
};

/** The encrypt job with its first file failed and its second waiting. */
const firstFailed: JobSnapshot = {
	...halfway,
	files: [{ ...a, status: 'failed', error: corrupted, bytesDone: 40, outputSize: 140 }, b],
	bytesDone: 100,
	workDone: 100
};

const checkedA: JobFile = { ...a, name: 'a.age', outputName: 'a' };
const checkedB: JobFile = { ...b, name: 'b.age', outputName: 'b' };

/** A decrypt job that checks first, over a 100-byte and a 50-byte file, before either starts. */
const checkStarted: JobSnapshot = {
	...started,
	mode: 'decrypt',
	checksFirst: true,
	files: [checkedA, checkedB],
	workTotal: 300
};

/** That job, its first file checked up to 90 bytes. */
const checking: JobSnapshot = {
	...checkStarted,
	files: [{ ...checkedA, status: 'checking', bytesDone: 90 }, checkedB],
	bytesDone: 90,
	workDone: 90
};

/** That job, its first file checked whole and its output open, 70 bytes long. */
const checkedAndOpened: JobSnapshot = {
	...checkStarted,
	files: [{ ...checkedA, status: 'running', bytesDone: 0, outputSize: 70 }, checkedB],
	bytesDone: 0,
	workDone: 100,
	backend: 'webcrypto'
};

describe('startSnapshot', () => {
	test('a job starts with every file waiting and nothing done', () => {
		const files = [
			{ name: 'a', size: 100, outputName: 'a.age' },
			{ name: 'b', size: 50, outputName: 'b.age' }
		];

		expect(startSnapshot('encrypt', files, 0, false)).toEqual(started);
	});

	test('a job that checks first reads its files twice, and counts their sizes once', () => {
		const files = [
			{ name: 'a.age', size: 100, outputName: 'a' },
			{ name: 'b.age', size: 50, outputName: 'b' }
		];

		expect(startSnapshot('decrypt', files, 0, true)).toEqual(checkStarted);
	});

	test('a job over no files has nothing to do', () => {
		expect(startSnapshot('encrypt', [], 7, false)).toEqual({
			...started,
			files: [],
			bytesTotal: 0,
			workTotal: 0,
			startedAt: 7,
			updatedAt: 7
		});
	});
});

describe('fileStarted', () => {
	test('a file starts running', () => {
		expect(fileStarted(started, 0)).toEqual({
			...started,
			files: [{ ...a, status: 'running' }, b]
		});
	});

	test('a file of a job that checks first starts checking', () => {
		expect(fileStarted(checkStarted, 0)).toEqual({
			...checkStarted,
			files: [{ ...checkedA, status: 'checking' }, checkedB]
		});
	});
});

describe('fileOpened', () => {
	test('a running file’s output opens with its size, and the job learns the backend', () => {
		const running = { ...started, files: [{ ...a, status: 'running' as const }, b] };

		expect(fileOpened(running, 0, 140, 'noble')).toEqual({
			...running,
			files: [{ ...a, status: 'running', outputSize: 140 }, b],
			backend: 'noble'
		});
	});

	test('once its output opens, a checked file runs from its start, and its check counts in full', () => {
		expect(fileOpened(checking, 0, 70, 'webcrypto')).toEqual(checkedAndOpened);
	});
});

describe('fileProgress', () => {
	test('progress moves the job by the bytes the file processed since', () => {
		expect(fileProgress(halfway, 0, 70)).toEqual({
			...halfway,
			files: [{ ...a, status: 'running', bytesDone: 70, outputSize: 140 }, b],
			bytesDone: 70,
			workDone: 70
		});
	});

	test('a file is checking before its output opens, and its check moves the job', () => {
		const justStarted = {
			...checkStarted,
			files: [{ ...checkedA, status: 'checking' as const }, checkedB]
		};

		expect(fileProgress(justStarted, 0, 90)).toEqual(checking);
	});

	test('progress of the file after a failed one counts on top of all the failed file’s bytes', () => {
		const next = {
			...firstFailed,
			files: [firstFailed.files[0]!, { ...b, status: 'running' as const }]
		};

		expect(fileProgress(next, 1, 20)).toEqual({
			...next,
			files: [firstFailed.files[0], { ...b, status: 'running', bytesDone: 20 }],
			bytesDone: 120,
			workDone: 120
		});
	});

	test('progress after a checked file opened counts on top of its check', () => {
		expect(fileProgress(checkedAndOpened, 0, 60)).toEqual({
			...checkedAndOpened,
			files: [{ ...checkedA, status: 'running', bytesDone: 60, outputSize: 70 }, checkedB],
			bytesDone: 60,
			workDone: 160
		});
	});
});

describe('fileDone', () => {
	test('a done file has its output and all its bytes', () => {
		expect(fileDone(halfway, 0, saved)).toEqual({
			...halfway,
			files: [{ ...a, status: 'done', output: saved, bytesDone: 100, outputSize: 140 }, b],
			bytesDone: 100,
			workDone: 100
		});
	});

	test('a checked file that is done has counted its size twice', () => {
		expect(fileDone(checkedAndOpened, 0, saved)).toEqual({
			...checkedAndOpened,
			files: [
				{ ...checkedA, status: 'done', output: saved, bytesDone: 100, outputSize: 70 },
				checkedB
			],
			bytesDone: 100,
			workDone: 200
		});
	});
});

describe('fileFailed', () => {
	test('a file that fails counts all its bytes toward the job, and keeps how far it got', () => {
		expect(fileFailed(halfway, 0, corrupted)).toEqual({
			...halfway,
			files: [{ ...a, status: 'failed', error: corrupted, bytesDone: 40, outputSize: 140 }, b],
			bytesDone: 100,
			workDone: 100
		});
	});

	test('a cancelled error cancels the file, without an error', () => {
		expect(fileFailed(halfway, 0, { code: 'cancelled', message: 'cancelled' })).toEqual({
			...halfway,
			files: [{ ...a, status: 'cancelled', bytesDone: 40, outputSize: 140 }, b],
			bytesDone: 100,
			workDone: 100
		});
	});

	test('a file that fails its check counts both its steps toward the job', () => {
		expect(fileFailed(checking, 0, corrupted)).toEqual({
			...checking,
			files: [{ ...checkedA, status: 'failed', error: corrupted, bytesDone: 90 }, checkedB],
			bytesDone: 100,
			workDone: 200
		});
	});
});

/** The encrypt job with both its files done. */
const bothDone: JobSnapshot = {
	...halfway,
	files: [
		{ ...a, status: 'done', output: saved, bytesDone: 100, outputSize: 140 },
		{ ...b, status: 'done', output: saved, bytesDone: 50 }
	],
	bytesDone: 150,
	workDone: 150
};

describe('jobEnded', () => {
	test('a crash fails the file it interrupted, cancels the files that never started, and adds no bytes', () => {
		expect(jobEnded(halfway, crash, false)).toEqual({
			...halfway,
			status: 'failed',
			files: [
				{ ...a, status: 'failed', error: crash, bytesDone: 40, outputSize: 140 },
				{ ...b, status: 'cancelled' }
			]
		});
	});

	test('a file still running when the job ends without a crash fails as internal', () => {
		expect(jobEnded(halfway, null, false)).toEqual({
			...halfway,
			status: 'failed',
			files: [
				{
					...a,
					status: 'failed',
					error: { code: 'internal', message: 'the job ended while the file ran' },
					bytesDone: 40,
					outputSize: 140
				},
				{ ...b, status: 'cancelled' }
			]
		});
	});

	test('a crash while a file is checked fails it', () => {
		expect(jobEnded(checking, crash, false)).toEqual({
			...checking,
			status: 'failed',
			files: [
				{ ...checkedA, status: 'failed', error: crash, bytesDone: 90 },
				{ ...checkedB, status: 'cancelled' }
			]
		});
	});

	test.each([
		['every file is done', false],
		['every file is done, even after a late cancel', true]
	])('a job ends done when %s', (_, cancelled) => {
		expect(jobEnded(bothDone, null, cancelled)).toEqual({ ...bothDone, status: 'done' });
	});

	test.each([
		['failed', 'a file failed', false],
		['cancelled', 'a file failed and then the job was cancelled', true]
	] as const)('a job ends %s when %s', (status, _, cancelled) => {
		expect(jobEnded(firstFailed, null, cancelled)).toEqual({
			...firstFailed,
			status,
			files: [firstFailed.files[0], { ...b, status: 'cancelled' }]
		});
	});
});
