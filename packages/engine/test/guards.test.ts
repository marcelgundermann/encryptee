import { afterEach, describe, expect, test } from 'vitest';
import { acquireJobGuards } from '../src/guards.ts';

interface Lock {
	release(): Promise<void>;
}

/** Gives the page `wakeLock` in place of the browser's, until the test ends. */
function stubWakeLock(stub?: { request(): Promise<Lock> }): void {
	Object.defineProperty(navigator, 'wakeLock', { value: stub, configurable: true });
}

/** A wake lock that grants `grants` in turn, and what happened to its locks. */
function wakeLock(...grants: Array<Promise<Lock>>) {
	const counts = { requested: 0, released: 0 };

	const lock: Lock = {
		release: async () => {
			counts.released++;
		}
	};

	stubWakeLock({
		request: () => {
			counts.requested++;

			return grants.shift() ?? Promise.resolve(lock);
		}
	});

	return { counts, lock };
}

/** Whether leaving the page now would ask first. */
function leavingAsks(): boolean {
	const event = new Event('beforeunload', { cancelable: true });
	dispatchEvent(event);

	return event.defaultPrevented;
}

afterEach(() => {
	Reflect.deleteProperty(navigator, 'wakeLock');
});

describe('acquireJobGuards', () => {
	test('while a job runs, leaving the page asks first', async () => {
		wakeLock();
		const guards = await acquireJobGuards();

		expect(leavingAsks()).toBe(true);
		guards.release();
	});

	test('once a job’s guards are released, leaving the page doesn’t ask', async () => {
		wakeLock();
		(await acquireJobGuards()).release();

		expect(leavingAsks()).toBe(false);
	});

	test('a browser without wake locks still guards a job', async () => {
		stubWakeLock();
		const guards = await acquireJobGuards();

		expect(leavingAsks()).toBe(true);
		guards.release();
	});

	test('a wake lock the browser refuses leaves the job guarded without one', async () => {
		const { counts } = wakeLock(Promise.reject(new DOMException('no', 'NotAllowedError')));
		const guards = await acquireJobGuards();
		guards.release();

		expect(counts).toEqual({ requested: 1, released: 0 });
	});

	test('the wake lock a job holds is released with its guards', async () => {
		const { counts } = wakeLock();
		(await acquireJobGuards()).release();

		expect(counts).toEqual({ requested: 1, released: 1 });
	});

	test('a tab that comes back asks for the wake lock again', async () => {
		const { counts } = wakeLock();
		const guards = await acquireJobGuards();
		document.dispatchEvent(new Event('visibilitychange'));
		guards.release();

		expect(counts.requested).toBe(2);
	});

	test('a wake lock granted after the job ended is released', async () => {
		const late = Promise.withResolvers<Lock>();
		const { counts, lock } = wakeLock(Promise.resolve({ release: async () => {} }), late.promise);
		const guards = await acquireJobGuards();
		// The tab comes back, the lock is asked for again, and the job ends meanwhile.
		document.dispatchEvent(new Event('visibilitychange'));
		guards.release();
		late.resolve(lock);

		await expect.poll(() => counts.released, { interval: 1 }).toBe(1);
	});
});
