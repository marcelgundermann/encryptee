import { Decrypter, Encrypter } from 'age-encryption';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { EngineError } from '../src/errors.ts';
import {
	checkCredentials,
	generateKeyPair,
	startJob,
	type JobFile,
	type JobOptions
} from '../src/index.ts';
import { SEALED_CHUNK_SIZE } from '../src/format/age.ts';
import { nativeChaChaAvailable } from '../src/payload/cipher.ts';
import type { CoordinatorInit, CoordinatorRequest } from '../src/workers/protocol.ts';
import {
	CHUNK,
	NO_IDENTITY_MATCHED,
	SMALL_BATCHES,
	TEST_LOG_N,
	decrypt,
	encrypt,
	equalBytes,
	file,
	outcomes,
	passphrase,
	randomBytes,
	sha256Hex,
	thrown
} from './helpers.ts';

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('round trips through the worker pipeline', () => {
	// An empty file is one empty batch; 3 MiB in small batches has more batches than the window.
	test.each([0, 3 * 1024 * 1024 + 17])(
		'a file of %i bytes encrypted with a passphrase decrypts to itself',
		async (size) => {
			const plain = randomBytes(size);
			const sealed = await encrypt(plain, passphrase.encrypt);

			const { snapshot, output } = await decrypt(sealed, passphrase.decrypt);

			expect(snapshot.status).toBe('done');
			expect(equalBytes(output!, plain)).toBe(true);
		}
	);

	test('default tuning uses the native backend where the browser has one', async () => {
		// Two of the default batches, so two crypto workers.
		const plain = randomBytes(4 * 1024 * 1024 + 5);
		const sealed = await encrypt(plain, passphrase.encrypt, {});

		const { snapshot, output } = await decrypt(sealed, passphrase.decrypt, {});

		expect(equalBytes(output!, plain)).toBe(true);
		expect(snapshot.backend).toBe((await nativeChaChaAvailable()) ? 'webcrypto' : 'noble');
	});

	test('the noble backend can be forced', async () => {
		const plain = randomBytes(CHUNK * 3);
		const sealed = await encrypt(plain, passphrase.encrypt, { ...SMALL_BATCHES, backend: 'noble' });

		const { snapshot, output } = await decrypt(sealed, passphrase.decrypt, {
			...SMALL_BATCHES,
			backend: 'noble'
		});

		expect(snapshot.backend).toBe('noble');
		expect(equalBytes(output!, plain)).toBe(true);
	});
});

describe('compatibility with typage', () => {
	test('typage decrypts what the engine encrypts', async () => {
		const pair = await generateKeyPair('pq');
		const plain = randomBytes(4 * CHUNK + 1);
		const sealed = await encrypt(plain, { kind: 'public-keys', publicKeys: [pair.publicKey] });
		const decrypter = new Decrypter();
		decrypter.addIdentity(pair.privateKey);
		expect(equalBytes(await decrypter.decrypt(sealed), plain)).toBe(true);
	});

	test('the engine decrypts what typage encrypts', async () => {
		const plain = randomBytes(6 * CHUNK);
		const encrypter = new Encrypter();
		encrypter.setScryptWorkFactor(TEST_LOG_N);
		encrypter.setPassphrase('hunter2');
		const sealed = new Uint8Array(await encrypter.encrypt(plain));
		const { output } = await decrypt(sealed, { kind: 'passphrase', passphrase: 'hunter2' });
		expect(equalBytes(output!, plain)).toBe(true);
	});
});

