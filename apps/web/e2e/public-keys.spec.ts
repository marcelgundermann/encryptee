import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { chooseFile, openTool } from './tool.ts';

/** Unpadded base64 of random bytes, as in an age header. */
const randomBase64 = (size: number) => randomBytes(size).toString('base64').replace(/=+$/, '');

const INVALID_KEY = 'That isn’t a valid public key.';

test.describe('Public keys', () => {
	test('someone creates a key, encrypts a file to it, and decrypts it with the key file', async ({
		page
	}) => {
		const plain = randomBytes(300_000);
		await openTool(page);
		await page.getByRole('button', { name: 'Keys' }).click();
		const keys = page.getByRole('dialog', { name: 'Keys' });
		await keys.getByRole('button', { name: 'Create my key' }).click();
		const keyPassphrase = (await keys.getByRole('status', { name: 'Passphrase' }).textContent())!;
		const savedKey = page.waitForEvent('download');
		await keys.getByRole('button', { name: 'Save key file' }).click();
		const keyDownload = await savedKey;
		expect(keyDownload.suggestedFilename()).toBe('key.age');
		const keyFile = await readFile(await keyDownload.path());
		const publicKey = (await keys.getByText(/^age1pq1/).textContent())!;
		await keys.getByRole('button', { name: 'Close' }).click();

		await chooseFile(page, 'notes.txt', plain);
		await page.getByRole('radio', { name: 'Public keys' }).check({ force: true });
		await page.getByLabel('Paste a public key (age1…)').fill(publicKey);
		await page.getByRole('button', { name: 'Add', exact: true }).click();
		const encrypted = page.waitForEvent('download');
		await page.getByRole('button', { name: 'Encrypt 1 file' }).click();
		const sealed = await readFile(await (await encrypted).path());

		await page.getByRole('button', { name: 'Do another' }).click();
		await chooseFile(page, 'notes.txt.age', sealed);
		await expect(page.getByRole('heading', { name: 'Encrypted to a public key.' })).toBeVisible();
		await page.getByLabel('Choose your key file').setInputFiles({
			name: 'key.age',
			mimeType: 'application/octet-stream',
			buffer: keyFile
		});
		await page.getByLabel('Key file passphrase').fill(keyPassphrase);
		await page.getByRole('button', { name: 'Use key file' }).click();
		// Opening the protected key file runs scrypt at full strength.
		await expect(page.getByText('Key loaded from key.age')).toBeVisible({ timeout: 30_000 });
		const decrypted = page.waitForEvent('download');
		await page.getByRole('button', { name: 'Decrypt', exact: true }).click();
		expect((await readFile(await (await decrypted).path())).equals(plain)).toBe(true);
	});

	test('a pasted key that isn’t valid is marked until it’s edited or the method switches', async ({
		page
	}) => {
		await openTool(page);
		await chooseFile(page, 'notes.txt', randomBytes(1000));
		await page.getByRole('radio', { name: 'Public keys' }).check({ force: true });
		const paste = page.getByLabel('Paste a public key (age1…)');
		const add = page.getByRole('button', { name: 'Add', exact: true });
		const error = page.getByText(INVALID_KEY);
		await paste.fill('not a key');
		await add.click();
		await expect(error).toBeVisible();
		await expect(paste).toHaveAttribute('aria-invalid', 'true');
		await expect(paste).toHaveAccessibleDescription(INVALID_KEY);

		await paste.press('x');
		await expect(error).toBeHidden();
		await expect(paste).not.toHaveAttribute('aria-invalid');
		await expect(paste).toHaveAccessibleDescription('');

		await add.click();
		await expect(error).toBeVisible();
		await page.getByRole('radio', { name: 'Passphrase' }).check({ force: true });
		await expect(error).toBeHidden();
		await page.getByRole('radio', { name: 'Public keys' }).check({ force: true });
		await expect(error).toBeHidden();
	});

	test('a plain key file loads at once, and a file chosen after it that isn’t a key file leaves no key loaded', async ({
		page
	}) => {
		await openTool(page);
		await page.getByRole('button', { name: 'Keys' }).click();
		const keys = page.getByRole('dialog', { name: 'Keys' });
		await keys.getByRole('button', { name: 'Create my key' }).click();
		await keys.getByRole('checkbox', { name: 'Protect it with a passphrase' }).uncheck();
		const savedKey = page.waitForEvent('download');
		await keys.getByRole('button', { name: 'Save key file' }).click();
		const keyDownload = await savedKey;
		const keyFile = await readFile(await keyDownload.path());
		await keys.getByRole('button', { name: 'Close' }).click();

		// Encrypted to some other key: only loading the key file is tried here.
		const header = `age-encryption.org/v1\n-> X25519 ${randomBase64(32)}\n${randomBase64(32)}\n--- ${randomBase64(32)}\n`;
		await chooseFile(
			page,
			'notes.txt.age',
			Buffer.concat([Buffer.from(header), randomBytes(1000)])
		);
		const chooseKeyFile = page.getByLabel('Choose your key file');
		await chooseKeyFile.setInputFiles({
			name: keyDownload.suggestedFilename(),
			mimeType: 'text/plain',
			buffer: keyFile
		});
		await expect(
			page.getByText(`Key loaded from ${keyDownload.suggestedFilename()}`)
		).toBeVisible();

		await chooseKeyFile.setInputFiles({
			name: 'notes.txt',
			mimeType: 'text/plain',
			buffer: Buffer.from('not a key')
		});
		await expect(page.getByText('That isn’t a valid key file.')).toBeVisible();
		await expect(page.getByText(/^Key loaded from/)).toBeHidden();
		await expect(page.getByRole('button', { name: 'Decrypt', exact: true })).toBeDisabled();
	});

	test('Keys, closed with Esc, opens again', async ({ page }) => {
		await openTool(page);
		const open = page.getByRole('button', { name: 'Keys' });
		const dialog = page.getByRole('dialog', { name: 'Keys' });
		await open.click();
		await expect(dialog).toBeVisible();
		// The browser hides the dialog by itself; only its `close` event lets it open again.
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		await open.click();
		await expect(dialog).toBeVisible();
	});
});
