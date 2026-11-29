import type { DecryptCredentials, DecryptsWith } from '@encryptee/engine';
import type { Keys } from './key-file.ts';

/** What the decrypt card checks: the passphrase typed, or the loaded key file's private keys. Null until there's one. */
export function decryptCredentials(
	decryptsWith: DecryptsWith,
	passphrase: string,
	keys: Keys | null
): DecryptCredentials | null {
	return decryptsWith === 'passphrase'
		? passphrase
			? { kind: 'passphrase', passphrase }
			: null
		: keys
			? { kind: 'private-keys', privateKeys: keys.privateKeys }
			: null;
}