describe('failures', () => {
	test('a wrong passphrase fails at the header, before the output is opened', async () => {
		const sealed = await encrypt(randomBytes(CHUNK), passphrase.encrypt);
		const { snapshot, output } = await decrypt(sealed, { kind: 'passphrase', passphrase: 'wrong' });

		expect(snapshot.status).toBe('failed');
		expect(snapshot.files).toEqual([
			{
				name: 'test.bin.age',
				size: sealed.length,
				outputName: 'test.bin',
				status: 'failed',
				error: { code: 'wrong-credentials', message: NO_IDENTITY_MATCHED },
				bytesDone: 0,
				outputSize: null
			}
		]);
		expect(output).toBeNull();
	});

	test('a file with a flipped payload byte is detected and nothing is delivered', async () => {
		const sealed = await encrypt(randomBytes(4 * CHUNK), passphrase.encrypt);
		sealed[sealed.length - 100]! ^= 1;

		const { snapshot, output } = await decrypt(sealed, passphrase.decrypt);

		expect(snapshot.status).toBe('failed');
		expect(snapshot.files).toEqual([
			{
				name: 'test.bin.age',
				size: sealed.length,
				outputName: 'test.bin',
				status: 'failed',
				error: { code: 'corrupted', message: 'chunk authentication failed' },
				// The first batch, if its progress was sent before the second failed.
				bytesDone: expect.toBeOneOf([0, 2 * SEALED_CHUNK_SIZE]),
				outputSize: 4 * CHUNK
			}
		]);
		expect(output).toBeNull();
	});

	// Nothing controls the test page, so a download that started would fail as `save-failed`.
	test('a file whose last byte was flipped, decrypted to a streamed download, fails as corrupted before the download starts', async () => {
		const sealed = await encrypt(randomBytes(4 * CHUNK), passphrase.encrypt);
		sealed[sealed.length - 1]! ^= 1;

		const result = await startJob({
			mode: 'decrypt',
			credentials: passphrase.decrypt,
			files: [file(sealed, 'test.bin.age')],
			save: { kind: 'sw-download' },
			tuning: SMALL_BATCHES
		}).done;

		expect(result.files).toEqual([
			{
				name: 'test.bin.age',
				size: sealed.length,
				outputName: 'test.bin',
				status: 'failed',
				error: { code: 'corrupted', message: 'chunk authentication failed' },
				// The first batch's check, if its progress was sent before the second failed.
				bytesDone: expect.toBeOneOf([0, 2 * SEALED_CHUNK_SIZE]),
				outputSize: null
			}
		]);
	});

	test('a sound file, decrypted to a streamed download, is checked whole before the download starts', async () => {
		const sealed = await encrypt(randomBytes(4 * CHUNK), passphrase.encrypt);

		const job = startJob({
			mode: 'decrypt',
			credentials: passphrase.decrypt,
			files: [file(sealed, 'test.bin.age')],
			save: { kind: 'sw-download' },
			tuning: SMALL_BATCHES
		});

		const seen: string[] = [];
		let readWhenOpened: number | null = null;

		job.subscribe(() => {
			const snapshot = job.getSnapshot();
			const { status } = snapshot.files[0]!;

			if (seen.at(-1) === status) return;
			seen.push(status);

			if (status === 'running') readWhenOpened = snapshot.workDone;
		});

		const result = await job.done;

		expect(seen).toEqual(['checking', 'running', 'failed']);
		expect(readWhenOpened).toBe(sealed.length);
		// Nothing controls the test page, so the download itself fails to start.
		expect(outcomes(result.files)).toEqual([
			{ code: 'save-failed', message: 'no service worker controls this page' }
		]);
	});
});

