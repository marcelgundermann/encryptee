import type { DecryptCredentials } from '@encryptee/engine';
import type { Keys } from './key-file.ts';

/** What the decrypt card checks: the passphrase typed, or the loaded key file's private keys. Null until there's one. */
export function decryptCredentials(
	unlock: 'passphrase' | 'private-key',
	passphrase: string,
	keys: Keys | null
): DecryptCredentials | null {
	return unlock === 'passphrase'
		? passphrase
			? { kind: 'passphrase', passphrase }
			: null
		: keys
			? { kind: 'private-keys', privateKeys: keys.privateKeys }
			: null;
}
