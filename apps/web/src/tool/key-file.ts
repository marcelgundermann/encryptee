import type { KeyFileContents } from '@encryptee/engine';

export type Keys = Extract<KeyFileContents, { protected: false }>;

/** Where the key file chosen last stands. */
export type KeyFile =
	| { status: 'none' }
	| { status: 'reading'; file: File }
	/** Protected: it waits for its passphrase. `error` says why the last one didn't decrypt it. */
	| { status: 'protected'; file: File; error: string | null }
	| { status: 'decrypting'; file: File }
	| { status: 'loaded'; file: File; keys: Keys }
	/** It couldn't be read as a key file, so no key is loaded. */
	| { status: 'failed'; error: string };

/** A key file as it starts to be read, or decrypted with `pass`. */
export function readingKeyFile(file: File, pass: string | undefined): KeyFile {
	return pass === undefined ? { status: 'reading', file } : { status: 'decrypting', file };
}

/** A key file that was read: a protected one waits for its passphrase. */
export function keyFileRead(file: File, contents: KeyFileContents): KeyFile {
	return contents.protected
		? { status: 'protected', file, error: null }
		: { status: 'loaded', file, keys: contents };
}

/** A key file that couldn't be read, or decrypted with `pass`: it waits for another passphrase. */
export function keyFileRefused(file: File, pass: string | undefined, error: string): KeyFile {
	return pass === undefined ? { status: 'failed', error } : { status: 'protected', file, error };
}

/** The key file chosen last, unless it failed: its keys once they're read and decrypted. */
export function pickedKeyFile(keyFile: KeyFile): { name: string; keys: Keys | null } | null {
	const file = keyFile.status === 'none' || keyFile.status === 'failed' ? null : keyFile.file;

	return file && { name: file.name, keys: keyFile.status === 'loaded' ? keyFile.keys : null };
}