describe('jobs', () => {
	test('a picked file to save several files in is a bug', () => {
		expect(
			thrown(() =>
				startJob({
					mode: 'encrypt',
					credentials: passphrase.encrypt,
					files: [file(randomBytes(1)), file(randomBytes(1))],
					// No handle is read before the job refuses it.
					save: { kind: 'file', handle: Object.create(FileSystemFileHandle.prototype) }
				})
			)
		).toEqual(new EngineError('internal', 'a single save file needs exactly one input file'));
	});

	test('one output per input file, named .age', async () => {
		const files = [file(randomBytes(10), 'a.txt'), file(randomBytes(CHUNK + 1), 'b.pdf')];

		const result = await startJob({
			mode: 'encrypt',
			credentials: passphrase.encrypt,
			files,
			save: { kind: 'memory' }
		}).done;

		expect(result.status).toBe('done');
		expect(result.files).toEqual([
			{
				name: 'a.txt',
				size: 10,
				outputName: 'a.txt.age',
				status: 'done',
				output: { kind: 'memory', blob: expect.objectContaining({ size: 192 }) },
				bytesDone: 10,
				outputSize: 192
			},
			{
				name: 'b.pdf',
				size: CHUNK + 1,
				outputName: 'b.pdf.age',
				status: 'done',
				output: { kind: 'memory', blob: expect.objectContaining({ size: 65_735 }) },
				bytesDone: CHUNK + 1,
				outputSize: 65_735
			}
		]);
		expect(result.bytesDone).toBe(CHUNK + 11);
		expect(result.workDone).toBe(CHUNK + 11);
	});

	test('a file that fails to decrypt does not stop the others', async () => {
		const good = await encrypt(randomBytes(100), passphrase.encrypt);

		const result = await startJob({
			mode: 'decrypt',
			credentials: passphrase.decrypt,
			files: [file(randomBytes(100), 'junk.age'), file(good, 'good.txt.age')],
			save: { kind: 'memory' }
		}).done;

		expect(result.status).toBe('failed');
		expect(outcomes(result.files)).toEqual([
			{ code: 'not-encrypted', message: 'not an age file: plain' },
			'done'
		]);
	});

	test('as a file starts, the headers of the files after it are asked for', async () => {
		const requests = recordRequests();

		const result = await startJob({
			mode: 'encrypt',
			credentials: passphrase.encrypt,
			files: Array.from({ length: 4 }, (_, i) => file(randomBytes(10), `${i}.txt`)),
			save: { kind: 'memory' },
			tuning: { ...SMALL_BATCHES, headerWorkers: 2 }
		}).done;

		expect(result.status).toBe('done');
		expect(requests).toEqual([
			'run 0',
			'prepare 1',
			'prepare 2',
			'run 1',
			'prepare 3',
			'run 2',
			'run 3'
		]);
	});

	test('a header prepared ahead that fails fails its own file, and no other', async () => {
		const good = await encrypt(randomBytes(100), passphrase.encrypt);

		const result = await startJob({
			mode: 'decrypt',
			credentials: passphrase.decrypt,
			files: [
				file(good, '0.txt.age'),
				file(randomBytes(100), '1.txt.age'),
				file(good, '2.txt.age')
			],
			save: { kind: 'memory' },
			tuning: { ...SMALL_BATCHES, headerWorkers: 2 }
		}).done;

		expect(outcomes(result.files)).toEqual([
			'done',
			{ code: 'not-encrypted', message: 'not an age file: plain' },
			'done'
		]);
	});

	test('cancel stops the job and discards the output', async () => {
		const job = startJob({
			mode: 'encrypt',
			credentials: passphrase.encrypt,
			files: [{ name: 'big', size: 4 * 1024 ** 3, synthetic: true }],
			save: { kind: 'discard' },
			tuning: { workers: 1, batchChunks: 16, window: 2 }
		});

		await new Promise<void>((resolve) => {
			const stop = job.subscribe(() => {
				const { bytesDone, status } = job.getSnapshot();

				if (bytesDone > 0 || status !== 'running') {
					stop();
					resolve();
				}
			});
		});
		job.cancel();
		const result = await job.done;
		expect(result.status).toBe('cancelled');
		expect(result.files[0]!.status).toBe('cancelled');
	});

	test('a cancel just after a file finishes cancels the files after it', async () => {
		const job = startJob({
			mode: 'encrypt',
			credentials: passphrase.encrypt,
			files: [file(randomBytes(10), 'a.txt'), file(randomBytes(10), 'b.txt')],
			save: { kind: 'memory' },
			tuning: SMALL_BATCHES
		});

		const stop = job.subscribe(() => {
			if (job.getSnapshot().files[0]!.status !== 'done') return;
			stop();
			job.cancel();
		});

		const result = await job.done;
		expect(result.status).toBe('cancelled');
		expect(result.files.map((f) => f.status)).toEqual(['done', 'cancelled']);
	});

	test('a cancel after every file is saved leaves the job done', async () => {
		const job = startJob({
			mode: 'encrypt',
			credentials: passphrase.encrypt,
			files: [file(randomBytes(10), 'a.txt')],
			save: { kind: 'memory' },
			tuning: SMALL_BATCHES
		});

		const stop = job.subscribe(() => {
			if (job.getSnapshot().files[0]!.status !== 'done') return;
			stop();
			job.cancel();
		});

		expect((await job.done).status).toBe('done');
	});

	test('a cancel while the output opens cancels the file before it runs', async () => {
		const job = startJob({
			mode: 'encrypt',
			credentials: passphrase.encrypt,
			files: [file(randomBytes(10), 'a.txt'), file(randomBytes(10), 'b.txt')],
			save: { kind: 'memory' },
			tuning: SMALL_BATCHES
		});

		const stop = job.subscribe(() => {
			if (job.getSnapshot().files[0]!.status !== 'running') return;
			stop();
			job.cancel();
		});

		const result = await job.done;
		expect(result.status).toBe('cancelled');
		expect(result.files.map((f) => f.status)).toEqual(['cancelled', 'cancelled']);
	});

	test('a cancel while scrypt seals the header never opens the output', async () => {
		const job = startJob({
			mode: 'encrypt',
			// Production's work factor, so the cancel arrives while scrypt runs.
			credentials: { ...passphrase.encrypt, scryptLogN: 18 },
			files: [file(randomBytes(10), 'a.txt')],
			save: { kind: 'memory' }
		});

		// A running file reaches the coordinator before this turn ends; the cancel comes after it.
		const stop = job.subscribe(() => {
			if (job.getSnapshot().files[0]!.status !== 'running') return;
			stop();
			setTimeout(job.cancel);
		});

		const result = await job.done;
		expect(result.status).toBe('cancelled');
		expect(result.files[0]!.outputSize).toBeNull();
	});

	test('a cancel while scrypt runs ends the job without waiting for scrypt', async () => {
		// Production's work factor, timed through once, so the bound scales with the machine.
		const credentials = { ...passphrase.encrypt, scryptLogN: 18 };

		const options = (): JobOptions => ({
			mode: 'encrypt',
			credentials,
			files: [file(randomBytes(10), 'a.txt')],
			save: { kind: 'memory' }
		});

		const started = performance.now();
		await startJob(options()).done;
		const wholeJob = performance.now() - started;

		const job = startJob(options());
		let cancelledAt = 0;

		const stop = job.subscribe(() => {
			if (job.getSnapshot().files[0]!.status !== 'running') return;
			stop();
			setTimeout(() => {
				cancelledAt = performance.now();
				job.cancel();
			});
		});

		expect((await job.done).status).toBe('cancelled');
		expect(performance.now() - cancelledAt).toBeLessThan(wholeJob / 2);
	});

	test.runIf(globalThis.gc)('a job that ended no longer holds its credentials', async () => {
		const { job, credentials } = startWatchedJob();
		await job.done;
		// Until the task that ended the job is over, the browser holds the handler it ran.
		await new Promise((resolve) => setTimeout(resolve));
		globalThis.gc!();
		expect(credentials.deref()).toBeUndefined();
		// Held through the collection, like the app holds a finished job on its screen.
		expect(job.getSnapshot().status).toBe('done');
	});

	test('every change is a new snapshot, and progress only grows', async () => {
		const job = startJob({
			mode: 'encrypt',
			credentials: passphrase.encrypt,
			files: [{ name: 'synthetic', size: 64 * 1024 * 1024, synthetic: true }],
			save: { kind: 'discard' }
		});

		const seen = [job.getSnapshot()];
		job.subscribe(() => seen.push(job.getSnapshot()));
		const final = await job.done;
		expect(final.status).toBe('done');
		expect(new Set(seen).size).toBe(seen.length);
		const done = seen.map((s) => s.workDone);
		expect(done).toEqual(done.toSorted((a, b) => a - b));
	});

	// The service worker sends the announced size as the download's Content-Length.
	test.each([
		['encrypt', 196_613, 'test.bin.age', 196_843],
		['decrypt', 196_843, 'test.bin.decrypted', 196_613]
	] as const)(
		'%s: the output size announced when the output opens is the bytes the job writes',
		async (mode, size, outputName, outputSize) => {
			const plain = randomBytes(3 * CHUNK + 5);
			const save = { kind: 'discard' } as const;

			const options: JobOptions =
				mode === 'encrypt'
					? { mode, credentials: passphrase.encrypt, files: [file(plain)], save }
					: {
							mode,
							credentials: passphrase.decrypt,
							files: [file(await encrypt(plain, passphrase.encrypt))],
							save
						};

			const { files } = await startJob({ ...options, tuning: SMALL_BATCHES }).done;

			expect(files).toEqual([
				{
					name: 'test.bin',
					size,
					outputName,
					status: 'done',
					output: { kind: 'discarded', bytes: outputSize },
					bytesDone: size,
					outputSize
				}
			]);
		}
	);
});

