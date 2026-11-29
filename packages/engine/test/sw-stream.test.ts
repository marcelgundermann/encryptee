import { describe, expect, test } from 'vitest';
import { EngineError } from '../src/errors.ts';
import {
	SW_CREDIT_WINDOW,
	SW_MAX_MESSAGE_BYTES,
	type DownloadPortMessage
} from '../src/sinks/sw-protocol.ts';
import { SwDownloadSink, createPortStream } from '../src/sinks/sw-stream.ts';
import { concat, equalBytes, randomBytes } from './helpers.ts';

/**
 * Both ends of one download's port: the coordinator writes, the service worker
 * reads. The browser has `startWithin` ms to fetch it.
 */
function download(startWithin?: number) {
	const { port1, port2 } = new MessageChannel();

	return {
		coordinator: port1,
		serviceWorker: port2,
		sink: new SwDownloadSink(port1, startWithin),
		reader: createPortStream(port2).getReader()
	};
}

async function readAll(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<Uint8Array[]> {
	const chunks: Uint8Array[] = [];

	for (let r = await reader.read(); !r.done; r = await reader.read()) chunks.push(r.value);

	return chunks;
}

/** Resolves once `count` messages of `type` have reached `port` and its own handler has run. */
function arrived(port: MessagePort, type: string, count = 1): Promise<void> {
	const listening = new AbortController();
	let seen = 0;

	return new Promise((resolve) => {
		const onMessage = ({ data }: MessageEvent<{ type: string }>) => {
			if (data.type !== type || ++seen < count) return;
			listening.abort();
			resolve();
		};

		port.addEventListener('message', onMessage, { signal: listening.signal });
	});
}

/** Resolves once every message `from` posted so far has reached `to`, its other end. */
async function delivered(from: MessagePort, to: MessagePort): Promise<void> {
	const probe = arrived(to, 'probe');
	from.postMessage({ type: 'probe' });
	await probe;
}

/** Resolves in a task of its own, after the tasks queued before it. */
const nextTask = () => new Promise((resolve) => setTimeout(resolve));

/** Whether `promise` has settled yet, read without waiting for it. */
function watch(promise: Promise<void>) {
	const watched = { settled: false };

	promise.then(
		() => (watched.settled = true),
		() => (watched.settled = true)
	);

	return watched;
}

const messages = (count: number) => new Uint8Array(count * SW_MAX_MESSAGE_BYTES);

describe('SwDownloadSink', () => {
	test('delivers the bytes in order, in messages no larger than Safari accepts', async () => {
		const { sink, reader } = download();
		const input = randomBytes(3 * SW_MAX_MESSAGE_BYTES + 17);
		const received = readAll(reader);
		await sink.write(input);
		await sink.drain();
		await sink.close();
		const chunks = await received;

		expect(chunks.map((chunk) => chunk.length)).toEqual([
			SW_MAX_MESSAGE_BYTES,
			SW_MAX_MESSAGE_BYTES,
			SW_MAX_MESSAGE_BYTES,
			17
		]);
		expect(equalBytes(concat(chunks), input)).toBe(true);
	});

	test('a closed download is saved', async () => {
		const { sink } = download();

		expect(await sink.close()).toEqual({ kind: 'saved' });
	});

	test('a write waits for credit until the reader drains', async () => {
		const { sink, reader, coordinator, serviceWorker } = download();
		const windowFull = arrived(serviceWorker, 'chunk', SW_CREDIT_WINDOW);
		// One message more than the credit window, so the last one has to wait.
		const write = sink.write(messages(SW_CREDIT_WINDOW + 1));
		const written = watch(write);
		await windowFull;
		// Any credit the stream granted for the full window would be here by now.
		await delivered(serviceWorker, coordinator);

		expect(written.settled).toBe(false);
		await reader.read();
		await write;
	});

	test('a download has taken its bytes only once the browser has read the last one', async () => {
		const { sink, reader, coordinator, serviceWorker } = download();
		await sink.write(messages(3));
		const ended = arrived(serviceWorker, 'end');
		const drain = sink.drain();
		const drained = watch(drain);
		await ended;
		// Had the stream said it was taken at its end, that would be here by now.
		await delivered(serviceWorker, coordinator);

		expect(drained.settled).toBe(false);
		await readAll(reader);
		await drain;
	});

	test('an empty download is taken once the browser has read its end', async () => {
		const { sink, reader } = download();
		const drain = sink.drain();

		expect(await readAll(reader)).toEqual([]);
		await drain;
	});

	test('a write after the download was taken is a bug', async () => {
		const { sink, reader } = download();
		const drain = sink.drain();
		await readAll(reader);
		await drain;

		await expect(sink.write(new Uint8Array(1))).rejects.toEqual(
			new EngineError('internal', 'a write after the download ended')
		);
	});

	test('cancelling a download whose bytes are all written but not read fails it as cancelled', async () => {
		const { sink, reader } = download();
		await sink.write(messages(3));
		const drain = sink.drain();
		await reader.cancel();

		await expect(drain).rejects.toEqual(new EngineError('cancelled', 'the download was cancelled'));
	});

	test('cancelling the download in the browser fails the waiting write as cancelled', async () => {
		const { sink, reader, serviceWorker } = download();
		const windowFull = arrived(serviceWorker, 'chunk', SW_CREDIT_WINDOW);
		const write = sink.write(messages(SW_CREDIT_WINDOW + 1));
		await windowFull;
		await reader.cancel();

		await expect(write).rejects.toEqual(new EngineError('cancelled', 'the download was cancelled'));
	});

	test('a download the browser hasn’t fetched yet, before its time is up, is still waiting', async () => {
		const sink = new SwDownloadSink(new MessageChannel().port1);
		const written = watch(sink.write(new Uint8Array(1)));
		await nextTask();

		expect(written.settled).toBe(false);
	});

	test('a download the browser never fetches fails the save once its time is up', async () => {
		const sink = new SwDownloadSink(new MessageChannel().port1, 0);

		await expect(sink.write(new Uint8Array(1))).rejects.toEqual(
			new EngineError('save-failed', 'the browser never fetched the download')
		);
	});

	test('a download the browser fetched in time may take as long as it likes', async () => {
		const startWithin = 20;
		const { sink, reader } = download(startWithin);
		await sink.write(new Uint8Array(1));
		// A timer started after the sink's, with its timeout, runs after it.
		await new Promise((resolve) => setTimeout(resolve, startWithin));
		await sink.write(new Uint8Array(1));
		const drain = sink.drain();

		expect(await readAll(reader)).toEqual([new Uint8Array(1), new Uint8Array(1)]);
		await drain;
	});

	test('an abort errors the stream, so the browser fails the download', async () => {
		const { sink, reader } = download();
		await sink.abort({ code: 'corrupted', message: 'tampered' });

		await expect(reader.read()).rejects.toEqual(new Error('tampered'));
	});
});

describe('createPortStream', () => {
	test('a new download grants the coordinator a window of credit', async () => {
		const { port1, port2 } = new MessageChannel();
		const credit = new Promise((resolve) => (port1.onmessage = ({ data }) => resolve(data)));
		createPortStream(port2);

		expect(await credit).toEqual({ type: 'credit', credits: SW_CREDIT_WINDOW });
	});

	test('a chunk delivered after the download was cancelled is dropped', async () => {
		const { port2 } = new MessageChannel();
		await createPortStream(port2).cancel();
		const errors: string[] = [];
		const listening = new AbortController();

		// What a listener throws is reported to the window.
		addEventListener('error', ({ message }) => errors.push(message), { signal: listening.signal });

		// Firefox delivers the messages that were queued before the port closed.
		const chunk: DownloadPortMessage = { type: 'chunk', data: new ArrayBuffer(1) };
		port2.dispatchEvent(new MessageEvent('message', { data: chunk }));
		listening.abort();

		expect(errors).toEqual([]);
	});
});
