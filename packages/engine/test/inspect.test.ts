import { describe, expect, test } from 'vitest';
import { inspectFile } from '../src/inspect.ts';

/** An age file whose header has stanzas of these recipient types, e.g. `scrypt`. */
function ageFile(...types: string[]): Blob {
	const stanzas = types.map((type) => `-> ${type} c3RhbnphIGFyZ3VtZW50\nYm9keQ\n`).join('');

	return new Blob([`age-encryption.org/v1\n${stanzas}--- bWFj\npayload`]);
}

describe('inspectFile', () => {
	test.each([
		['an empty file', { kind: 'plaintext' }, new Blob([])],
		['a plaintext file', { kind: 'plaintext' }, new Blob(['hello'])],
		[
			'an armored age file',
			{ kind: 'armored' },
			new Blob(['-----BEGIN AGE ENCRYPTED FILE-----\nYWdl\n'])
		],
		[
			'a file encrypted with a passphrase',
			{ kind: 'encrypted', decryptsWith: 'passphrase' },
			ageFile('scrypt')
		],
		[
			'a file encrypted to a public key',
			{ kind: 'encrypted', decryptsWith: 'private-key' },
			ageFile('X25519')
		],
		[
			'a file encrypted to a post-quantum key',
			{ kind: 'encrypted', decryptsWith: 'private-key' },
			ageFile('mlkem768x25519')
		],
		[
			'a file with a passphrase and a public key, which only a key can try',
			{ kind: 'encrypted', decryptsWith: 'private-key' },
			ageFile('scrypt', 'X25519')
		],
		[
			'an age file whose header never ends, so a key tries it and the job says why',
			{ kind: 'encrypted', decryptsWith: 'private-key' },
			new Blob(['age-encryption.org/v1\n-> scrypt c2FsdA 18\n'])
		]
	])('%s is %j', async (_, info, file) => {
		expect(await inspectFile(file)).toEqual(info);
	});
});