describe('checkCredentials', () => {
	test('a wrong passphrase is refused', async () => {
		const files = [file(await encrypt(randomBytes(CHUNK), passphrase.encrypt), 'test.bin.age')];

		await expect(
			checkCredentials({ files, credentials: { kind: 'passphrase', passphrase: 'wrong' } })
		).rejects.toEqual(new EngineError('wrong-credentials', NO_IDENTITY_MATCHED));
	});

	test('a check of no files is a bug', async () => {
		await expect(checkCredentials({ files: [], credentials: passphrase.decrypt })).rejects.toEqual(
			new EngineError('internal', 'nothing to check')
		);
	});

	test('a check whose signal had aborted is cancelled at once', async () => {
		const files = [file(new Uint8Array(1))];

		await expect(
			checkCredentials({ files, credentials: passphrase.decrypt, signal: AbortSignal.abort() })
		).rejects.toEqual(new EngineError('cancelled', 'cancelled'));
	});

	test('a checked job decrypts every file', async () => {
		const plain = [randomBytes(3 * CHUNK + 1), randomBytes(CHUNK - 7)];

		const files = await Promise.all(
			plain.map(async (bytes, i) => file(await encrypt(bytes, passphrase.encrypt), `${i}.bin.age`))
		);

		const checked = await checkCredentials({
			files,
			credentials: passphrase.decrypt,
			tuning: SMALL_BATCHES
		});

		const snapshot = await checked.startJob({ kind: 'memory' }).done;

		expect(await Promise.all(snapshot.files.map(outputHash))).toEqual(
			await Promise.all(plain.map(sha256Hex))
		);
	});

	test('a check aborted while scrypt runs rejects as cancelled without waiting for scrypt', async () => {
		// Production's work factor. The job that encrypts the file runs it once, which
		// times it, so the bound scales with the machine.
		const started = performance.now();
		const sealed = await encrypt(randomBytes(10), { ...passphrase.encrypt, scryptLogN: 18 });
		const wholeJob = performance.now() - started;
		const files = [file(sealed, 'test.bin.age')];

		const controller = new AbortController();

		const check = checkCredentials({
			files,
			credentials: passphrase.decrypt,
			signal: controller.signal
		});

		await new Promise((resolve) => setTimeout(resolve));
		const abortedAt = performance.now();
		controller.abort();

		await expect(check).rejects.toEqual(new EngineError('cancelled', 'cancelled'));
		expect(performance.now() - abortedAt).toBeLessThan(wholeJob / 2);
	});

	test('an abort after the check resolved leaves its job runnable', async () => {
		const plain = randomBytes(CHUNK + 1);
		const files = [file(await encrypt(plain, passphrase.encrypt), 'test.bin.age')];
		const controller = new AbortController();

		const checked = await checkCredentials({
			files,
			credentials: passphrase.decrypt,
			signal: controller.signal
		});

		controller.abort();
		const { files: decrypted } = await checked.startJob({ kind: 'memory' }).done;

		expect(await Promise.all(decrypted.map(outputHash))).toEqual([await sha256Hex(plain)]);
	});

	test('a discarded check starts no job', async () => {
		const files = [file(await encrypt(randomBytes(10), passphrase.encrypt), 'test.bin.age')];
		const checked = await checkCredentials({ files, credentials: passphrase.decrypt });
		checked.discard();

		expect(thrown(() => checked.startJob({ kind: 'memory' }))).toEqual(
			new EngineError('internal', 'a discarded check starts no job')
		);
	});

	test('discarding a check after its job started leaves the job running', async () => {
		const plain = randomBytes(CHUNK + 1);
		const files = [file(await encrypt(plain, passphrase.encrypt), 'test.bin.age')];
		const checked = await checkCredentials({ files, credentials: passphrase.decrypt });
		const job = checked.startJob({ kind: 'memory' });
		checked.discard();
		const { files: decrypted } = await job.done;

		expect(await Promise.all(decrypted.map(outputHash))).toEqual([await sha256Hex(plain)]);
	});

	test('a check starts one job', async () => {
		const files = [file(await encrypt(randomBytes(10), passphrase.encrypt), 'test.bin.age')];
		const checked = await checkCredentials({ files, credentials: passphrase.decrypt });
		await checked.startJob({ kind: 'memory' }).done;

		expect(thrown(() => checked.startJob({ kind: 'memory' }))).toEqual(
			new EngineError('internal', 'a check starts one job')
		);
	});
});

