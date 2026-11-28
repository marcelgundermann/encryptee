/** Who can open the encrypted files. */
export type Method = 'passphrase' | 'public-keys';

/**
 * Where the encrypt card's latest attempt stands. A new attempt or a switch of
 * method leaves it behind, and so does an edit of the paste field, unless the
 * job failed to start. An attempt left behind drops whatever it was still
 * waiting for.
 */
export type Attempt =
	| { status: 'idle' }
	/** Add or Enter: the paste field's keys join the list once they're all valid. */
	| { status: 'adding'; pasted: string }
	/** Encrypt: the paste field's keys, if any, are checked, then the save location chosen and the job started. One click, one job. */
	| { status: 'starting'; pasted: string }
	/** The paste field's text isn't valid, shown under it, or choosing the save location or starting the job failed. */
	| { status: 'failed'; kind: 'paste' | 'job'; message: string };

export const IDLE: Attempt = { status: 'idle' };

/** Whether Encrypt can be pressed. Keys still in the paste field count: they're added on submit. */
export function canEncrypt(
	method: Method,
	passphrase: string | null,
	publicKeys: readonly string[],
	draft: string
): boolean {
	return method === 'passphrase'
		? passphrase !== null
		: publicKeys.length > 0 || draft.trim() !== '';
}

/** Encrypt, pressed: for public keys, the paste field's text is checked first. */
export function startAttempt(method: Method, draft: string): Attempt {
	return { status: 'starting', pasted: method === 'public-keys' ? draft : '' };
}

/**
 * The attempt once the paste field's text changes. New text leaves behind a
 * check of the old and the error about it; a job that failed to start keeps
 * its error.
 */
export function afterEdit(current: Attempt): Attempt {
	return current.status === 'failed' && current.kind === 'job' ? current : IDLE;
}
