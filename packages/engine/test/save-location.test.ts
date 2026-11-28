import { describe, expect, test } from 'vitest';
import type { Capabilities } from '../src/capabilities.ts';
import { EngineError } from '../src/errors.ts';
import { startJob } from '../src/index.ts';
import {
	chooseSaveLocationIn,
	saveRoute,
	type SaveEnvironment
} from '../src/sinks/save-location.ts';
import { decrypt, encrypt, equalBytes, file, passphrase, randomBytes } from './helpers.ts';

/** WebKit refuses OPFS in Playwright's ephemeral contexts, which is how Vitest runs it. */
const opfs = await navigator.storage.getDirectory().then(
	() => true,
	() => false
);

/** A fresh OPFS directory, standing in for a folder the user picked. */
async function pickedDirectory(): Promise<FileSystemDirectoryHandle> {
	const root = await navigator.storage.getDirectory();

	return root.getDirectoryHandle(`picked-${crypto.randomUUID()}`, { create: true });
}

/** A 100-byte file of the job, before it starts. */
const waiting = (name: string) => ({
	name,
	size: 100,
	outputName: `${name}.age`,
	bytesDone: 0,
	outputSize: null
});

/** That file encrypted with the tests' passphrase: its header, nonce and sealed bytes. */
const encrypted = (name: string) => ({ ...waiting(name), outputSize: 282 });

/** `out.txt.age`, encrypted and then changed, as its decrypt job ends. */
const corruptedOutTxt = {
	name: 'out.txt.age',
	size: 282,
	outputName: 'out.txt',
	status: 'failed',
	error: { code: 'corrupted', message: 'chunk authentication failed' },
	bytesDone: 0,
	outputSize: 100
};

async function names(directory: FileSystemDirectoryHandle): Promise<string[]> {
	const found: string[] = [];

	for await (const name of directory.keys()) found.push(name);

	return found.toSorted();
}

async function writeFile(
	directory: FileSystemDirectoryHandle,
	name: string,
	contents: string
): Promise<FileSystemFileHandle> {
	const handle = await directory.getFileHandle(name, { create: true });
	const writable = await handle.createWritable();
	await writable.write(contents);
	await writable.close();

	return handle;
}

async function readFile(handle: FileSystemFileHandle): Promise<Uint8Array<ArrayBuffer>> {
	return new Uint8Array(await (await handle.getFile()).arrayBuffer());
}

/** Encrypts `bytes` and flips a bit in the last chunk's tag. */
async function corrupted(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
	const sealed = await encrypt(bytes, passphrase.encrypt);
	sealed[sealed.length - 1]! ^= 1;

	return sealed;
}

const GiB = 1024 ** 3;

const desktop: Capabilities = {
	browser: 'chromium',
	ios: false,
	mobile: false,
	cores: 4,
	savePicker: true,
	directoryPicker: true,
	serviceWorkerDownload: true
};

const noPickers = { ...desktop, savePicker: false, directoryPicker: false };

describe('saveRoute', () => {
	test.each([
		['one file, with a save picker', desktop, 1, { kind: 'file', plan: 'ask', sizeLimit: null }],
		[
			'several files, with a folder picker',
			desktop,
			2,
			{ kind: 'directory', plan: 'ask', sizeLimit: null }
		],
		[
			'one file, with only a folder picker',
			{ ...desktop, savePicker: false },
			1,
			{ kind: 'sw-download', plan: 'downloads', sizeLimit: null }
		],
		[
			'several files, with only a save picker',
			{ ...desktop, directoryPicker: false },
			2,
			{ kind: 'sw-download', plan: 'downloads', sizeLimit: null }
		],
		['no files', desktop, 0, { kind: 'sw-download', plan: 'downloads', sizeLimit: null }],
		[
			'Chromium without pickers',
			noPickers,
			1,
			{ kind: 'sw-download', plan: 'downloads', sizeLimit: null }
		],
		[
			'Firefox',
			{ ...noPickers, browser: 'firefox' },
			1,
			{ kind: 'sw-download', plan: 'downloads', sizeLimit: 4 * GiB }
		],
		[
			'Safari',
			{ ...noPickers, browser: 'safari' },
			1,
			{ kind: 'sw-download', plan: 'downloads', sizeLimit: 4 * GiB }
		],
		[
			'another browser',
			{ ...noPickers, browser: 'other' },
			1,
			{ kind: 'sw-download', plan: 'downloads', sizeLimit: 2 * GiB }
		]
	] as const)('%s saves this way', (_, capabilities, fileCount, route) => {
		expect(saveRoute(capabilities, fileCount)).toEqual(route);
	});
});

