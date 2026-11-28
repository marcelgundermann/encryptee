import { describe, expect, test } from 'vitest';
import type { Capabilities } from '../src/capabilities.ts';
import { preflightIn } from '../src/preflight.ts';

const GiB = 1024 ** 3;

const desktop: Capabilities = {
	browser: 'chromium',
	ios: false,
	mobile: false,
	cores: 8,
	savePicker: true,
	directoryPicker: true,
	serviceWorkerDownload: true
};

const noPickers = { savePicker: false, directoryPicker: false };

const iphone: Capabilities = {
	...desktop,
	...noPickers,
	browser: 'safari',
	ios: true,
	mobile: true
};

const firefox: Capabilities = { ...desktop, ...noPickers, browser: 'firefox' };

describe('preflightIn', () => {
	test('no files need no warning', () => {
		expect(preflightIn(firefox, [])).toEqual([]);
	});

	test('a large file saved through a picker needs no warning', () => {
		expect(preflightIn(desktop, [10 * GiB])).toEqual([]);
	});

	test('a large file streamed to Chromium’s downloads needs no warning either', () => {
		expect(preflightIn({ ...desktop, ...noPickers }, [10 * GiB])).toEqual([]);
	});

	test('a file at the size Firefox’s downloads are trusted with needs no warning', () => {
		expect(preflightIn(firefox, [4 * GiB])).toEqual([]);
	});

	test('a file one byte over it says to use another browser', () => {
		expect(preflightIn(firefox, [4 * GiB + 1])).toEqual([
			{ code: 'over-browser-limit', limit: 4 * GiB }
		]);
	});

	test('the limit is for each file, not the job', () => {
		expect(preflightIn(firefox, [3 * GiB, 3 * GiB])).toEqual([]);
	});

	test('another browser’s downloads are trusted with less', () => {
		expect(preflightIn({ ...firefox, browser: 'other' }, [2 * GiB + 1])).toEqual([
			{ code: 'over-browser-limit', limit: 2 * GiB }
		]);
	});

	test('a job on an iPhone one byte short of a gigabyte needs no warning', () => {
		expect(preflightIn(iphone, [GiB - 1])).toEqual([]);
	});

	test('a job on an iPhone of a gigabyte, over all its files, says to keep it in front', () => {
		expect(preflightIn(iphone, [GiB / 2, GiB / 2])).toEqual([{ code: 'ios-large-job' }]);
	});

	test('a file too large for an iPhone gets both warnings', () => {
		expect(preflightIn(iphone, [5 * GiB])).toEqual([
			{ code: 'ios-large-job' },
			{ code: 'over-browser-limit', limit: 4 * GiB }
		]);
	});
});
