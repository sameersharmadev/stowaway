import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { test } from 'node:test';
import { readPngMetadata } from '../lib/scanner/png-chunks.ts';

const PNG_SIG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const latin1 = (s: string) => Buffer.from(s, 'latin1');
const utf8 = (s: string) => Buffer.from(s, 'utf8');

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  out.set(latin1(type), 4);
  out.set(data, 8);
  // Dummy CRC (parser skips CRC validation)
  view.setUint32(8 + data.length, 0, false);
  return out;
}

function makeIhdr(): Uint8Array {
  const data = new Uint8Array(13);
  const view = new DataView(data.buffer);
  view.setUint32(0, 1, false);
  view.setUint32(4, 1, false);
  data[8] = 8; // bit depth
  data[9] = 6; // RGBA
  return makeChunk('IHDR', data);
}

function buildPng(chunks: Uint8Array[], includeIend = true): Blob {
  const parts: Uint8Array[] = [PNG_SIG, ...chunks];
  if (includeIend) {
    parts.push(makeChunk('IEND', new Uint8Array(0)));
  }
  return new Blob(parts as BlobPart[], { type: 'image/png' });
}

function makeTextChunk(keyword: string, text: string): Uint8Array {
  return makeChunk('tEXt', Buffer.concat([latin1(keyword), Buffer.from([0]), latin1(text)]));
}

function makeZtxtChunk(keyword: string, text: string, method = 0, rawPayload?: Uint8Array): Uint8Array {
  const compressed = rawPayload ?? deflateSync(latin1(text));
  return makeChunk('zTXt', Buffer.concat([latin1(keyword), Buffer.from([0, method]), compressed]));
}

function makeItxtChunk(opts: {
  keyword: string;
  text: string;
  compressed?: boolean;
  method?: number;
  languageTag?: string;
  translatedKeyword?: string;
}): Uint8Array {
  const flag = opts.compressed ? 1 : 0;
  const method = opts.method ?? 0;
  const textBytes = opts.compressed ? deflateSync(utf8(opts.text)) : utf8(opts.text);
  return makeChunk(
    'iTXt',
    Buffer.concat([
      latin1(opts.keyword),
      Buffer.from([0, flag, method]),
      latin1(opts.languageTag ?? ''),
      Buffer.from([0]),
      utf8(opts.translatedKeyword ?? ''),
      Buffer.from([0]),
      textBytes,
    ]),
  );
}

test('normal PNG returns no text chunks, hints, or warnings', async () => {
  const png = buildPng([makeIhdr(), makeChunk('IDAT', new Uint8Array([1, 2, 3, 4]))]);
  const res = await readPngMetadata(png);
  assert.equal(res.isPng, true);
  assert.deepEqual(res.textChunks, []);
  assert.equal(res.hasCabx, false);
  assert.equal(res.cabxByteLength, 0);
  assert.deepEqual(res.aiHints, []);
  assert.deepEqual(res.warnings, []);
});

test('non-PNG, empty, and short files return isPng=false without throwing', async () => {
  for (const blob of [new Blob([]), new Blob([new Uint8Array([0x89, 0x50])]), new Blob(['not a png'])]) {
    const res = await readPngMetadata(blob);
    assert.equal(res.isPng, false);
    assert.deepEqual(res.warnings, []);
  }
});

test('ComfyUI tEXt prompt JSON is parsed and hinted', async () => {
  const promptJson = JSON.stringify({
    '1': { class_type: 'KSampler', inputs: { seed: 42 } },
  });
  const png = buildPng([makeIhdr(), makeTextChunk('prompt', promptJson)]);
  const res = await readPngMetadata(png);
  assert.equal(res.isPng, true);
  assert.equal(res.textChunks.length, 1);
  assert.equal(res.textChunks[0].keyword, 'prompt');
  assert.equal(res.aiHints.length, 1);
  assert.equal(res.aiHints[0].tool, 'comfyui');
});

test('Automatic1111 tEXt parameters chunk is parsed and hinted', async () => {
  const params = 'pixel art sword\nSteps: 20, Sampler: Euler a, CFG scale: 7, Model: sd_xl';
  const png = buildPng([makeIhdr(), makeTextChunk('parameters', params)]);
  const res = await readPngMetadata(png);
  assert.equal(res.aiHints.length, 1);
  assert.equal(res.aiHints[0].tool, 'automatic1111');
  assert.equal(res.aiHints[0].chunkType, 'tEXt');
});

test('uncompressed iTXt preserves UTF-8 fields', async () => {
  const png = buildPng([
    makeIhdr(),
    makeItxtChunk({
      keyword: 'Comment',
      languageTag: 'ja',
      translatedKeyword: 'コメント',
      text: 'テスト 🎨 asset',
    }),
  ]);
  const res = await readPngMetadata(png);
  assert.equal(res.warnings.length, 0);
  assert.equal(res.textChunks.length, 1);
  assert.deepEqual(res.textChunks[0], {
    type: 'iTXt',
    keyword: 'Comment',
    languageTag: 'ja',
    translatedKeyword: 'コメント',
    text: 'テスト 🎨 asset',
  });
});

