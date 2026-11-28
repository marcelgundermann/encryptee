import { describe, expect, test } from 'vitest';
import type { Capabilities } from '../src/capabilities.ts';
import { jobTuning } from '../src/tuning.ts';

const MiB = 1024 ** 2;

const desktop: Capabilities = {
	browser: 'chromium',
	ios: false,
	mobile: false,
	cores: 10,
	savePicker: true,
	directoryPicker: true,
	serviceWorkerDownload: true
};

const phone: Capabilities = { ...desktop, mobile: true, cores: 8 };
const publicKeys = { kind: 'public-keys' as const, publicKeys: ['age1…'] };
const passphrase = { kind: 'passphrase' as const, passphrase: 'pass' };
const files = (...sizes: number[]) => sizes.map((size) => ({ size }));

describe('jobTuning', () => {
	test.each([
		['an empty file', desktop, files(0), 1],
		['a file of one batch', desktop, files(4 * MiB), 1],
		['a file one byte over a batch', desktop, files(4 * MiB + 1), 2],
		['a file just over two batches', desktop, files(8 * MiB + 1), 3],
		['many files of one batch, since they run one at a time', desktop, files(MiB, MiB, MiB), 1],
		['a large file, up to the most there are', desktop, files(1, 1024 * MiB), 8],
		[
			'a large file on nine cores, one left for the page',
			{ ...desktop, cores: 9 },
			files(1024 * MiB),
			8
		],
		['a large file on few cores', { ...desktop, cores: 4 }, files(1024 * MiB), 3],
		['a large file on one core', { ...desktop, cores: 1 }, files(1024 * MiB), 1]
	])(
		'%s gets one crypto worker per batch while cores last: %i',
		(_, capabilities, inputs, workers) => {
			expect(jobTuning(capabilities, { files: inputs, credentials: publicKeys })).toEqual({
				workers,
				batchChunks: 64,
				window: 2 * workers,
				headerWorkers: 1
			});
		}
	);

	test('a phone cuts files into smaller batches, so a 2 MiB file has two', () => {
		expect(jobTuning(phone, { files: files(2 * MiB), credentials: publicKeys })).toEqual({
			workers: 2,
			batchChunks: 16,
			window: 4,
			headerWorkers: 1
		});
	});

	test.each([
		['several files with a passphrase', desktop, files(1, 1), passphrase, 2],
		[
			'several files with a passphrase on eight cores',
			{ ...desktop, cores: 8 },
			files(1, 1),
			passphrase,
			2
		],
		[
			'several files with a passphrase on seven cores',
			{ ...desktop, cores: 7 },
			files(1, 1),
			passphrase,
			1
		],
		['one file with a passphrase', desktop, files(1), passphrase, 1],
		['several files for public keys, which need no scrypt', desktop, files(1, 1), publicKeys, 1]
	])('%s get %i header workers', (_, capabilities, inputs, credentials, headerWorkers) => {
		expect(jobTuning(capabilities, { files: inputs, credentials })).toEqual({
			workers: 1,
			batchChunks: 64,
			window: 2,
			headerWorkers
		});
	});

	test('a phone, where scrypt’s memory is scarce, gets one header worker for several files', () => {
		expect(jobTuning(phone, { files: files(1, 1), credentials: passphrase })).toEqual({
			workers: 1,
			batchChunks: 16,
			window: 2,
			headerWorkers: 1
		});
	});

	test('a job’s own tuning wins over what the browser would get', () => {
		const tuning = { workers: 2, batchChunks: 2, window: 3, backend: 'noble' as const };

		expect(jobTuning(desktop, { files: files(65_536), credentials: publicKeys, tuning })).toEqual({
			workers: 2,
			batchChunks: 2,
			window: 3,
			headerWorkers: 1,
			backend: 'noble'
		});
	});
});
