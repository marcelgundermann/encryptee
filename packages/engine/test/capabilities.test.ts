import { describe, expect, test } from 'vitest';
import { deviceOf } from '../src/capabilities.ts';

const IPHONE =
	'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';

const MAC_SAFARI =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15';

const MAC_FIREFOX =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0';

const ANDROID_FIREFOX = 'Mozilla/5.0 (Android 15; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0';

const CHROME =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

const EDGE = `${CHROME} Edg/140.0.0.0`;

const ANDROID_CHROME =
	'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

const chromium = (mobile: boolean) => ({
	brands: [{ brand: 'Chromium' }, { brand: 'Google Chrome' }],
	mobile
});

describe('deviceOf', () => {
	test.each([
		[
			'an iPhone is Safari, on iOS and mobile',
			IPHONE,
			5,
			undefined,
			{ browser: 'safari', ios: true, mobile: true }
		],
		[
			'an iPad, which says it’s a Mac but has touch points, is Safari, on iOS and mobile',
			MAC_SAFARI,
			5,
			undefined,
			{ browser: 'safari', ios: true, mobile: true }
		],
		[
			'a Mac’s user agent with two touch points is an iPad’s',
			MAC_SAFARI,
			2,
			undefined,
			{ browser: 'safari', ios: true, mobile: true }
		],
		[
			'a Mac’s user agent with one touch point is a Mac’s',
			MAC_SAFARI,
			1,
			undefined,
			{ browser: 'safari', ios: false, mobile: false }
		],
		[
			'Safari on a Mac is Safari, on a desktop',
			MAC_SAFARI,
			0,
			undefined,
			{ browser: 'safari', ios: false, mobile: false }
		],
		[
			'Firefox on a Mac is Firefox, on a desktop',
			MAC_FIREFOX,
			0,
			undefined,
			{ browser: 'firefox', ios: false, mobile: false }
		],
		[
			'Firefox on an Android phone is Firefox, and mobile by its user agent',
			ANDROID_FIREFOX,
			5,
			undefined,
			{ browser: 'firefox', ios: false, mobile: true }
		],
		[
			'Chrome on a desktop is a Chromium, on a desktop by its hints',
			CHROME,
			0,
			chromium(false),
			{ browser: 'chromium', ios: false, mobile: false }
		],
		[
			'Chrome on a phone is a Chromium, and mobile by its hints',
			ANDROID_CHROME,
			5,
			chromium(true),
			{ browser: 'chromium', ios: false, mobile: true }
		],
		[
			'Edge is a Chromium too',
			EDGE,
			0,
			chromium(false),
			{ browser: 'chromium', ios: false, mobile: false }
		],
		[
			'a browser with Chrome’s user agent but no hints is another browser',
			CHROME,
			0,
			undefined,
			{ browser: 'other', ios: false, mobile: false }
		]
	])('%s', (_, userAgent, maxTouchPoints, userAgentData, device) => {
		expect(deviceOf(userAgent, maxTouchPoints, userAgentData)).toEqual(device);
	});
});
