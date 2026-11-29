import type { EncryptCredentials } from '@encryptee/engine';
import type { Method } from './encrypt-attempt.ts';

/** What the encrypt card encrypts for: the passphrase chosen, or the public keys. Null until there's a passphrase. */
export function encryptCredentials(
	method: Method,
	passphrase: string | null,
	publicKeys: string[]
): EncryptCredentials | null {
	return method === 'passphrase'
		? passphrase === null
			? null
			: { kind: 'passphrase', passphrase }
		: { kind: 'public-keys', publicKeys };
}
