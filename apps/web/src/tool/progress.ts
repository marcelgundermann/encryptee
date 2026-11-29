import type { JobFile, JobSnapshot } from '@encryptee/engine';
import { formatBytes, strings } from '#/strings.ts';

/** How far a running job has got: its bar, its number, the file it's on and its speed. */
export interface Progress {
	fraction: number;
	percent: number;
	current: JobFile;
	/** Bytes read a second and the seconds left, once the job has run for a second. */
	rate: { perSecond: number; secondsLeft: number } | null;
}

export function jobProgress(snapshot: JobSnapshot): Progress {
	const { workDone, workTotal } = snapshot;
	const fraction = workTotal === 0 ? 0 : workDone / workTotal;
	const percent = Math.floor(100 * fraction);

	const current = currentFile(snapshot);
	const seconds = (snapshot.updatedAt - snapshot.startedAt) / 1000;
	const perSecond = seconds > 1 && workDone > 0 ? workDone / seconds : null;

	return {
		fraction,
		percent,
		current,
		rate: perSecond === null ? null : { perSecond, secondsLeft: (workTotal - workDone) / perSecond }
	};
}

/** The file a running job is on: the one checked or run, else its first. */
function currentFile(snapshot: JobSnapshot): JobFile {
	return (
		snapshot.files.find((file) => file.status === 'checking' || file.status === 'running') ??
		snapshot.files[0]!
	);
}

/**
 * The step the job's current file is on, where a job has two, and how far that
 * step has got through the job's files, in their real sizes.
 */
export function stepLine(snapshot: JobSnapshot): string {
	const { bytesDone, bytesTotal } = snapshot;
	const current = currentFile(snapshot);

	const bytes =
		bytesDone === 0 ? null : strings.job.of(formatBytes(bytesDone), formatBytes(bytesTotal));

	const step =
		current.status === 'checking'
			? strings.job.checking
			: current.status === 'running' && snapshot.checksFirst
				? strings.job.decrypting
				: null;

	if (!step) return bytes ?? strings.job.preparing;

	return bytes ? `${step} ${bytes}` : step;
}