describe('startJob into a save location', () => {
	test(
		'a save that fails once the output is open fails the file and stops the job',
		{
			timeout: 10_000
		},
		async () => {
			// Nothing controls the test page, so the download can't be handed to a service worker.
			expect(navigator.serviceWorker?.controller ?? null).toBeNull();

			const result = await startJob({
				mode: 'encrypt',
				credentials: passphrase.encrypt,
				files: [file(randomBytes(100), 'a.txt'), file(randomBytes(100), 'b.txt')],
				save: { kind: 'sw-download' }
			}).done;

			expect(result.status).toBe('failed');
			expect(result.files).toEqual([
				{
					...encrypted('a.txt'),
					status: 'failed',
					error: { code: 'save-failed', message: 'no service worker controls this page' }
				},
				{ ...waiting('b.txt'), status: 'cancelled' }
			]);
		}
	);
});

describe.skipIf(!opfs)('picked files and folders', () => {
	test('a folder gets one file per input, renamed on a collision', async () => {
		const directory = await pickedDirectory();
		await writeFile(directory, 'a.txt.age', 'keep me');
		const plain = randomBytes(100);

		const result = await startJob({
			mode: 'encrypt',
			credentials: passphrase.encrypt,
			files: [file(plain, 'a.txt'), file(randomBytes(100), 'b.txt')],
			save: { kind: 'directory', handle: directory }
		}).done;

		expect(result.files).toEqual([
			{ ...encrypted('a.txt'), status: 'done', output: { kind: 'saved' }, bytesDone: 100 },
			{ ...encrypted('b.txt'), status: 'done', output: { kind: 'saved' }, bytesDone: 100 }
		]);
		expect(await names(directory)).toEqual(['a (1).txt.age', 'a.txt.age', 'b.txt.age']);

		const kept = await readFile(await directory.getFileHandle('a.txt.age'));
		expect(new TextDecoder().decode(kept)).toBe('keep me');

		const sealed = await readFile(await directory.getFileHandle('a (1).txt.age'));
		expect(equalBytes((await decrypt(sealed, passphrase.decrypt)).output!, plain)).toBe(true);
	});

	test('a folder that has the output’s name is renamed around, like a file', async () => {
		const directory = await pickedDirectory();
		await directory.getDirectoryHandle('a.txt.age', { create: true });

		const result = await startJob({
			mode: 'encrypt',
			credentials: passphrase.encrypt,
			files: [file(randomBytes(100), 'a.txt')],
			save: { kind: 'directory', handle: directory }
		}).done;

		expect(result.status).toBe('done');
		expect(await names(directory)).toEqual(['a (1).txt.age', 'a.txt.age']);
	});

	test('a corrupted file removes only the output it created in the folder', async () => {
		const directory = await pickedDirectory();
		await writeFile(directory, 'other.txt', 'not ours');

		const result = await startJob({
			mode: 'decrypt',
			credentials: passphrase.decrypt,
			files: [
				file(await encrypt(randomBytes(100), passphrase.encrypt), 'a.txt.age'),
				file(await corrupted(randomBytes(100)), 'b.txt.age')
			],
			save: { kind: 'directory', handle: directory }
		}).done;

		expect(result.files.map((f) => (f.status === 'failed' ? f.error : f.status))).toEqual([
			'done',
			{ code: 'corrupted', message: 'chunk authentication failed' }
		]);
		expect(await names(directory)).toEqual(['a.txt', 'other.txt']);
	});

	test('a file changed since it was chosen fails as read-failed, and the files after it still run', async () => {
		const directory = await pickedDirectory();
		const handle = await writeFile(directory, 'changed.txt', 'as it was chosen');
		const changed = await handle.getFile();
		await writeFile(directory, 'changed.txt', 'as it is now, with more in it');

		const result = await startJob({
			mode: 'encrypt',
			credentials: passphrase.encrypt,
			files: [changed, file(randomBytes(100), 'b.txt')],
			save: { kind: 'memory' }
		}).done;

		expect(result.files.map((f) => (f.status === 'failed' ? f.error : f.status))).toEqual([
			{ code: 'read-failed', message: 'the file can’t be read' },
			'done'
		]);
	});

	test('a folder deleted since it was picked fails the save', async () => {
		const directory = await pickedDirectory();
		await (await navigator.storage.getDirectory()).removeEntry(directory.name);

		const result = await startJob({
			mode: 'encrypt',
			credentials: passphrase.encrypt,
			files: [file(randomBytes(100), 'a.txt')],
			save: { kind: 'directory', handle: directory }
		}).done;

		expect(result.files).toEqual([
			{
				...waiting('a.txt'),
				status: 'failed',
				error: { code: 'save-failed', message: expect.stringMatching(/\S/) }
			}
		]);
	});

	// Firefox can't remove a file by its handle, and has no save picker that would make one.
	test.skipIf(!('remove' in FileSystemHandle.prototype))(
		'a corrupted file removes the empty file the save picker made for it',
		async () => {
			const directory = await pickedDirectory();
			const handle = await directory.getFileHandle('out.txt', { create: true });

			const result = await startJob({
				mode: 'decrypt',
				credentials: passphrase.decrypt,
				files: [file(await corrupted(randomBytes(100)), 'out.txt.age')],
				save: { kind: 'file', handle }
			}).done;

			expect(result.files).toEqual([corruptedOutTxt]);
			expect(await names(directory)).toEqual([]);
		}
	);

	test('a corrupted file leaves a picked file as it was', async () => {
		const directory = await pickedDirectory();
		const handle = await writeFile(directory, 'out.txt', 'previous');

		const result = await startJob({
			mode: 'decrypt',
			credentials: passphrase.decrypt,
			files: [file(await corrupted(randomBytes(100)), 'out.txt.age')],
			save: { kind: 'file', handle }
		}).done;

		expect(result.files).toEqual([corruptedOutTxt]);
		expect(new TextDecoder().decode(await readFile(handle))).toBe('previous');
	});
});

