import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test, type Download } from '@playwright/test';
import {
	answerSavePicker,
	chooseFile,
	holdSavePicker,
	openTool,
	openToolWithoutWaiting
} from './tool.ts';

/** A valid X25519 public key. */
const X25519_KEY = 'age1ql3z7hjy54pw3hyww5ayyfg7zqgvc7w3j2elw8zmrj2kg5sfn9aqmcac8p';

test.describe('Saving', () => {
	test('a streamed download keeps a name with accents, quotes and parentheses', async ({
		page,
		browserName
	}) => {
		test.skip(
			browserName === 'webkit' && process.platform === 'linux',
			'WebKit on Linux suggests the name with _ for the space'
		);
		await openTool(page);
		await chooseFile(page, "Müller's (1).txt", randomBytes(1000));
		const encrypted = page.waitForEvent('download');
		await page.getByRole('button', { name: 'Encrypt 1 file' }).click();
		// WebKit on a Mac reports the ü decomposed, as the file system stores it.
		expect((await encrypted).suggestedFilename().normalize('NFC')).toBe("Müller's (1).txt.age");
	});

	test.describe('without a service worker', () => {
		test.use({ serviceWorkers: 'block' });

		test('saving asks to reload the page', async ({ page, browserName }) => {
			test.skip(browserName !== 'chromium', 'serviceWorkers: block is Chromium-only');
			await openToolWithoutWaiting(page);
			await chooseFile(page, 'a.txt', randomBytes(1000));
			await page.getByRole('button', { name: 'Encrypt 1 file' }).click();
			await expect(page.getByRole('alert')).toContainText('Reload the page');
		});
	});

	test('an Encrypt left behind by a method switch shows no error and starts no job', async ({
		page
	}) => {
		await openTool(page);
		await chooseFile(page, 'a.txt', randomBytes(1000));
		const picker = await holdSavePicker(page);
		const submit = page.getByRole('button', { name: 'Encrypt 1 file' });
		const passphrase = page.getByRole('radio', { name: 'Passphrase' });
		const publicKeys = page.getByRole('radio', { name: 'Public keys' });
		const paste = page.getByLabel('Paste a public key (age1…)');

		await submit.click();
		await expect.poll(() => picker.evaluate((held) => held.shown)).toBe(1);
		await publicKeys.check({ force: true });
		await answerSavePicker(picker, 'broken');
		// An edit of the paste field keeps an error from starting a job, so one would still show.
		await paste.fill('a');
		await expect(paste).toHaveValue('a');
		await expect(page.getByRole('alert').filter({ hasText: 'Saving failed.' })).toBeHidden();

		await passphrase.check({ force: true });
		await submit.click();
		await expect.poll(() => picker.evaluate((held) => held.shown)).toBe(2);
		await publicKeys.check({ force: true });
		// A job would replace the card at once, before it writes to the file, and its paste field with it.
		await answerSavePicker(picker, 'picked');
		await paste.fill('b');
		await expect(paste).toHaveValue('b');
		await expect(submit).toBeVisible();
	});

	test('a save picker dismissed after one that failed leaves no error', async ({ page }) => {
		await openTool(page);
		await chooseFile(page, 'a.txt', randomBytes(1000));

		// The first picker breaks, and the user closes the second.
		const picker = await page.evaluateHandle(() => {
			const state = { shown: 0 };

			Reflect.set(window, 'showSaveFilePicker', async () => {
				state.shown++;

				throw state.shown === 1 ? new Error('broken') : new DOMException('', 'AbortError');
			});

			return state;
		});

		const submit = page.getByRole('button', { name: 'Encrypt 1 file' });
		const error = page.getByRole('alert').filter({ hasText: 'Saving failed.' });
		await submit.click();
		await expect(error).toBeVisible();
		await submit.click();
		await expect.poll(async () => (await picker.jsonValue()).shown).toBe(2);
		await expect(submit).toBeEnabled();
		await expect(error).toBeHidden();
	});

	test('a double-click on Encrypt, with a public key pasted but not added, starts one job for that key', async ({
		page
	}) => {
		await openTool(page);
		await chooseFile(page, 'notes.txt', randomBytes(1000));
		await page.getByRole('radio', { name: 'Public keys' }).check({ force: true });
		// Checking the pasted key starts the key tools' worker, which gives the second click time to land.
		await page.getByLabel('Paste a public key (age1…)').fill(X25519_KEY);
		const downloads: Download[] = [];
		page.on('download', (download) => downloads.push(download));
		await page.getByRole('button', { name: 'Encrypt 1 file' }).dblclick();
		await expect(page.getByRole('heading', { name: '1 file encrypted.' })).toBeVisible();

		// A second job would download its copy before the next file's.
		await page.getByRole('button', { name: 'Do another' }).click();
		await chooseFile(page, 'other.txt', randomBytes(1000));
		const next = page.waitForEvent('download');
		await page.getByRole('button', { name: 'Encrypt 1 file' }).click();
		await next;
		expect(downloads.map((download) => download.suggestedFilename())).toEqual([
			'notes.txt.age',
			'other.txt.age'
		]);
		const sealed = await readFile(await downloads[0]!.path());
		expect(sealed.toString('latin1')).toContain('\n-> X25519 ');
	});
});
