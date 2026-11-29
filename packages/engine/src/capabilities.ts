declare global {
	interface Navigator {
		/** User-Agent Client Hints, which the DOM typings lack. Chromium only. */
		readonly userAgentData?: { brands: { brand: string }[]; mobile: boolean };
	}
}

type BrowserFamily = 'chromium' | 'firefox' | 'safari' | 'other';

export interface Capabilities {
	browser: BrowserFamily;
	/** iPhone/iPad: every browser there is WebKit with a ~1.5 GB memory limit. */
	ios: boolean;
	mobile: boolean;
	cores: number;
	savePicker: boolean;
	directoryPicker: boolean;
	/** A service worker controls this page, so the streaming download route is reachable. */
	serviceWorkerDownload: boolean;
}

export function detectCapabilities(): Capabilities {
	return {
		...deviceOf(navigator.userAgent, navigator.maxTouchPoints, navigator.userAgentData),
		cores: navigator.hardwareConcurrency,
		savePicker: 'showSaveFilePicker' in window,
		directoryPicker: 'showDirectoryPicker' in window,
		serviceWorkerDownload: !!navigator.serviceWorker?.controller
	};
}

/**
 * The browser family and the kind of device, from what the browser says of
 * itself: its user agent, its touch points and, in Chromium, its client hints.
 */
export function deviceOf(
	userAgent: string,
	maxTouchPoints: number,
	userAgentData: Navigator['userAgentData']
): Pick<Capabilities, 'browser' | 'ios' | 'mobile'> {
	const ios =
		/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);

	let browser: BrowserFamily = 'other';

	if (ios || (/Safari\//.test(userAgent) && !/Chrome|Chromium|Edg\//.test(userAgent)))
		browser = 'safari';
	else if (/Firefox\//.test(userAgent)) browser = 'firefox';
	else if (userAgentData?.brands.some((b) => b.brand === 'Chromium')) browser = 'chromium';

	return {
		browser,
		ios,
		mobile: userAgentData?.mobile ?? (ios || /Android|Mobi/.test(userAgent))
	};
}
