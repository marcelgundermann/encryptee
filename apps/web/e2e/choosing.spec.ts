import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { chooseFile, dropOnWindow, openTool } from './tool.ts';

test.describe('Choosing files', () => {
	test('files dropped on a finished job never bring back the card before it', async ({ page }) => {
		await openTool(page);
		await chooseFile(page, 'a.txt', randomBytes(1000));
		const encrypted = page.waitForEvent('download');
		await page.getByRole('button', { name: 'Encrypt 1 file' }).click();
		const sealed = await readFile(await (await encrypted).path());
		await expect(page.getByRole('heading', { name: '1 file encrypted.' })).toBeVisible();

		// Every heading the page shows from here on, however briefly.
		const headings = await page.evaluateHandle(() => {
			const seen: string[] = [];

			new MutationObserver(() => {
				for (const heading of document.querySelectorAll('h1')) seen.push(heading.textContent);
			}).observe(document.body, { childList: true, subtree: true });

			return seen;
		});

		await dropOnWindow(page, 'a.txt.age', sealed);
		await expect(page.getByRole('heading', { name: 'Encrypted with a passphrase.' })).toBeVisible();
		expect(await headings.jsonValue()).not.toContain('Encrypting 1 file');
	});

	test('a dropped folder is refused, and says why', async ({ page, browserName }) => {
		test.skip(browserName !== 'chromium', 'only Chromium’s DevTools can drop a folder from disk');
		await openTool(page);
		const folder = await mkdtemp(join(tmpdir(), 'encryptee-folder-'));
		await writeFile(join(folder, 'a.txt'), 'inside the folder');

		try {
			const devtools = await page.context().newCDPSession(page);
			const data = { items: [], files: [folder], dragOperationsMask: 1 };

			for (const type of ['dragEnter', 'dragOver', 'drop'] as const)
				await devtools.send('Input.dispatchDragEvent', { type, x: 300, y: 300, data });

			await expect(page.getByRole('alert')).toHaveText(
				'Encryptee works on files, not folders. Drop the files inside it instead.'
			);
		} finally {
			await rm(folder, { recursive: true });
		}
	});
});
