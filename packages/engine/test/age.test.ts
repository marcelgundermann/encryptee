import { describe, expect, test } from 'vitest';
import {
	headerLength,
	openedPayloadSize,
	readHeader,
	sealedPayloadSize,
	sniffBytes,
	stanzaTypes,
	type ReadRange
} from '../src/format/age.ts';
import { EngineError } from '../src/errors.ts';
import { thrown } from './helpers.ts';

const encode = (text: string) => new TextEncoder().encode(text);

/** A header with one X25519 stanza, 62 bytes long. */
const HEADER = 'age-encryption.org/v1\n-> X25519 abc\nYWJj\n--- 0123456789abcdef\n';

describe('sniffBytes', () => {
	test.each([
		['the age magic', 'age-encryption.org/v1\n-> scrypt', 'age'],
		['the armor line', '-----BEGIN AGE ENCRYPTED FILE-----\n', 'age-armored'],
		['a PDF’s magic', '%PDF-1.7', 'plain'],
		['no bytes', '', 'plain'],
		['the age magic cut short', 'age-encryption.org/v', 'plain']
	])('a file that starts with %s is %s', (_, head, kind) => {
		expect(sniffBytes(encode(head))).toBe(kind);
	});
});

describe('sealedPayloadSize', () => {
	test.each([
		['an empty file, which still has one tag-only chunk', 0, 16],
		['one byte', 1, 17],
		['one byte short of a chunk', 65_535, 65_551],
		['exactly one chunk', 65_536, 65_552],
		['one byte over a chunk', 65_537, 65_569],
		['three chunks', 196_608, 196_656],
		['a gigabyte', 1e9, 1_000_244_144]
	])('%s, %i bytes, seals to %i', (_, size, sealed) => {
		expect(sealedPayloadSize(size)).toBe(sealed);
	});
});

describe('openedPayloadSize', () => {
	test.each([
		['a tag-only chunk, an empty file', 16, 0],
		['a chunk of one byte', 17, 1],
		['exactly one sealed chunk', 65_552, 65_536],
		['a sealed chunk and a last chunk of one byte', 65_569, 65_537],
		['three sealed chunks', 196_656, 196_608],
		['a sealed gigabyte', 1_000_244_144, 1e9]
	])('%s, %i bytes, opens to %i', (_, sealed, size) => {
		expect(openedPayloadSize(sealed)).toBe(size);
	});

	test.each([
		['nothing at all', 0, 'payload is too short'],
		['less than a tag', 15, 'payload is too short'],
		['a sealed chunk and one byte more', 65_553, 'payload size is invalid'],
		['a sealed chunk and a lone tag', 65_568, 'payload size is invalid']
	])('%s, %i bytes, is an impossible payload, so corrupted', (_, sealed, message) => {
		expect(thrown(() => openedPayloadSize(sealed))).toEqual(new EngineError('corrupted', message));
	});
});

describe('headerLength', () => {
	test('a header followed by its payload ends after the MAC line', () => {
		expect(headerLength(encode(`${HEADER}payload`))).toBe(62);
	});

	test('a header with no stanzas ends after the MAC line too', () => {
		expect(headerLength(encode('age-encryption.org/v1\n--- 0123456789abcdef\n'))).toBe(43);
	});

	test('a header whose MAC line hasn’t ended yet is incomplete', () => {
		expect(headerLength(encode(HEADER.slice(0, -1)))).toBeNull();
	});

	test('a header without a MAC line is incomplete', () => {
		expect(headerLength(encode('age-encryption.org/v1\n-> X25519 abc\n'))).toBeNull();
	});
});

describe('stanzaTypes', () => {
	test('a header with one stanza names its type', () => {
		expect(stanzaTypes(encode(HEADER))).toEqual(['X25519']);
	});

	test('a header with several stanzas names each type in order', () => {
		const header =
			'age-encryption.org/v1\n-> scrypt c2FsdA 18\nYWJj\n-> X25519 abc\nYWJj\n--- mac\n';

		expect(stanzaTypes(encode(header))).toEqual(['scrypt', 'X25519']);
	});

	test('a header with no stanzas names none', () => {
		expect(stanzaTypes(encode('age-encryption.org/v1\n--- mac\n'))).toEqual([]);
	});
});

/** A file of `bytes`, and the ranges read from it. */
function file(bytes: Uint8Array<ArrayBuffer>) {
	const reads: number[][] = [];

	const read: ReadRange = async (start, end) => {
		reads.push([start, end]);

		return bytes.slice(start, end).buffer;
	};

	return { read, reads };
}

const MiB = 1024 ** 2;

describe('readHeader', () => {
	test('a plaintext file costs a read of 64 bytes, since a selection inspects every file', async () => {
		const { read, reads } = file(new Uint8Array(MiB));

		expect(await readHeader(read, MiB)).toEqual({ kind: 'plain', header: null });
		expect(reads).toEqual([[0, 64]]);
	});

	test('a file shorter than 64 bytes is read whole', async () => {
		const { read, reads } = file(encode('%PDF'));

		expect(await readHeader(read, 4)).toEqual({ kind: 'plain', header: null });
		expect(reads).toEqual([[0, 4]]);
	});

	test('an armored file is recognized from its first 64 bytes', async () => {
		const { read, reads } = file(encode('-----BEGIN AGE ENCRYPTED FILE-----\nYWdl\n'));

		expect(await readHeader(read, 40)).toEqual({ kind: 'age-armored', header: null });
		expect(reads).toEqual([[0, 40]]);
	});

	test('an age file whose header fits in 64 KiB is read up to there once', async () => {
		const bytes = new Uint8Array(MiB);
		bytes.set(encode(HEADER));
		const { read, reads } = file(bytes);

		expect(await readHeader(read, MiB)).toEqual({ kind: 'age', header: encode(HEADER) });
		expect(reads).toEqual([
			[0, 64],
			[0, 65_536]
		]);
	});

	test('an age file whose header ends past 64 KiB is read again, up to 2 MiB', async () => {
		const header = `age-encryption.org/v1\n-> X25519 ${'a'.repeat(70_000)}\nYWJj\n--- mac\n`;
		const bytes = new Uint8Array(2 * MiB + 1);
		bytes.set(encode(header));
		const { read, reads } = file(bytes);

		const { kind, header: found } = await readHeader(read, 2 * MiB + 1);

		expect(kind).toBe('age');
		// As text: comparing 70 kB byte by byte costs WebKit more than the reads do.
		expect(new TextDecoder().decode(found!)).toBe(header);
		expect(reads).toEqual([
			[0, 64],
			[0, 65_536],
			[0, 2 * MiB]
		]);
	});

	test('an age file whose header doesn’t end within 2 MiB has no header', async () => {
		const bytes = new Uint8Array(3 * MiB).fill(0x61);
		bytes.set(encode('age-encryption.org/v1\n'));
		const { read } = file(bytes);

		expect(await readHeader(read, 3 * MiB)).toEqual({ kind: 'age', header: null });
	});

	test('a small age file that ends inside its header isn’t read again up to 2 MiB', async () => {
		const { read, reads } = file(encode(HEADER.slice(0, -1)));

		expect(await readHeader(read, 61)).toEqual({ kind: 'age', header: null });
		expect(reads).toEqual([
			[0, 61],
			[0, 61]
		]);
	});
});
