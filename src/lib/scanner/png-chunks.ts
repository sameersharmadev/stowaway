export type PngChunkType = 'tEXt' | 'zTXt' | 'iTXt' | 'caBX';

export interface PngTextChunk {
  type: 'tEXt' | 'zTXt' | 'iTXt';
  keyword: string;
  text: string;
  languageTag?: string;
  translatedKeyword?: string;
}

export interface PngAiHint {
  tool: 'comfyui' | 'automatic1111' | 'novelai' | 'invokeai' | 'c2pa_box';
  chunkType: PngChunkType;
  keyword?: string;
  detail: string;
}

export interface PngScanOptions {
  maxChunkBytes?: number;
  maxDecompressedBytes?: number;
}

export interface PngScanResult {
  isPng: boolean;
  textChunks: PngTextChunk[];
  hasCabx: boolean;
  cabxByteLength: number;
  aiHints: PngAiHint[];
  warnings: string[];
}

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_MAX_CHUNK_LENGTH = 0x7fffffff;
const DEFAULT_MAX_CHUNK_BYTES = 16 * 1024 * 1024;
const DEFAULT_MAX_DECOMPRESSED_BYTES = 16 * 1024 * 1024;
const DETAIL_MAX_LENGTH = 160;

const latin1Decoder = new TextDecoder('latin1');
const utf8Decoder = new TextDecoder('utf-8', { fatal: false });

function matchesSignature(bytes: Uint8Array): boolean {
  if (bytes.length < PNG_SIGNATURE.length) return false;
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

function truncateDetail(value: string): string {
  const collapsed = value.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= DETAIL_MAX_LENGTH) return collapsed;
  return `${collapsed.slice(0, DETAIL_MAX_LENGTH - 3)}...`;
}

async function inflateZlibBounded(
  compressed: Uint8Array,
  maxBytes: number,
): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'function') {
    throw new Error('DecompressionStream is not available in this runtime');
  }

  const stream = new Blob([compressed as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate'));
  const reader = stream.getReader();

  const parts: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;

      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel('Decompressed payload exceeds maxDecompressedBytes');
        throw new Error(`Decompressed payload exceeds limit (${maxBytes} bytes)`);
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const output = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.byteLength;
  }
  return output;
}

function findNullByte(bytes: Uint8Array, start = 0): number {
  return bytes.indexOf(0x00, start);
}