test('compressed iTXt inflates UTF-8 ComfyUI workflow JSON', async () => {
  const workflowJson = JSON.stringify({ nodes: [], links: [] });
  const png = buildPng([
    makeIhdr(),
    makeItxtChunk({ keyword: 'workflow', text: workflowJson, compressed: true }),
  ]);
  const res = await readPngMetadata(png);
  assert.equal(res.warnings.length, 0);
  assert.equal(res.textChunks[0].text, workflowJson);
  assert.equal(res.aiHints[0].tool, 'comfyui');
  assert.equal(res.aiHints[0].chunkType, 'iTXt');
});

test('zTXt chunk inflates zlib payload and hints A1111', async () => {
  const params = 'retro shield\nSteps: 15, Sampler: DPM++ 2M, CFG scale: 6';
  const png = buildPng([makeIhdr(), makeZtxtChunk('parameters', params)]);
  const res = await readPngMetadata(png);
  assert.equal(res.warnings.length, 0);
  assert.equal(res.textChunks[0].text, params);
  assert.equal(res.aiHints[0].tool, 'automatic1111');
  assert.equal(res.aiHints[0].chunkType, 'zTXt');
});

test('caBX chunk is detected even without text chunks', async () => {
  const cabxPayload = new Uint8Array([0x00, 0x00, 0x00, 0x10, 0x6a, 0x75, 0x6d, 0x62]);
  const png = buildPng([makeIhdr(), makeChunk('caBX', cabxPayload)]);
  const res = await readPngMetadata(png);
  assert.equal(res.hasCabx, true);
  assert.equal(res.cabxByteLength, cabxPayload.length);
  assert.equal(res.textChunks.length, 0);
  assert.equal(res.aiHints.length, 1);
  assert.equal(res.aiHints[0].tool, 'c2pa_box');
});

test('metadata chunk placed after IDAT is still read', async () => {
  const png = buildPng([
    makeIhdr(),
    makeChunk('IDAT', new Uint8Array(64)),
    makeTextChunk('Software', 'NovelAI'),
  ]);
  const res = await readPngMetadata(png);
  assert.equal(res.warnings.length, 0);
  assert.equal(res.aiHints.length, 1);
  assert.equal(res.aiHints[0].tool, 'novelai');
});

test('truncated header, length past EOF, and missing IEND emit warnings without throwing', async () => {
  const validText = makeTextChunk('Author', 'Alice');
  const full = Buffer.concat([PNG_SIG, makeIhdr(), validText]);

  // Missing IEND
  const resMissingIend = await readPngMetadata(new Blob([full]));
  assert.equal(resMissingIend.textChunks.length, 1);
  assert.ok(resMissingIend.warnings.some((w) => w.includes('IEND')));

  // Truncated chunk header (3 trailing bytes)
  const truncatedHeader = Buffer.concat([full, Buffer.from([0x00, 0x00, 0x00])]);
  const resTruncHeader = await readPngMetadata(new Blob([truncatedHeader]));
  assert.equal(resTruncHeader.textChunks.length, 1);
  assert.ok(resTruncHeader.warnings.some((w) => w.includes('Truncated PNG chunk header')));

  // Declared length past EOF
  const badLenHeader = new Uint8Array(8);
  new DataView(badLenHeader.buffer).setUint32(0, 500, false);
  badLenHeader.set(latin1('tEXt'), 4);
  const resBadLen = await readPngMetadata(new Blob([Buffer.concat([full, badLenHeader])]));
  assert.equal(resBadLen.textChunks.length, 1);
  assert.ok(resBadLen.warnings.some((w) => w.includes('Truncated PNG chunk')));
});

test('malformed zTXt and iTXt record warnings and continue parsing', async () => {
  const missingNull = makeChunk('tEXt', latin1('no_separator'));
  const badMethod = makeZtxtChunk('parameters', 'Steps: 10', 9);
  const badZlib = makeZtxtChunk('parameters', '', 0, Buffer.from([0x78, 0x9c, 0xff, 0xff]));
  const goodTrailing = makeTextChunk('Software', 'NovelAI');

  const png = buildPng([makeIhdr(), missingNull, badMethod, badZlib, goodTrailing]);
  const res = await readPngMetadata(png);
  assert.equal(res.warnings.length, 3);
  assert.equal(res.textChunks.length, 1);
  assert.equal(res.aiHints[0].tool, 'novelai');
});

test('maxChunkBytes and maxDecompressedBytes caps skip/abort safely', async () => {
  const bigText = makeTextChunk('Description', 'A'.repeat(200));
  const bigZtxt = makeZtxtChunk('Description', 'B'.repeat(500));
  const png = buildPng([makeIhdr(), bigText, bigZtxt]);

  const resChunkCap = await readPngMetadata(png, { maxChunkBytes: 100 });
  assert.equal(resChunkCap.textChunks.length, 1);
  assert.ok(resChunkCap.warnings.some((w) => w.includes('oversized tEXt')));

  const resInflateCap = await readPngMetadata(png, { maxChunkBytes: 1024, maxDecompressedBytes: 100 });
  assert.equal(resInflateCap.textChunks.length, 1);
  assert.ok(resInflateCap.warnings.some((w) => w.includes('exceeds limit')));
});
