import { describe, expect, test } from 'vitest';
import { EngineError } from '../src/errors.ts';
import { readKeyFile, validatePublicKeys } from '../src/tools.ts';

/** A key pair made with `age-keygen`. */
const PUBLIC_KEY = 'age1j8rvrnrdy3aawhmaqmjecurmflwugqq4nde64m9lx7z8z4ygjseset9shj';
const PRIVATE_KEY = 'AGE-SECRET-KEY-13RDG06E3AL0LUXUP3K6NH75WUEYY2CJDQWMC4MK62R40S42UW37S9MF53Y';

describe('key tools', () => {
	test('a key tool runs in the tools worker and resolves with its answer', async () => {
		expect(await validatePublicKeys([` ${PUBLIC_KEY}\n`])).toEqual([PUBLIC_KEY]);
	});

	test('a key tool that fails rejects with its engine error', async () => {
		await expect(validatePublicKeys(['age1qqqq'])).rejects.toEqual(
			new EngineError('invalid-public-key', 'invalid public key: age1qqqq')
		);
	});

	test('key tools called at once each get their own answer', async () => {
		const answers = await Promise.all([
			readKeyFile(new TextEncoder().encode(PRIVATE_KEY)),
			validatePublicKeys([PUBLIC_KEY])
		]);

		expect(answers).toEqual([
			{ protected: false, privateKeys: [PRIVATE_KEY], publicKeys: [PUBLIC_KEY] },
			[PUBLIC_KEY]
		]);
	});
});