/** The SHA-256 of a file's output collected in memory, or its status if it has none. */
async function outputHash(decrypted: JobFile): Promise<string> {
	return decrypted.status === 'done' && decrypted.output.kind === 'memory'
		? sha256Hex(await decrypted.output.blob.bytes())
		: decrypted.status;
}

/** The requests a job's coordinator gets from here on, as `<type> <file's index>`. */
function recordRequests(): string[] {
	const requests: string[] = [];

	class RecordedWorker extends Worker {
		override postMessage(
			message: CoordinatorInit | CoordinatorRequest,
			options: Transferable[] | StructuredSerializeOptions = []
		) {
			if (message.type === 'run') requests.push(`run ${message.task.id}`);
			else if (message.type === 'prepare') requests.push(`prepare ${message.id}`);
			super.postMessage(message, Array.isArray(options) ? { transfer: options } : options);
		}
	}

	vi.stubGlobal('Worker', RecordedWorker);

	return requests;
}

/**
 * Starts a job with credentials nothing else holds, and a weak reference
 * that says whether they're still reachable.
 */
function startWatchedJob() {
	const credentials = { ...passphrase.encrypt };

	const job = startJob({
		mode: 'encrypt',
		credentials,
		files: [file(randomBytes(10), 'a.txt')],
		save: { kind: 'memory' }
	});

	return { job, credentials: new WeakRef(credentials) };
}
