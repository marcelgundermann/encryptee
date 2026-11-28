import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { chooseFile, openTool, waitForServiceWorker } from './tool.ts';

test.describe('Offline', () => {
	test('the tool encrypts a file and decrypts it offline, once installed', async ({
		page,
		context
	}) => {
		const plain = randomBytes(200_000);
		await openTool(page);
		await context.setOffline(true);
		await page.reload();
		await expect(page.getByText('Choose files', { exact: true })).toBeVisible();
		await waitForServiceWorker(page);

		await chooseFile(page, 'photo.jpg', plain);
		const passphrase = (await page.getByRole('status', { name: 'Passphrase' }).textContent())!;
		const encrypted = page.waitForEvent('download');
		await page.getByRole('button', { name: 'Encrypt 1 file' }).click();
		const sealed = await readFile(await (await encrypted).path());
		await expect(page.getByRole('heading', { name: '1 file encrypted.' })).toBeVisible();

		await page.getByRole('button', { name: 'Do another' }).click();
		await chooseFile(page, 'photo.jpg.age', sealed);
		await page.getByLabel('Passphrase', { exact: true }).fill(passphrase);
		const decrypted = page.waitForEvent('download');
		await page.getByRole('button', { name: 'Decrypt', exact: true }).click();
		expect((await readFile(await (await decrypted).path())).equals(plain)).toBe(true);
		await expect(page.getByRole('heading', { name: '1 file decrypted.' })).toBeVisible();
	});

	test('content pages open offline once installed', async ({ page, context }) => {
		await openTool(page);
		await context.setOffline(true);
		await page.goto('/faq');
		await expect(page.getByRole('heading', { name: 'Frequently asked questions' })).toBeVisible();
	});
});
