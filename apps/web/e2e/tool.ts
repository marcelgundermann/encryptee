import { Encrypter } from 'age-encryption';
import type { Page } from '@playwright/test';

/**
 * Native pickers can't be automated, so the tool's tests hide them and
 * exercise the path Firefox and Safari use: the service-worker download.
 */
const hidePickers = () => {
	Reflect.deleteProperty(window, 'showSaveFilePicker');
	Reflect.deleteProperty(window, 'showDirectoryPicker');
};

/** Records CSP and Trusted Types violations for the whole test. */
export function watchCsp(page: Page): string[] {
	const violations: string[] = [];

	page.on('console', (message) => {
		if (/Content.Security.Policy|Trusted Type|TrustedScriptURL/i.test(message.text())) {
			violations.push(message.text());
		}
	});

	return violations;
}

export async function waitForServiceWorker(page: Page): Promise<void> {
	await page.waitForFunction(async () => {
		await navigator.serviceWorker.ready;

		return navigator.serviceWorker.controller !== null;
	});
}

/** Opens the tool without its native pickers, once a service worker controls it. */
export async function openTool(page: Page): Promise<void> {
	await page.addInitScript(hidePickers);
	await page.goto('/');
	await waitForServiceWorker(page);
}

/** Opens the tool without its native pickers, and without waiting for a service worker. */
export async function openToolWithoutWaiting(page: Page): Promise<void> {
	await page.addInitScript(hidePickers);
	await page.goto('/');
}

/** Chooses one file in the tool's file chooser. */
export async function chooseFile(page: Page, name: string, buffer: Buffer): Promise<void> {
	await page
		.getByLabel('Choose files')
		.setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
}

/** Drops a file on the window, as dragging it in from the desktop does, onto whatever step is shown. */
export async function dropOnWindow(page: Page, name: string, buffer: Buffer): Promise<void> {
	const dataTransfer = await page.evaluateHandle(
		({ fileName, bytes }) => {
			const transfer = new DataTransfer();
			transfer.items.add(new File([new Uint8Array(bytes)], fileName));

			return transfer;
		},
		{ fileName: name, bytes: [...buffer] }
	);

	await page.dispatchEvent('body', 'drop', { dataTransfer });
}

/** age's own scrypt work factor, which the tool's generated files use. */
export const FULL_STRENGTH = 18;

/** A work factor that keeps scrypt fast where its cost doesn't matter. */
export const FAST = 10;

/** An age file of `plain` for `passphrase`, made the way the `age` tool would, outside the app. */
export async function passphraseFile(
	plain: Buffer,
	passphrase: string,
	logN: number
): Promise<Buffer> {
	const encrypter = new Encrypter();
	encrypter.setScryptWorkFactor(logN);
	encrypter.setPassphrase(passphrase);

	return Buffer.from(await encrypter.encrypt(plain));
}

/**
 * Puts in a save picker that stays open until the test answers it through the
 * handle, which holds an Encrypt clicked before then in flight, as the paste
 * field's check does for a moment. Put it in after the drop: the capability is
 * read at the click.
 */
export async function holdSavePicker(page: Page) {
	return page.evaluateHandle(() => {
		const held = { shown: 0, answer: Promise.withResolvers<unknown>() };

		Reflect.set(window, 'showSaveFilePicker', () => {
			held.shown++;
			held.answer = Promise.withResolvers<unknown>();

			return held.answer.promise;
		});

		return held;
	});
}

/** Answers the held save picker, then waits until what the page does with the answer has rendered. */
export async function answerSavePicker(
	picker: Awaited<ReturnType<typeof holdSavePicker>>,
	outcome: 'broken' | 'picked'
): Promise<void> {
	await picker.evaluate(async (held, answer) => {
		if (answer === 'broken') held.answer.reject(new Error('broken'));
		else held.answer.resolve({});

		await held.answer.promise.catch(() => {});

		for (let frame = 0; frame < 2; frame++) {
			await new Promise((resolve) => requestAnimationFrame(resolve));
		}
	}, outcome);
}
