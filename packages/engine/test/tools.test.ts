import { describe, expect, test } from 'vitest';
import { EngineError } from '../src/errors.ts';
import { readKeyFile, saveKeyFile, validatePublicKeys } from '../src/tools.ts';
import { PRIVATE_KEY, PUBLIC_KEY } from './helpers.ts';

describe('key tools', () => {
	test('a key tool runs in the tools worker and resolves with its answer', async () => {
		expect(await validatePublicKeys([` ${PUBLIC_KEY}\n`])).toEqual([PUBLIC_KEY]);
	});

	test('a key tool that fails rejects with its engine error', async () => {
		await expect(validatePublicKeys(['age1qqqq'])).rejects.toEqual(
			new EngineError('invalid-public-key', 'invalid public key: age1qqqq')
		);
	});

	test('key tools called at once each get their own answer', async () => {
		const answers = await Promise.all([
			readKeyFile(new TextEncoder().encode(PRIVATE_KEY)),
			validatePublicKeys([PUBLIC_KEY])
		]);

		expect(answers).toEqual([
			{ protected: false, privateKeys: [PRIVATE_KEY], publicKeys: [PUBLIC_KEY] },
			[PUBLIC_KEY]
		]);
	});
});

/** The next download the page starts, caught before the browser saves it. */
function nextDownload(): Promise<{ name: string; text: string }> {
	return new Promise((resolve) => {
		const onClick = (event: MouseEvent) => {
			if (!(event.target instanceof HTMLAnchorElement)) return;
			event.preventDefault();
			document.removeEventListener('click', onClick, { capture: true });
			const { download, href } = event.target;
			void fetch(href)
				.then((response) => response.text())
				.then((text) => resolve({ name: download, text }));
		};

		document.addEventListener('click', onClick, { capture: true });
	});
}

describe('saveKeyFile', () => {
	test('a key file saved without a passphrase is downloaded as key.txt, as age-keygen writes it', async () => {
		const download = nextDownload();

		expect(
			await saveKeyFile({ type: 'x25519', publicKey: PUBLIC_KEY, privateKey: PRIVATE_KEY }, null)
		).toBe('key.txt');
		expect(await download).toEqual({
			name: 'key.txt',
			text: expect.stringMatching(
				new RegExp(
					`^# created: \\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z\\n# public key: ${PUBLIC_KEY}\\n${PRIVATE_KEY}\\n$`
				)
			)
		});
	});
});