/** A browser with the given capabilities whose pickers must not be called unless a test says so. */
function fakeBrowser(
	capabilities: Partial<Capabilities>,
	overrides: Partial<Omit<SaveEnvironment, 'capabilities'>> = {}
): SaveEnvironment {
	return {
		capabilities: {
			browser: 'chromium',
			ios: false,
			mobile: false,
			cores: 4,
			savePicker: false,
			directoryPicker: false,
			serviceWorkerDownload: false,
			...capabilities
		},
		showSaveFilePicker: () => Promise.reject(new Error('unexpected save picker')),
		showDirectoryPicker: () => Promise.reject(new Error('unexpected folder picker')),
		...overrides
	};
}

const pickers = { savePicker: true, directoryPicker: true, serviceWorkerDownload: true };

const one = [{ name: 'a.txt' }];
const two = [{ name: 'a.txt' }, { name: 'b.txt' }];

describe('chooseSaveLocationIn', () => {
	test.skipIf(!opfs)('one file asks for a file', async () => {
		const handle = await (await pickedDirectory()).getFileHandle('picked', { create: true });
		const browser = fakeBrowser(pickers, { showSaveFilePicker: async () => handle });

		expect(await chooseSaveLocationIn(browser, 'encrypt', one)).toEqual({
			location: { kind: 'file', handle }
		});
	});

	test.each([
		['encrypt', 'a.txt', 'a.txt.age'],
		['decrypt', 'a.txt.age', 'a.txt']
	] as const)('the file asked for to %s %s is suggested as %s', async (mode, name, suggestion) => {
		const suggested: string[] = [];

		const browser = fakeBrowser(pickers, {
			showSaveFilePicker: async (suggestedName) => {
				suggested.push(suggestedName);

				throw new DOMException('closed', 'AbortError');
			}
		});

		await chooseSaveLocationIn(browser, mode, [{ name }]);

		expect(suggested).toEqual([suggestion]);
	});

	test.skipIf(!opfs)('several files ask for a folder', async () => {
		const handle = await pickedDirectory();
		const browser = fakeBrowser(pickers, { showDirectoryPicker: async () => handle });

		expect(await chooseSaveLocationIn(browser, 'encrypt', two)).toEqual({
			location: { kind: 'directory', handle }
		});
	});

	test('without pickers, the downloads are streamed', async () => {
		const browser = fakeBrowser({ serviceWorkerDownload: true });

		expect(await chooseSaveLocationIn(browser, 'encrypt', two)).toEqual({
			location: { kind: 'sw-download' }
		});
	});

	test('without pickers or a service worker in control, saving is unsupported', async () => {
		await expect(chooseSaveLocationIn(fakeBrowser({}), 'encrypt', one)).rejects.toEqual(
			new EngineError('unsupported', 'no service worker controls this page')
		);
	});

	test.each([
		[new DOMException('closed', 'AbortError'), 'dismissed'],
		[new DOMException('no activation', 'NotAllowedError'), 'needs-gesture'],
		[new DOMException('no activation', 'SecurityError'), 'needs-gesture']
	])('a picker failing with %s gives %s', async (error, reason) => {
		const browser = fakeBrowser(pickers, {
			showSaveFilePicker: async () => {
				throw error;
			}
		});

		expect(await chooseSaveLocationIn(browser, 'encrypt', one)).toEqual({ location: null, reason });
	});

	test('a picker that breaks for any other reason fails the save', async () => {
		const browser = fakeBrowser(pickers, {
			showSaveFilePicker: async () => {
				throw new TypeError('broken');
			}
		});

		await expect(chooseSaveLocationIn(browser, 'encrypt', one)).rejects.toEqual(
			new EngineError('save-failed', 'the save picker failed')
		);
	});

	test('the picker opens before anything is awaited, inside the click', async () => {
		let opened = false;

		const browser = fakeBrowser(pickers, {
			showSaveFilePicker: () => {
				opened = true;

				return Promise.reject(new DOMException('closed', 'AbortError'));
			}
		});

		const choice = chooseSaveLocationIn(browser, 'encrypt', one);
		expect(opened).toBe(true);
		await choice;
	});
});