function isComfyUiJson(text: string): boolean {
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return false;
    }
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.nodes) && Array.isArray(obj.links)) {
      return true;
    }
    for (const value of Object.values(obj)) {
      if (
        value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        'class_type' in value &&
        'inputs' in value
      ) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

function extractAiHint(chunk: PngTextChunk): PngAiHint | null {
  const kw = chunk.keyword.toLowerCase();

  if (kw === 'prompt' || kw === 'workflow') {
    if (isComfyUiJson(chunk.text)) {
      return {
        tool: 'comfyui',
        chunkType: chunk.type,
        keyword: chunk.keyword,
        detail: `ComfyUI ${kw} JSON metadata (${chunk.text.length} chars)`,
      };
    }
  }

  if (kw === 'parameters') {
    if (/(?:Steps:|Sampler:|CFG scale:|Model:|Negative prompt:)/i.test(chunk.text)) {
      return {
        tool: 'automatic1111',
        chunkType: chunk.type,
        keyword: chunk.keyword,
        detail: truncateDetail(chunk.text),
      };
    }
  }

  if (kw === 'sd-metadata' || kw === 'dream') {
    return {
      tool: 'invokeai',
      chunkType: chunk.type,
      keyword: chunk.keyword,
      detail: truncateDetail(chunk.text),
    };
  }

  if (kw === 'software' && /novelai/i.test(chunk.text)) {
    return {
      tool: 'novelai',
      chunkType: chunk.type,
      keyword: chunk.keyword,
      detail: truncateDetail(chunk.text),
    };
  }

  return null;
}

export async function readPngMetadata(
  file: Blob,
  options: PngScanOptions = {},
): Promise<PngScanResult> {
  const maxChunkBytes = options.maxChunkBytes ?? DEFAULT_MAX_CHUNK_BYTES;
  const maxDecompressedBytes = options.maxDecompressedBytes ?? DEFAULT_MAX_DECOMPRESSED_BYTES;

  const result: PngScanResult = {
    isPng: false,
    textChunks: [],
    hasCabx: false,
    cabxByteLength: 0,
    aiHints: [],
    warnings: [],
  };

  if (file.size < PNG_SIGNATURE.length) {
    return result;
  }

  const sigBuffer = await file.slice(0, PNG_SIGNATURE.length).arrayBuffer();
  if (!matchesSignature(new Uint8Array(sigBuffer))) {
    return result;
  }

  result.isPng = true;

  let offset = PNG_SIGNATURE.length;
  let sawIend = false;

  while (offset < file.size) {
    if (offset + 8 > file.size) {
      result.warnings.push(`Truncated PNG chunk header at byte offset ${offset}`);
      break;
    }

    const headerBuffer = await file.slice(offset, offset + 8).arrayBuffer();
    const headerView = new DataView(headerBuffer);
    const length = headerView.getUint32(0, false);
    const type = latin1Decoder.decode(new Uint8Array(headerBuffer, 4, 4));

    if (length > PNG_MAX_CHUNK_LENGTH) {
      result.warnings.push(`Invalid PNG chunk length (${length}) for chunk "${type}" at offset ${offset}`);
      break;
    }

    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    const nextOffset = dataEnd + 4;

    if (nextOffset > file.size) {
      result.warnings.push(
        `Truncated PNG chunk "${type}" at offset ${offset} (declared ${length} bytes, file size ${file.size})`,
      );
      break;
    }

    if (type === 'IEND') {
      sawIend = true;
      break;
    }

    if (type === 'caBX') {
      result.hasCabx = true;
      result.cabxByteLength += length;
      result.aiHints.push({
        tool: 'c2pa_box',
        chunkType: 'caBX',
        detail: `C2PA/JUMBF caBX chunk present (${length} bytes)`,
      });
    } else if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
      if (length > maxChunkBytes) {
        result.warnings.push(
          `Skipped oversized ${type} chunk at offset ${offset} (${length} bytes exceeds limit ${maxChunkBytes})`,
        );
      } else {
        const payload = new Uint8Array(await file.slice(dataStart, dataEnd).arrayBuffer());
        let parsedChunk: PngTextChunk | null = null;

        if (type === 'tEXt') {
          const nul = findNullByte(payload);
          if (nul === -1) {
            result.warnings.push(`Malformed tEXt chunk at offset ${offset}: missing null separator`);
          } else {
            parsedChunk = {
              type: 'tEXt',
              keyword: latin1Decoder.decode(payload.subarray(0, nul)),
              text: latin1Decoder.decode(payload.subarray(nul + 1)),
            };
          }
        } else if (type === 'zTXt') {
          const nul = findNullByte(payload);
          if (nul === -1 || nul + 1 >= payload.length) {
            result.warnings.push(`Malformed zTXt chunk at offset ${offset}: missing keyword or compression method`);
          } else {
            const compressionMethod = payload[nul + 1];
            if (compressionMethod !== 0) {
              result.warnings.push(
                `Unsupported zTXt compression method (${compressionMethod}) at offset ${offset}`,
              );
            } else {
              try {
                const inflated = await inflateZlibBounded(payload.subarray(nul + 2), maxDecompressedBytes);
                parsedChunk = {
                  type: 'zTXt',
                  keyword: latin1Decoder.decode(payload.subarray(0, nul)),
                  text: latin1Decoder.decode(inflated),
                };
              } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                result.warnings.push(`Failed to decompress zTXt chunk at offset ${offset}: ${msg}`);
              }
            }
          }
        } else {
          // iTXt: keyword\0 compressionFlag(1) compressionMethod(1) languageTag\0 translatedKeyword\0 text
          const kwEnd = findNullByte(payload);
          if (kwEnd === -1 || kwEnd + 2 >= payload.length) {
            result.warnings.push(`Malformed iTXt chunk at offset ${offset}: truncated header`);
          } else {
            const keyword = latin1Decoder.decode(payload.subarray(0, kwEnd));
            const compressionFlag = payload[kwEnd + 1];
            const compressionMethod = payload[kwEnd + 2];
            const langEnd = findNullByte(payload, kwEnd + 3);
            if (langEnd === -1) {
              result.warnings.push(`Malformed iTXt chunk at offset ${offset}: missing languageTag terminator`);
            } else {
              const transEnd = findNullByte(payload, langEnd + 1);
              if (transEnd === -1) {
                result.warnings.push(
                  `Malformed iTXt chunk at offset ${offset}: missing translatedKeyword terminator`,
                );
              } else {
                const languageTag = latin1Decoder.decode(payload.subarray(kwEnd + 3, langEnd));
                const translatedKeyword = utf8Decoder.decode(payload.subarray(langEnd + 1, transEnd));
                const textBytes = payload.subarray(transEnd + 1);

                try {
                  const decodedBytes =
                    compressionFlag === 1
                      ? compressionMethod === 0
                        ? await inflateZlibBounded(textBytes, maxDecompressedBytes)
                        : (() => {
                            throw new Error(`Unsupported iTXt compression method (${compressionMethod})`);
                          })()
                      : compressionFlag === 0
                        ? textBytes
                        : (() => {
                            throw new Error(`Invalid iTXt compression flag (${compressionFlag})`);
                          })();

                  parsedChunk = {
                    type: 'iTXt',
                    keyword,
                    languageTag,
                    translatedKeyword,
                    text: utf8Decoder.decode(decodedBytes),
                  };
                } catch (err) {
                  const msg = err instanceof Error ? err.message : String(err);
                  result.warnings.push(`Failed to decode iTXt chunk at offset ${offset}: ${msg}`);
                }
              }
            }
          }
        }

        if (parsedChunk) {
          result.textChunks.push(parsedChunk);
          const hint = extractAiHint(parsedChunk);
          if (hint) {
            result.aiHints.push(hint);
          }
        }
      }
    }

    offset = nextOffset;
  }

  if (!sawIend) {
    result.warnings.push('Missing PNG IEND chunk before end of file');
  }

  return result;
}
