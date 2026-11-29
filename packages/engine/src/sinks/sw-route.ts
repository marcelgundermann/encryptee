/**
 * Service-worker side of the streaming download sink. The app's `sw.ts` wires
 * `handleDownloadMessage` and `handleDownloadFetch` into its listeners. The
 * service worker never runs crypto; it only relays bytes from the coordinator
 * into a streaming `Response`.
 */
import { contentDisposition } from './content-disposition.ts';
import { DOWNLOAD_ROUTE, type DownloadControlMessage } from './sw-protocol.ts';
import { createPortStream } from './sw-stream.ts';

/** The service worker's other routes leave this path to `handleDownloadFetch`. */
export { DOWNLOAD_ROUTE };

/**
 * A download the page announced and the browser hasn't fetched yet. Its stream
 * starts with the fetch, so nothing is written to a download that never comes.
 */
interface PendingDownload {
	name: string;
	size: number;
	port: MessagePort;
}

/** How long a fetch waits for its download to be announced. */
const ANNOUNCE_MS = 5000;

const downloads = new Map<string, PendingDownload>();
const arrivals = new Map<string, () => void>();

/**
 * Returns true if the message was a download control message. Only this app's
 * own pages message its service worker, and every branch checks `type` before
 * reading anything else.
 */
export function handleDownloadMessage(event: {
	readonly data: DownloadControlMessage | undefined;
}): boolean {
	const { data } = event;

	if (data?.type === 'encryptee-keepalive') return true;

	if (data?.type !== 'encryptee-download') return false;
	downloads.set(data.id, { name: data.name, size: data.size, port: data.port });
	arrivals.get(data.id)?.();

	return true;
}

/**
 * Returns true if the fetch was for the download route and has been answered.
 * A fetch that comes before its download is announced waits `announceWithin`
 * ms for it, then is answered as not found.
 */
export function handleDownloadFetch(
	event: {
		readonly request: Request;
		respondWith(response: Promise<Response> | Response): void;
	},
	announceWithin = ANNOUNCE_MS
): boolean {
	const url = new URL(event.request.url);

	if (url.origin !== location.origin || !url.pathname.startsWith(DOWNLOAD_ROUTE)) return false;
	const id = url.pathname.slice(DOWNLOAD_ROUTE.length);
	const download = downloads.get(id);

	if (download) {
		// Resolve respondWith immediately: iPadOS kills a pending one after ~70 s.
		event.respondWith(downloadResponse(id, download));
	} else {
		// The control message may still be in flight; wait briefly for it.
		event.respondWith(
			new Promise<Response>((resolve) => {
				const timer = setTimeout(() => {
					arrivals.delete(id);
					resolve(new Response('Download not found', { status: 404 }));
				}, announceWithin);

				arrivals.set(id, () => {
					clearTimeout(timer);
					arrivals.delete(id);
					resolve(downloadResponse(id, downloads.get(id)!));
				});
			})
		);
	}

	return true;
}

function downloadResponse(id: string, download: PendingDownload): Response {
	downloads.delete(id);

	return new Response(createPortStream(download.port), {
		headers: {
			'Content-Type': 'application/octet-stream',
			// Exact length: iOS truncates downloads without one.
			'Content-Length': String(download.size),
			'Content-Disposition': contentDisposition(download.name),
			'Cache-Control': 'no-store',
			'X-Content-Type-Options': 'nosniff'
		}
	});
}
