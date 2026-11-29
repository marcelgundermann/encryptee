import { expect, test, type Page } from '@playwright/test';
import { watchCsp } from './tool.ts';

/** The content pages' addresses. */
const PAGES = ['/how-it-works', '/security', '/faq'];

/** Ways to leave a content page's document and come back to it, the same one in history. */
const RETURNS: [way: string, leaveAndReturn: (page: Page) => Promise<void>][] = [
	[
		'a reload',
		async (page) => {
			await page.reload();
		}
	],
	[
		'Back from another site',
		async (page) => {
			await page.goto('data:text/html,Another site');
			await page.goBack();
		}
	]
];

test.describe('Content pages', () => {
	test('content pages and the not-found page render without CSP violations', async ({ page }) => {
		const violations = watchCsp(page);

		// A path that doesn't exist gets the app, through `not_found_handling`, which routes it.
		for (const path of [...PAGES, '/no-such-page']) {
			await page.goto(path);
			await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		}

		expect(violations).toEqual([]);
	});

	test('a header link opens a content page without reloading the document', async ({ page }) => {
		await page.goto('/');
		// Gone if the document reloads; React renders only inside #root.
		await page.evaluate(() => (document.documentElement.dataset.loaded = 'once'));
		await page.getByRole('link', { name: 'FAQ' }).click();
		await expect(page.getByRole('heading', { name: 'Frequently asked questions' })).toBeVisible();
		await expect(page.locator('html')).toHaveAttribute('data-loaded', 'once');
	});

	for (const [way, leaveAndReturn] of RETURNS) {
		test(`${way} keeps where a content page was scrolled`, async ({ page }) => {
			await page.setViewportSize({ width: 800, height: 400 });
			await page.goto('/security');
			await expect(page.getByRole('main')).toBeVisible();
			// The router notes the scroll as its event goes by, before this listener has it.
			await page.evaluate(
				() =>
					new Promise((resolve) => {
						addEventListener('scroll', resolve, { once: true });
						scrollTo(0, 700);
					})
			);
			await leaveAndReturn(page);
			await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(700);
		});
	}

	for (const [path, title] of [
		['/', 'Encryptee · Encrypt files in your browser'],
		['/faq', 'Encryptee FAQ'],
		['/faq/more', 'Page not found · Encryptee']
	] as const) {
		test(`the document’s title names the page at ${path}`, async ({ page }) => {
			await page.goto(path);
			await expect(page.getByRole('main')).toBeVisible();
			await expect(page).toHaveTitle(title);
		});
	}
});
