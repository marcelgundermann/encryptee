import { readKeyFile } from '@encryptee/engine';
import { useRef, useState, type ReactNode } from 'react';
import { errorMessage, strings } from '#/strings.ts';
import {
	keyFileRead,
	keyFileRefused,
	pickedKeyFile,
	readingKeyFile,
	type KeyFile,
	type Keys
} from './key-file.ts';
import { Hint, LineField, StableLabel, TextButton, touchScreen } from './ui.tsx';

export interface KeyFileReader {
	choose(): void;
	/** The key file chosen last, unless it failed: its keys once it's read and decrypted. */
	picked: { name: string; keys: Keys | null } | null;
	/** A key file is being read or decrypted. */
	reading: boolean;
	/** The hidden file input, the passphrase field a protected key file needs, and why reading failed. */
	field: ReactNode;
}

/**
 * Reads the key file the user chooses, asking for its passphrase if it's
 * protected. A file chosen later replaces one still being read, and a file
 * that fails leaves no key loaded. `onChange` gets `null` as a file starts to
 * read, and its keys once they're read. The screen renders its own button for
 * `choose`, and `field`. The passphrase field's id is `${id}-key-passphrase`.
 */
export function useKeyFile(id: string, onChange: (keys: Keys | null) => void): KeyFileReader {
	const input = useRef<HTMLInputElement>(null);
	const [keyFile, setKeyFile] = useState<KeyFile>({ status: 'none' });
	const [passphrase, setPassphrase] = useState('');
	/** The file the latest read is for. */
	const latest = useRef<File | null>(null);

	/** Reads `file`, decrypting it with `pass` if it's given. */
	const read = async (file: File, pass?: string) => {
		latest.current = file;
		setKeyFile(readingKeyFile(file, pass));
		onChange(null);
		let next: KeyFile;

		try {
			const contents = await readKeyFile(await file.bytes(), pass);
			next = keyFileRead(file, contents);
		} catch (cause) {
			next = keyFileRefused(file, pass, errorMessage(cause));
		}

		// A file chosen later replaced this one while it was read.
		if (latest.current !== file) return;
		setKeyFile(next);

		if (next.status === 'loaded') onChange(next.keys);
	};

	const decryptKeyFile = () => {
		if (keyFile.status === 'protected') void read(keyFile.file, passphrase);
	};

	const field = (
		<>
			<input
				ref={input}
				type="file"
				hidden
				aria-label={strings.keyFile.choose}
				onChange={async (event) => {
					const file = event.currentTarget.files?.[0];
					event.currentTarget.value = '';

					if (!file) return;
					// A passphrase belongs to its key file.
					setPassphrase('');
					await read(file);
				}}
			/>
			{(keyFile.status === 'protected' || keyFile.status === 'decrypting') && (
				<LineField
					id={`${id}-key-passphrase`}
					label={strings.keyFile.passphrase}
					input={{
						type: 'password',
						autoFocus: !touchScreen(),
						value: passphrase,
						onChange: (e) => setPassphrase(e.target.value),
						onKeyDown: (e) => {
							// Enter decrypts the key file, and never submits a form around it.
							if (e.key === 'Enter') {
								e.preventDefault();
								decryptKeyFile();
							}
						}
					}}
					action={
						<TextButton onClick={decryptKeyFile}>
							<StableLabel
								labels={[strings.keyFile.apply, strings.keyFile.checking]}
								shown={keyFile.status === 'decrypting' ? 1 : 0}
							/>
						</TextButton>
					}
				/>
			)}
			{(keyFile.status === 'protected' || keyFile.status === 'failed') && keyFile.error && (
				<Hint tone="error">{keyFile.error}</Hint>
			)}
		</>
	);

	return {
		choose: () => input.current?.click(),
		picked: pickedKeyFile(keyFile),
		reading: keyFile.status === 'reading' || keyFile.status === 'decrypting',
		field
	};
}
