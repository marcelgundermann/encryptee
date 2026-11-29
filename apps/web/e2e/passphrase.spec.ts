import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { chooseFile, FAST, FULL_STRENGTH, openTool, passphraseFile, watchCsp } from './tool.ts';

test.describe('Passphrase', () => {
	test('a first visit encrypts a file with the generated passphrase and decrypts it, through the service worker’s download', async ({
		page
	}) => {
		const violations = watchCsp(page);
		const plain = randomBytes(3 * 1024 * 1024 + 17);
		await openTool(page);
		await chooseFile(page, 'photo.jpg', plain);
		await expect(page.getByText('Encrypting 1 file')).toBeVisible();
		const generated = page.getByRole('status', { name: 'Passphrase' });
		// Page translation can run in the cloud; the passphrase never leaves the device.
		await expect(generated).toHaveAttribute('translate', 'no');
		const passphrase = (await generated.textContent())!;
		const encrypted = page.waitForEvent('download');
		await page.getByRole('button', { name: 'Encrypt 1 file' }).click();
		const encryptedDownload = await encrypted;
		expect(encryptedDownload.suggestedFilename()).toBe('photo.jpg.age');
		await expect(page.getByRole('heading', { name: '1 file encrypted.' })).toBeVisible();
		const sealed = await readFile(await encryptedDownload.path());

		await page.getByRole('button', { name: 'Do another' }).click();
		await chooseFile(page, 'photo.jpg.age', sealed);
		await expect(page.getByRole('heading', { name: 'Encrypted with a passphrase.' })).toBeVisible();
		await page.getByLabel('Passphrase', { exact: true }).fill(passphrase);
		const decrypted = page.waitForEvent('download');
		await page.getByRole('button', { name: 'Decrypt', exact: true }).click();
		const decryptedDownload = await decrypted;
		expect(decryptedDownload.suggestedFilename()).toBe('photo.jpg');
		await expect(page.getByRole('heading', { name: '1 file decrypted.' })).toBeVisible();
		expect((await readFile(await decryptedDownload.path())).equals(plain)).toBe(true);
		expect(violations).toEqual([]);
	});

	test('a wrong passphrase is refused on the card before anything is saved, and the right one then decrypts', async ({
		page
	}) => {
		const plain = randomBytes(1000);
		await openTool(page);
		await chooseFile(page, 'a.txt.age', await passphraseFile(plain, 'right', FAST));
		const passphrase = page.getByLabel('Passphrase', { exact: true });
		const decrypt = page.getByRole('button', { name: 'Decrypt', exact: true });
		await passphrase.fill('wrong');
		let downloads = 0;
		page.on('download', () => downloads++);
		await decrypt.click();
		await expect(
			page.getByText('That doesn’t match. Check the passphrase or key file.')
		).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Encrypted with a passphrase.' })).toBeVisible();
		expect(downloads).toBe(0);

		await passphrase.fill('right');
		const decrypted = page.waitForEvent('download');
		await decrypt.click();
		const download = await decrypted;
		expect(download.suggestedFilename()).toBe('a.txt');
		expect((await readFile(await download.path())).equals(plain)).toBe(true);
	});

	test('a passphrase changed while it’s checked stops the check, which never saves', async ({
		page
	}) => {
		// At age's own work factor, the check takes far longer than a keystroke.
		const sealed = await passphraseFile(randomBytes(1000), 'right', FULL_STRENGTH);
		await openTool(page);
		await chooseFile(page, 'a.txt.age', sealed);
		const passphrase = page.getByLabel('Passphrase', { exact: true });
		const decrypt = page.getByRole('button', { name: 'Decrypt', exact: true });
		await passphrase.fill('right');
		let downloads = 0;
		page.on('download', () => downloads++);
		await decrypt.click();
		await passphrase.press('x');
		await expect(decrypt).toBeEnabled();
		// This check does the same work and starts later, so the one left behind, had it gone on,
		// would have matched and saved before this one is refused.
		await decrypt.click();
		await expect(
			page.getByText('That doesn’t match. Check the passphrase or key file.')
		).toBeVisible({ timeout: 30_000 });
		expect(downloads).toBe(0);

		// A refused passphrase is selected, so typing replaces it.
		await passphrase.pressSequentially('right');
		const decrypted = page.waitForEvent('download');
		await decrypt.click();
		expect((await decrypted).suggestedFilename()).toBe('a.txt');
	});

	test('a changed file, decrypted through the service worker’s download, downloads nothing', async ({
		page
	}) => {
		// Several batches, so a download that started would still be streaming when the last one fails.
		const sealed = await passphraseFile(randomBytes(16 * 1024 * 1024 + 5), 'right', FAST);
		sealed[sealed.length - 1]! ^= 1;
		await openTool(page);
		await chooseFile(page, 'video.mp4.age', sealed);
		await page.getByLabel('Passphrase', { exact: true }).fill('right');
		let downloads = 0;
		page.on('download', () => downloads++);
		await page.getByRole('button', { name: 'Decrypt', exact: true }).click();
		await expect(page.getByRole('heading', { name: 'Couldn’t decrypt.' })).toBeVisible();
		await expect(
			page.getByRole('paragraph').filter({ hasText: 'This file was changed or is incomplete.' })
		).toBeVisible();

		// A download the changed file's job started would have begun before this one.
		await page.getByRole('button', { name: 'Try again' }).click();
		await chooseFile(page, 'notes.txt.age', await passphraseFile(randomBytes(1000), 'right', FAST));
		await page.getByLabel('Passphrase', { exact: true }).fill('right');
		const decrypted = page.waitForEvent('download');
		await page.getByRole('button', { name: 'Decrypt', exact: true }).click();
		expect((await decrypted).suggestedFilename()).toBe('notes.txt');
		expect(downloads).toBe(1);
	});
});
