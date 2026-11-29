import type { Job, JobSnapshot } from '@encryptee/engine';
import { describe, expect, test } from 'vitest';
import { firstStep, nextStep, stepName, type StepEvent, type Steps } from './steps.ts';

const snapshot: JobSnapshot = {
	mode: 'encrypt',
	status: 'running',
	checksFirst: false,
	files: [],
	bytesTotal: 0,
	bytesDone: 0,
	workTotal: 0,
	workDone: 0,
	startedAt: 0,
	updatedAt: 0,
	backend: null
};

const job: Job = {
	getSnapshot: () => snapshot,
	subscribe: () => () => {},
	cancel: () => {},
	done: Promise.resolve(snapshot)
};

const files = [new File(['hello'], 'a.txt')];
const others = [new File(['hello'], 'b.txt')];

/** The steps after `events`, from the first. */
const after = (...events: StepEvent[]): Steps => events.reduce(nextStep, firstStep);
const chose = (chosen: File[]): StepEvent => ({ type: 'chose', files: chosen });

const classified = (chosen: File[]): StepEvent => ({
	type: 'classified',
	files: chosen,
	selection: { kind: 'encrypt', files: chosen }
});

const started: StepEvent = { type: 'started', job };

describe('nextStep', () => {
	test('choosing files changes nothing on screen until they’re read', () => {
		const working = after(chose(files), classified(files), started);

		expect(nextStep(working, chose(others))).toEqual({
			step: { kind: 'job', job },
			reading: others,
			selections: 1
		});
	});

	test('files once read replace the step, each selection with a fresh card', () => {
		const reading = after(chose(files), classified(files), chose(others));

		expect(nextStep(reading, classified(others))).toEqual({
			step: { kind: 'encrypt', files: others },
			reading: null,
			selections: 2
		});
	});

	test('files read after a later choice was made are dropped', () => {
		const reading = after(chose(files), chose(others));

		expect(nextStep(reading, classified(files))).toBe(reading);
	});

	test('a job that started replaces the card', () => {
		const card = after(chose(files), classified(files));

		expect(nextStep(card, started)).toEqual({
			step: { kind: 'job', job },
			reading: null,
			selections: 1
		});
	});

	test('Back clears the card', () => {
		const card = after(chose(files), classified(files));

		expect(nextStep(card, { type: 'reset' })).toEqual({
			step: { kind: 'none' },
			reading: null,
			selections: 1
		});
	});

	test.each<[string, StepEvent]>([
		['a job that started', started],
		['Back', { type: 'reset' }],
		['the wordmark', { type: 'home' }]
	])('%s drops files still being read', (_, event) => {
		const replaced = after(chose(files), classified(files), chose(others), event);

		expect(nextStep(replaced, classified(others))).toBe(replaced);
	});

	test('the wordmark keeps a job on screen', () => {
		const working = after(chose(files), classified(files), started);

		expect(nextStep(working, { type: 'home' })).toEqual({
			step: { kind: 'job', job },
			reading: null,
			selections: 1
		});
	});

	test('the wordmark clears a card', () => {
		const card = after(chose(files), classified(files));

		expect(nextStep(card, { type: 'home' })).toEqual({
			step: { kind: 'none' },
			reading: null,
			selections: 1
		});
	});
});

describe('stepName', () => {
	test.each<[string, Steps, JobSnapshot['status'] | null]>([
		['none', firstStep, null],
		['encrypt', after(chose(files), classified(files)), null],
		['job-running', after(chose(files), classified(files), started), 'running'],
		['job-done', after(chose(files), classified(files), started), 'done']
	])('the step is named %s', (name, steps, status) => {
		expect(stepName(steps, status)).toBe(name);
	});
});
