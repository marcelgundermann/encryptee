import { describe, expect, test } from 'vitest';
import { EngineError } from '../src/errors.ts';
import {
	generateKeyPair,
	protectKeyFile,
	readKeyFile,
	validatePublicKeys
} from '../src/keys/keys.ts';
import { TEST_LOG_N, thrown } from './helpers.ts';

/** A key pair made with `age-keygen`. */
const PUBLIC_KEY = 'age1j8rvrnrdy3aawhmaqmjecurmflwugqq4nde64m9lx7z8z4ygjseset9shj';
const PRIVATE_KEY = 'AGE-SECRET-KEY-13RDG06E3AL0LUXUP3K6NH75WUEYY2CJDQWMC4MK62R40S42UW37S9MF53Y';

const OTHER_PUBLIC_KEY = 'age16hjhht9gaen6maz7cpztqxyyqua4cpt9ml80zdssw9w8t30v8g8qxj5hwq';

const OTHER_PRIVATE_KEY =
	'AGE-SECRET-KEY-1QRDXME3S0WCPDS56X668VXRFY3F0D4ZJ4T6R4Q4QRLMDJ94T36LSV90ZXE';

const KEY_FILE = `# created: 2026-11-28T11:59:36+01:00\n# public key: ${PUBLIC_KEY}\n${PRIVATE_KEY}\n`;

const encode = (text: string) => new TextEncoder().encode(text);

describe('generateKeyPair', () => {
	test('a key pair is post-quantum hybrid by default', async () => {
		expect(await generateKeyPair()).toEqual({
			type: 'pq',
			publicKey: expect.stringMatching(/^age1pq1[02-9ac-hj-np-z]{1952}$/),
			privateKey: expect.stringMatching(/^AGE-SECRET-KEY-PQ-1[02-9AC-HJ-NP-Z]{58}$/)
		});
	});

	test('a classic X25519 key pair on request', async () => {
		expect(await generateKeyPair('x25519')).toEqual({
			type: 'x25519',
			publicKey: expect.stringMatching(/^age1[02-9ac-hj-np-z]{58}$/),
			privateKey: expect.stringMatching(/^AGE-SECRET-KEY-1[02-9AC-HJ-NP-Z]{58}$/)
		});
	});
});

describe('validatePublicKeys', () => {
	test('pasted public keys come back trimmed', () => {
		expect(validatePublicKeys([`  ${PUBLIC_KEY}\n`])).toEqual([PUBLIC_KEY]);
	});

	test('no public keys are valid as none', () => {
		expect(validatePublicKeys([])).toEqual([]);
	});

	test('a public key that isn’t one is refused, by itself', () => {
		expect(thrown(() => validatePublicKeys([PUBLIC_KEY, 'age1qqqq']))).toEqual(
			new EngineError('invalid-public-key', 'invalid public key: age1qqqq')
		);
	});
});

describe('protectKeyFile', () => {
	test('a protected key file is an age file for a passphrase, at the work factor asked for', async () => {
		const sealed = await protectKeyFile(KEY_FILE, 'pass', TEST_LOG_N);

		// The magic, then the scrypt stanza's line: its 16-byte salt in base64, and log N.
		expect(new TextDecoder().decode(sealed.subarray(0, 58))).toEqual(
			expect.stringMatching(/^age-encryption\.org\/v1\n-> scrypt [A-Za-z0-9+/]{22} 10\n$/)
		);
	});
});

describe('readKeyFile', () => {
	test('a plain key file in the age-keygen format gives its private key and public key', async () => {
		expect(await readKeyFile(encode(KEY_FILE))).toEqual({
			protected: false,
			privateKeys: [PRIVATE_KEY],
			publicKeys: [PUBLIC_KEY]
		});
	});

	test('a plain key file with Windows line ends and indented keys gives each key', async () => {
		const text = `# keys\r\n  ${PRIVATE_KEY}\r\n${OTHER_PRIVATE_KEY}\r\n`;

		expect(await readKeyFile(encode(text))).toEqual({
			protected: false,
			privateKeys: [PRIVATE_KEY, OTHER_PRIVATE_KEY],
			publicKeys: [PUBLIC_KEY, OTHER_PUBLIC_KEY]
		});
	});

	test('a protected key file without its passphrase says it’s protected', async () => {
		const sealed = await protectKeyFile(KEY_FILE, 'pass', TEST_LOG_N);

		expect(await readKeyFile(sealed)).toEqual({ protected: true });
	});

	test('a protected key file opens with its passphrase', async () => {
		const sealed = await protectKeyFile(KEY_FILE, 'pass', TEST_LOG_N);

		expect(await readKeyFile(sealed, 'pass')).toEqual({
			protected: false,
			privateKeys: [PRIVATE_KEY],
			publicKeys: [PUBLIC_KEY]
		});
	});

	test('a protected key file refuses a wrong passphrase', async () => {
		const sealed = await protectKeyFile(KEY_FILE, 'pass', TEST_LOG_N);

		await expect(readKeyFile(sealed, 'nope')).rejects.toEqual(
			new EngineError('wrong-credentials', 'wrong passphrase for this key file')
		);
	});

	test('a protected key file that was changed is damaged', async () => {
		const sealed = await protectKeyFile(KEY_FILE, 'pass', TEST_LOG_N);
		sealed[sealed.length - 1]! ^= 1;

		await expect(readKeyFile(sealed, 'pass')).rejects.toEqual(
			new EngineError('invalid-key-file', 'this key file is damaged')
		);
	});

	test('a file without a private key isn’t a key file', async () => {
		await expect(readKeyFile(encode('hello'))).rejects.toEqual(
			new EngineError('invalid-key-file', 'no private key found in this file')
		);
	});

	test('a line shaped like a private key that isn’t one makes the key file invalid', async () => {
		await expect(readKeyFile(encode('AGE-SECRET-KEY-1QQQQ\n'))).rejects.toEqual(
			new EngineError('invalid-key-file', 'a private key in this file is invalid')
		);
	});
});
