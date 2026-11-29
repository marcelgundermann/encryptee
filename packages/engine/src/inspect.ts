import { readHeader, stanzaTypes } from './format/age.ts';
import { readBlob } from './read.ts';

/** What decrypts an encrypted file: a passphrase when its only stanza is scrypt, else a private key. */
export type DecryptsWith = 'passphrase' | 'private-key';

/** What a file is, which decides between encrypt and decrypt. */
export type FileInfo =
	| { kind: 'plaintext' }
	| { kind: 'encrypted'; decryptsWith: DecryptsWith }
	/** Armored age, which Encryptee recognizes but can't decrypt. */
	| { kind: 'armored' };

/**
 * Looks at a file's first bytes to decide between encrypt and decrypt. This
 * sniffs the header, never the extension, and does no cryptography.
 */
export async function inspectFile(file: Blob): Promise<FileInfo> {
	const { kind, header } = await readHeader(readBlob(file), file.size);

	if (kind === 'plain') return { kind: 'plaintext' };

	if (kind === 'age-armored') return { kind: 'armored' };
	// An unreadable header names no stanzas, so a private key gets to try it
	// and the job says what's wrong with it.
	const types = header ? stanzaTypes(header) : [];

	return {
		kind: 'encrypted',
		decryptsWith: types.length === 1 && types[0] === 'scrypt' ? 'passphrase' : 'private-key'
	};
}
