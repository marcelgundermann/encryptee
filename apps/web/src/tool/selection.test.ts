import { describe, expect, test } from 'vitest';
import { classify } from './selection.ts';

/** An age file whose header has these stanzas' recipient types, e.g. `scrypt`; never decryptable. */
function ageFile(name: string, ...types: string[]): File {
	const stanzas = types.map((type) => `-> ${type} c3RhbnphIGFyZ3VtZW50\nYm9keQ\n`).join('');

	return new File([`age-encryption.org/v1\n${stanzas}--- bWFj\npayload`], name);
}

const plain = (name: string) => new File(['just some text'], name);

/** A file whose bytes can't be read, like a folder dropped in Chromium. */
class UnreadableFile extends File {
	override slice(): Blob {
		return new UnreadableBlob();
	}
}

class UnreadableBlob extends Blob {
	override async arrayBuffer(): Promise<ArrayBuffer> {
		throw new DOMException('The file could not be read.', 'NotReadableError');
	}
}

const passphraseFile = ageFile('notes.txt.age', 'scrypt');
const keyFile = ageFile('photo.jpg.age', 'mlkem768x25519');
const armoredFile = new File(['-----BEGIN AGE ENCRYPTED FILE-----\n'], 'armored.age');

describe('classify', () => {
	test('no files are no selection', async () => {
		expect(await classify([])).toEqual({ kind: 'none' });
	});

	test.each([
		['a plaintext file', [plain('notes.txt')]],
		['a plaintext file named .age, since names never decide', [plain('notes.age')]],
		['several plaintext files', [plain('a.txt'), plain('b.txt')]]
	])('%s is encrypted', async (_, files) => {
		expect(await classify(files)).toEqual({ kind: 'encrypt', files });
	});

	test.each([
		['a file encrypted with a passphrase', [passphraseFile], 'passphrase'],
		['several files encrypted with a passphrase', [passphraseFile, passphraseFile], 'passphrase'],
		['a file encrypted to a key', [keyFile], 'private-key'],
		['a file encrypted to several keys', [ageFile('a.age', 'X25519', 'X25519')], 'private-key'],
		[
			'a file encrypted with a passphrase and to a key',
			[ageFile('a.age', 'scrypt', 'X25519')],
			'private-key'
		]
	])('%s is decrypted with its %s', async (_, files, decryptsWith) => {
		expect(await classify(files)).toEqual({ kind: 'decrypt', files, decryptsWith });
	});

	test.each([
		[
			'plaintext and encrypted files',
			[plain('a.txt'), keyFile],
			'Drop either files to encrypt or encrypted files to decrypt, not both at once.'
		],
		[
			'files encrypted with a passphrase and to a key',
			[passphraseFile, keyFile],
			'Some of these files use a passphrase and some use a key. Decrypt them separately.'
		],
		[
			'an armored age file',
			[armoredFile],
			'Armored age files (-----BEGIN AGE ENCRYPTED FILE-----) aren’t supported yet.'
		],
		[
			'an armored age file among others',
			[plain('a.txt'), keyFile, armoredFile],
			'Armored age files (-----BEGIN AGE ENCRYPTED FILE-----) aren’t supported yet.'
		]
	])('%s can’t be used, and say why', async (_, files, message) => {
		expect(await classify(files)).toEqual({ kind: 'invalid', files, message });
	});

	test.each([
		['a folder the browser lists as an empty file', [new File([], 'photos')]],
		['a folder the browser lists no file for', []],
		['files dropped with a folder', [plain('a.txt'), new File([], 'photos')]]
	])('%s can’t be used, and says why', async (_, files) => {
		expect(await classify(files, true)).toEqual({
			kind: 'invalid',
			files,
			message: 'Encryptee works on files, not folders. Drop the files inside it instead.'
		});
	});

	test('a file that can’t be read can’t be used', async () => {
		const files = [plain('a.txt'), new UnreadableFile([], 'gone.txt')];

		expect(await classify(files)).toEqual({
			kind: 'invalid',
			files,
			message: 'This file can’t be read. It may have been moved, changed or deleted.'
		});
	});
});
