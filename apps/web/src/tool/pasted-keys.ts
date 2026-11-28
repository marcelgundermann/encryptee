/** The public keys in pasted text, separated by whitespace. */
export function pastedKeys(text: string): string[] {
	return text.split(/\s+/).filter(Boolean);
}

/** `list` with `keys` after it, each key once. */
export function withKeys(list: readonly string[], keys: readonly string[]): string[] {
	return [...new Set([...list, ...keys])];
}

/** A public key short enough to show in a list: its start and its end. */
export function shortKey(key: string): string {
	return `${key.slice(0, 12)}…${key.slice(-4)}`;
}
