import type { JobFile, JobSnapshot } from '@encryptee/engine';
import { strings } from '#/strings.ts';

/** What the job came to, for its headline: cancelled, or how many of its files are done. */
export function finishedHeadline(snapshot: JobSnapshot): string {
	const total = snapshot.files.length;
	const done = snapshot.files.filter((file) => file.status === 'done').length;

	if (snapshot.status === 'cancelled') return strings.failed.cancelled;

	if (done === total) return strings.done[snapshot.mode](total);

	if (done > 0) return strings.done.partial[snapshot.mode](done, total);

	return strings.failed[snapshot.mode];
}

const order = { failed: 0, cancelled: 1, checking: 1, running: 1, waiting: 1, done: 2 } as const;

/** A finished job's files, failures first, so they're never behind the "and N more" line. */
export function listedFiles(files: readonly JobFile[]): JobFile[] {
	return files.toSorted((a, b) => order[a.status] - order[b.status]);
}

/** What happened to one file of a finished job. */
export function fileOutcome(file: JobFile): string {
	return file.status === 'done'
		? strings.done.file
		: file.status === 'failed'
			? strings.errors[file.error.code]
			: strings.failed.cancelled;
}
