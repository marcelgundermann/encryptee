import { expect, test } from '@playwright/test';

/** What `_headers` sends with every response. Weakening one is a change to this list too. */
const SECURITY_HEADERS = {
	'content-security-policy':
		"default-src 'none'; script-src 'self'; worker-src 'self'; connect-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; manifest-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; require-trusted-types-for 'script'; trusted-types default",
	'strict-transport-security': 'max-age=31536000; includeSubDomains',
	'referrer-policy': 'no-referrer',
	'x-content-type-options': 'nosniff',
	'x-frame-options': 'DENY',
	'permissions-policy':
		'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), browsing-topics=()'
};

// These requests go from Node to `wrangler dev`, the same in every browser's project.
test.skip(({ browserName }) => browserName !== 'chromium', 'no browser takes part');

test.describe('Response headers', () => {
	test('the tool, a content page and the not-found page get the security headers', async ({
		request
	}) => {
		for (const path of ['/', '/faq', '/no-such-page']) {
			const response = await request.get(path);
			expect(response.status(), path).toBe(200);
			expect(response.headers(), path).toMatchObject(SECURITY_HEADERS);
		}
	});

	test('the tool, a content page and the not-found page forbid changing them on the way', async ({
		request
	}) => {
		for (const path of ['/', '/faq', '/no-such-page']) {
			const { 'cache-control': cacheControl } = (await request.get(path)).headers();
			expect(cacheControl, path).toBe('public, max-age=0, must-revalidate, no-transform');
		}
	});

	test('an asset is cached for good, and the service worker’s script is always checked', async ({
		request
	}) => {
		const [asset] = (await (await request.get('/')).text()).match(/\/assets\/[^"]+\.js/) ?? [];
		expect(asset).toBeDefined();

		for (const [path, expected] of [
			[asset!, 'public, max-age=31536000, immutable'],
			['/sw.js', 'no-cache']
		] as const) {
			const response = await request.get(path);
			expect(response.status(), path).toBe(200);
			expect(response.headers()['cache-control'], path).toBe(expected);
		}
	});
});
