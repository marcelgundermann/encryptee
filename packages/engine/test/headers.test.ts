import { describe, expect, test } from 'vitest';
import { EngineError } from '../src/errors.ts';
import { HeaderPool } from '../src/workers/headers.ts';
import type { HeaderRequest, HeaderResponse, Prepared } from '../src/workers/protocol.ts';
import { passphrase } from './helpers.ts';

const prepared: Prepared = {
	layout: {
		batchChunks: 1,
		inputOffset: 0,
		inputSize: 0,
		outputSize: 0,
		batchInputSize: 1,
		batches: 1
	},
	payloadKey: new Uint8Array(32),
	prefix: null,
	outputSize: 0
};

/** A pool of `count` header workers that answer only when told to. */
function pool(count: number) {
	const channels = Array.from({ length: count }, () => new MessageChannel());
	const arrivals: Array<{ worker: number; message: HeaderRequest }> = [];
	let waiting: (() => void) | null = null;

	for (const [worker, { port2 }] of channels.entries()) {
		port2.onmessage = ({ data }: MessageEvent<HeaderRequest>) => {
			arrivals.push({ worker, message: data });
			waiting?.();
		};
	}

	const headers = new HeaderPool(channels.map(({ port1 }) => port1));

	return {
		prepare: () =>
			headers.prepare(
				{ mode: 'encrypt', credentials: passphrase.encrypt },
				{ kind: 'synthetic', size: 0 },
				1
			),
		/** The next message a worker gets, and which worker it went to. */
		async next() {
			while (arrivals.length === 0) await new Promise<void>((resolve) => (waiting = resolve));

			return arrivals.shift()!;
		},
		answer(worker: number, response: HeaderResponse) {
			channels[worker]!.port2.postMessage(response);
		}
	};
}

describe('HeaderPool', () => {
	describe('prepare', () => {
		test('two headers asked for at once go to two workers', async () => {
			const { prepare, next } = pool(2);
			void prepare();
			void prepare();

			expect([(await next()).worker, (await next()).worker]).toEqual([0, 1]);
		});

		test('a header goes to the worker that has answered, which is the least busy', async () => {
			const { prepare, next, answer } = pool(2);
			const first = prepare();
			void prepare();
			const { message } = await next();
			await next();
			answer(0, { type: 'prepared', request: message.request, prepared });
			await first;
			void prepare();

			expect((await next()).worker).toBe(0);
		});

		test('a header resolves with what its worker prepared', async () => {
			const { prepare, next, answer } = pool(1);
			const header = prepare();
			const { message } = await next();
			answer(0, { type: 'prepared', request: message.request, prepared });

			expect(await header).toEqual(prepared);
		});

		test('a header that can’t be prepared rejects with its worker’s error', async () => {
			const { prepare, next, answer } = pool(1);
			const header = prepare();
			const { message } = await next();

			answer(0, {
				type: 'failed',
				request: message.request,
				error: { code: 'wrong-credentials', message: 'no identity matched' }
			});

			await expect(header).rejects.toEqual(
				new EngineError('wrong-credentials', 'no identity matched')
			);
		});

		test('an answer to a request nobody made is ignored', async () => {
			const { prepare, next, answer } = pool(1);
			const header = prepare();
			const { message } = await next();
			answer(0, {
				type: 'prepared',
				request: message.request + 1,
				prepared: { ...prepared, outputSize: 1 }
			});
			answer(0, { type: 'prepared', request: message.request, prepared });

			expect(await header).toEqual(prepared);
		});
	});
});
