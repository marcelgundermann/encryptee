import {
	chooseSaveLocation,
	mixesPqAndClassic,
	startJob,
	validatePublicKeys,
	whereToSave,
	type EncryptCredentials,
	type Job
} from '@encryptee/engine';
import { useEffect, useEffectEvent, useReducer, useState, type SubmitEvent } from 'react';
import { errorMessage, strings } from '#/strings.ts';
import { canEncrypt, IDLE, nextAttempt, type Method } from './encrypt-attempt.ts';
import { encryptCredentials } from './encrypt-credentials.ts';
import { usePassphraseChoice } from './PassphraseChoice.tsx';
import { pastedKeys, shortKey, withKeys } from './pasted-keys.ts';
import { Warnings } from './Warnings.tsx';
import {
	Arrow,
	BigButton,
	Card,
	FileLines,
	Hint,
	Kicker,
	LineField,
	Segmented,
	TextButton
} from './ui.tsx';

/** The keys in pasted text; rejects if any isn't valid. Text with no keys resolves at once, with no worker. */
const parseKeys = async (text: string): Promise<string[]> => {
	const keys = pastedKeys(text);

	return keys.length === 0 ? [] : validatePublicKeys(keys);
};

export function EncryptCard(props: {
	files: File[];
	onStart: (job: Job) => void;
	onBack: () => void;
}) {
	const [method, setMethod] = useState<Method>('passphrase');
	const { passphrase, field: passphraseField } = usePassphraseChoice('encrypt');
	const [publicKeys, setPublicKeys] = useState<string[]>([]);
	const [draft, setDraft] = useState('');
	const [attempt, dispatch] = useReducer(nextAttempt, IDLE);

	const ready = canEncrypt(method, passphrase, publicKeys, draft);

	const failed = attempt.status === 'failed' ? attempt : null;
	const pasteError = failed?.kind === 'paste' ? failed.message : null;

	// Every field keeps what's in it; the attempt belonged to the method left behind.
	const chooseMethod = (next: Method) => {
		setMethod(next);
		dispatch({ type: 'switched' });
	};

	const addKeys = (keys: string[]) => {
		setPublicKeys((current) => withKeys(current, keys));
		setDraft('');
	};

	// Pasted keys that are all valid move from the field to the list; anything
	// else stays in the field, and Add or Encrypt says what's wrong with it.
	const addPasted = async (text: string) => {
		try {
			addKeys(await parseKeys(text));
		} catch {}
	};

	// Only the paste field's check, one worker round trip, comes before
	// chooseSaveLocation: the save picker needs the click's user activation.
	const start = async (credentials: EncryptCredentials, signal: AbortSignal) => {
		try {
			const choice = await chooseSaveLocation('encrypt', props.files);

			if (signal.aborted) return;

			if (choice.location) {
				props.onStart(
					startJob({ mode: 'encrypt', files: props.files, save: choice.location, credentials })
				);
			}

			dispatch({ type: 'started' });
		} catch (cause) {
			if (!signal.aborted) dispatch({ type: 'failed', message: errorMessage(cause) });
		}
	};

	// Every pasted key is valid: they join the list, and Encrypt goes on.
	const checked = useEffectEvent(
		(status: 'adding' | 'starting', keys: string[], signal: AbortSignal) => {
			if (signal.aborted) return;

			if (keys.length > 0) addKeys(keys);
			dispatch({ type: 'checked' });

			if (status === 'adding') return;
			const credentials = encryptCredentials(method, passphrase, withKeys(publicKeys, keys));

			// Encrypt can be pressed only once there's a passphrase, so there is one here.
			if (credentials) void start(credentials, signal);
		}
	);

	const refused = useEffectEvent((cause: unknown) => {
		dispatch({ type: 'refused', message: errorMessage(cause) });
	});

	// The attempt owns what it's waiting for: once it's left behind, the
	// answers count for nothing.
	useEffect(() => {
		if (attempt.status !== 'adding' && attempt.status !== 'starting') return;
		const controller = new AbortController();
		const { signal } = controller;
		const { status } = attempt;

		parseKeys(attempt.pasted).then(
			(keys) => checked(status, keys, signal),
			(cause: unknown) => {
				if (!signal.aborted) refused(cause);
			}
		);

		return () => controller.abort();
	}, [attempt]);

	const submit = (event: SubmitEvent) => {
		event.preventDefault();
		dispatch({ type: 'encrypt', method, draft });
	};

	const add = () => dispatch({ type: 'add', pasted: draft });

	return (
		<Card>
			<form onSubmit={submit}>
				<Kicker heading>{strings.selection.encrypt(props.files.length)}</Kicker>
				<FileLines files={props.files} />
				<TextButton tone="muted" className="mt-3" onClick={props.onBack}>
					{strings.selection.other}
				</TextButton>

				<Segmented
					label={strings.encrypt.whoCanOpen}
					value={method}
					onChange={chooseMethod}
					options={[
						{ value: 'passphrase', label: strings.encrypt.passphrase },
						{ value: 'public-keys', label: strings.encrypt.publicKeys }
					]}
				/>

				{method === 'passphrase' && passphraseField}

				{method === 'public-keys' && (
					<>
						{publicKeys.length > 0 && (
							<ul className="mt-6 flex flex-wrap gap-2">
								{publicKeys.map((key) => (
									<li
										key={key}
										className="flex items-center gap-1 rounded-full bg-fg py-1 pr-1 pl-4 font-mono text-sm text-canvas"
									>
										{shortKey(key)}
										<button
											type="button"
											aria-label={strings.encrypt.removeKey(shortKey(key))}
											onClick={() => setPublicKeys((current) => current.filter((k) => k !== key))}
											className="hit-area grid size-8 place-items-center rounded-full transition-colors outline-hidden hover:bg-canvas/20 focus-visible:bg-canvas focus-visible:text-fg"
										>
											<svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5">
												<path
													d="M4 4l8 8M12 4l-8 8"
													stroke="currentColor"
													strokeWidth="1.75"
													strokeLinecap="round"
												/>
											</svg>
										</button>
									</li>
								))}
							</ul>
						)}
						<LineField
							id="encrypt-paste"
							label={strings.encrypt.pasteKey}
							input={{
								value: draft,
								spellCheck: false,
								autoComplete: 'off',
								className: 'font-mono text-base',
								'aria-invalid': pasteError !== null || undefined,
								'aria-describedby': pasteError === null ? undefined : 'encrypt-paste-error',
								onChange: (e) => {
									setDraft(e.target.value);
									dispatch({ type: 'edited' });
								},
								onPaste: (e) => {
									if (draft.trim() === '') void addPasted(e.clipboardData.getData('text'));
								},
								onKeyDown: (e) => {
									if (e.key === 'Enter') {
										e.preventDefault();
										add();
									}
								}
							}}
							action={<TextButton onClick={add}>{strings.encrypt.addKey}</TextButton>}
						/>
						{pasteError !== null && (
							<Hint id="encrypt-paste-error" tone="error">
								{pasteError}
							</Hint>
						)}
						{mixesPqAndClassic(publicKeys) && (
							<Hint tone="warning">{strings.encrypt.mixedKeys}</Hint>
						)}
					</>
				)}

				{failed?.kind === 'job' && <Hint tone="error">{failed.message}</Hint>}
				<Warnings files={props.files} />
				<BigButton type="submit" disabled={!ready || attempt.status === 'starting'}>
					{strings.encrypt.submit(props.files.length)}
					<Arrow />
				</BigButton>
				<p className="mt-3 text-center text-sm text-muted">
					{whereToSave(props.files.length) === 'ask'
						? strings.encrypt.savePicker(props.files.length)
						: strings.encrypt.saveDownload}
				</p>
			</form>
		</Card>
	);
}
