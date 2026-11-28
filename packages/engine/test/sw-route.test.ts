import { afterEach, describe, expect, test, vi } from 'vitest';
import {
	DOWNLOAD_ROUTE,
	handleDownloadFetch,
	handleDownloadMessage
} from '../src/sinks/sw-route.ts';
import type { DownloadPortMessage } from '../src/sinks/sw-protocol.ts';

afterEach(() => {
	vi.useRealTimers();
});

/** A fetch of `url` as the service worker gets it, and what it was answered with. */
function fetchOf(url: string) {
	const answered: Array<Promise<Response> | Response> = [];

	return {
		answered,
		event: {
			request: new Request(url),
			respondWith: (response: Promise<Response> | Response) => void answered.push(response)
		}
	};
}

/** A download the page announces: its id, and the coordinator's end of its port. */
function announced(name = 'notes.txt.age', size = 5) {
	const id = crypto.randomUUID();
	const { port1: coordinator, port2: port } = new MessageChannel();

	return {
		id,
		coordinator,
		message: { type: 'encryptee-download' as const, id, name, size, port }
	};
}

/** The coordinator writes `text` and ends. */
function send(coordinator: MessagePort, text: string): void {
	const data = new TextEncoder().encode(text).buffer;
	coordinator.postMessage({ type: 'chunk', data } satisfies DownloadPortMessage, [data]);
	coordinator.postMessage({ type: 'end' } satisfies DownloadPortMessage);
}

const url = (id: string) => new URL(DOWNLOAD_ROUTE + id, location.href).href;

describe('handleDownloadMessage', () => {
	test('a download announced is the download route’s', () => {
		expect(handleDownloadMessage({ data: announced().message })).toBe(true);
	});

	test('a keepalive is the download route’s, and only resets the idle timer', () => {
		expect(handleDownloadMessage({ data: { type: 'encryptee-keepalive' } })).toBe(true);
	});

	test('a message without data isn’t the download route’s', () => {
		expect(handleDownloadMessage({ data: undefined })).toBe(false);
	});
});

describe('handleDownloadFetch', () => {
	test('a fetch of another path is left to the other routes', () => {
		const { event, answered } = fetchOf(new URL('/faq', location.href).href);

		expect(handleDownloadFetch(event)).toBe(false);
		expect(answered).toEqual([]);
	});

	test('a fetch of the download path on another site is left alone', () => {
		const { event, answered } = fetchOf(`https://example.com${DOWNLOAD_ROUTE}abc`);

		expect(handleDownloadFetch(event)).toBe(false);
		expect(answered).toEqual([]);
	});

	test('a fetch of an announced download is answered with its bytes', async () => {
		const download = announced();
		handleDownloadMessage({ data: download.message });
		const { event, answered } = fetchOf(url(download.id));

		expect(handleDownloadFetch(event)).toBe(true);
		send(download.coordinator, 'hello');
		const response = await answered[0]!;
		expect(await response.text()).toBe('hello');
	});

	test('an announced download’s answer says its exact size, its name, and that it isn’t to be cached or sniffed', async () => {
		const download = announced("Müller's (1).txt", 5);
		handleDownloadMessage({ data: download.message });
		const { event, answered } = fetchOf(url(download.id));
		handleDownloadFetch(event);
		const response = await answered[0]!;

		expect(Object.fromEntries(response.headers)).toEqual({
			'content-type': 'application/octet-stream',
			'content-length': '5',
			'content-disposition': "attachment; filename*=UTF-8''M%C3%BCller%27s%20%281%29.txt",
			'cache-control': 'no-store',
			'x-content-type-options': 'nosniff'
		});
	});

	test('a fetch that comes before its download is announced waits for it', async () => {
		const download = announced();
		const { event, answered } = fetchOf(url(download.id));
		handleDownloadFetch(event);
		handleDownloadMessage({ data: download.message });
		send(download.coordinator, 'hello');

		expect(await (await answered[0]!).text()).toBe('hello');
	});

	test('a fetch of a download never announced is not found after five seconds', async () => {
		vi.useFakeTimers();
		const { event, answered } = fetchOf(url(crypto.randomUUID()));
		handleDownloadFetch(event);
		await vi.advanceTimersByTimeAsync(5000);
		const response = await answered[0]!;

		expect([response.status, await response.text()]).toEqual([404, 'Download not found']);
	});

	test('a download is answered once: a second fetch of it finds nothing', async () => {
		const download = announced();
		handleDownloadMessage({ data: download.message });
		handleDownloadFetch(fetchOf(url(download.id)).event);
		vi.useFakeTimers();
		const again = fetchOf(url(download.id));
		handleDownloadFetch(again.event);
		await vi.advanceTimersByTimeAsync(5000);

		expect((await again.answered[0]!).status).toBe(404);
	});
});
