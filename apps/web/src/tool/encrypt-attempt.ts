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

export type AttemptEvent =
	/** The method switched: the attempt belonged to the one left behind. */
	| { type: 'switched' }
	/** The paste field's text changed. */
	| { type: 'edited' }
	/** Add or Enter. */
	| { type: 'add'; pasted: string }
	/** Encrypt: for public keys, the paste field's text is checked first. */
	| { type: 'encrypt'; method: Method; draft: string }
	/** Every key in the pasted text is valid. */
	| { type: 'checked' }
	/** The pasted text isn't valid. */
	| { type: 'refused'; message: string }
	/** The job started, or no save location was chosen. */
	| { type: 'started' }
	/** Choosing the save location or starting the job failed. */
	| { type: 'failed'; message: string };

/** The only way the encrypt card's attempt changes. */
export function nextAttempt(attempt: Attempt, event: AttemptEvent): Attempt {
	switch (event.type) {
		case 'switched':
		case 'started':
			return IDLE;
		case 'edited':
			// New text leaves behind a check of the old and the error about it; a job
			// that failed to start keeps its error.
			return attempt.status === 'failed' && attempt.kind === 'job' ? attempt : IDLE;
		case 'add':
			return { status: 'adding', pasted: event.pasted };
		case 'encrypt':
			return { status: 'starting', pasted: event.method === 'public-keys' ? event.draft : '' };
		case 'checked':
			// Added keys are done with; Encrypt goes on to the save location.
			return attempt.status === 'adding' ? IDLE : attempt;
		case 'refused':
			return { status: 'failed', kind: 'paste', message: event.message };
		case 'failed':
			return { status: 'failed', kind: 'job', message: event.message };
	}
}
