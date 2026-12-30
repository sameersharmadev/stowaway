import { readPngMetadata } from './scanner/png-chunks.ts';
import {
  formatShortHash,
  type AssetKind,
  type AssetStatus,
  type FindingEvidence,
  type ScanItem,
  type ScanSession,
} from './types.ts';

const IGNORED_DIRS = new Set([
  '.godot',
  '.import',
  'Library',
  'Temp',
  'Obj',
  '.git',
  'node_modules',
  'dist',
  'build',
]);

export function isIgnoredPath(relativePath: string): boolean {
  return relativePath.split('/').some((part) => IGNORED_DIRS.has(part));
}

async function computeSha256(blob: Blob): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    const buffer = await blob.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

function makeSampleChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i += 1) {
    out[4 + i] = type.charCodeAt(i);
  }
  out.set(data, 8);
  view.setUint32(8 + data.length, 0, false);
  return out;
}

function encodeLatin1(value: string): Uint8Array {
  const out = new Uint8Array(value.length);
  for (let i = 0; i < value.length; i += 1) {
    out[i] = value.charCodeAt(i) & 0xff;
  }
  return out;
}

function makeTextChunk(keyword: string, text: string): Uint8Array {
  const kw = encodeLatin1(keyword);
  const body = encodeLatin1(text);
  const payload = new Uint8Array(kw.length + 1 + body.length);
  payload.set(kw, 0);
  payload[kw.length] = 0;
  payload.set(body, kw.length + 1);
  return makeSampleChunk('tEXt', payload);
}

function buildSamplePng(chunks: Uint8Array[], includeIend = true): Blob {
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, 1, false);
  view.setUint32(4, 1, false);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const parts: Uint8Array[] = [sig, makeSampleChunk('IHDR', ihdr), ...chunks];
  if (includeIend) {
    parts.push(makeSampleChunk('IEND', new Uint8Array(0)));
  }
  return new Blob(parts as BlobPart[], { type: 'image/png' });
}

function prettyJsonIfPossible(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function makeStaticItem(
  id: string,
  relativePath: string,
  assetKind: AssetKind,
  finding: string,
  status: AssetStatus,
  hashHex: string | null,
  options?: {
    pairedSourcePath?: string;
    evidence?: FindingEvidence[];
  },
): ScanItem {
  return {
    id,
    relativePath,
    assetKind,
    finding,
    status,
    initialStatus: status,
    sha256: hashHex,
    shortHash: formatShortHash(hashHex),
    pairedSourcePath: options?.pairedSourcePath ?? null,
    evidence: options?.evidence ?? [],
    isSample: true,
  };
}

/**
 * Builds the `hollow-ruins` demo workspace matching Screen 2.
 * Runs the real `readPngMetadata` parser on planted PNG chunks for `potion.png`.
 */
export async function buildSampleHollowRuinsSession(): Promise<ScanSession> {
  const comfyJson = JSON.stringify({
    '3': { class_type: 'KSampler', inputs: { seed: 4219, steps: 20, cfg: 7 } },
    '4': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: 'sd_xl_base.safetensors' } },
  });
  const potionBlob = buildSamplePng([makeTextChunk('prompt', comfyJson)]);
  const potionMeta = await readPngMetadata(potionBlob);
  const potionHash = (await computeSha256(potionBlob)) ?? 'a3f90123456789abcdef0123456782d4';

  const potionEvidence: FindingEvidence[] = potionMeta.textChunks.map((chunk) => ({
    kind: 'metadata',
    label: `PNG ${chunk.type} / ${chunk.keyword}`,
    location: 'Embedded metadata chunk',
    snippet: prettyJsonIfPossible(chunk.text),
    detail:
      'Parsed directly from the PNG header in your browser. This chunk embeds a ComfyUI generation workflow.',
  }));

  const potionFinding =
    potionMeta.aiHints.length > 0
      ? `ComfyUI workflow (PNG ${potionMeta.aiHints[0].chunkType})`
      : 'No PNG metadata found';

  const items: ScanItem[] = [
    // Flagged (3)
    makeStaticItem(
      'sample-potion',
      'assets/ui/potion.png',
      'image',
      potionFinding,
      potionMeta.aiHints.length > 0 ? 'FLAGGED_METADATA' : 'UNVERIFIED',
      potionHash,
      { evidence: potionEvidence },
    ),
    makeStaticItem(
      'sample-ruin',
      'assets/env/ruin.png',
      'image',
      'Matches concept_ai/ruin_draft.png (d=2)',
      'FLAGGED_PLACEHOLDER',
      null,
      {
        evidence: [
          {
            kind: 'placeholder',
            label: 'Perceptual hash match (Hamming distance 2 of 64)',
            compareFrom: 'assets/env/ruin.png',
            compareTo: 'concept_ai/ruin_draft.png',
            detail:
              'This shipped image looks nearly identical to a draft inside your scratch folder. Replace it with final art or mark it as AI-generated.',
          },
        ],
      },
    ),
    makeStaticItem(
      'sample-npc-ai',
      'scripts/npc_ai.gd',
      'code',
      'Imports OpenAI SDK (runtime)',
      'FLAGGED_RUNTIME_AI',
      'd92a00000000000000000000000040fe',
      {
        evidence: [
          {
            kind: 'code',
            label: 'Runtime generative AI endpoint',
            location: 'Line 4',
            snippet: [
              '1 | extends Node',
              '2 | ',
              '3 | const NPC_MODEL := "gpt-4o-mini"',
              '4 | const OPENAI_URL := "https://api.openai.com/v1/chat/completions"',
              '5 | ',
              '6 | func ask_npc(prompt: String) -> void:',
            ].join('\n'),
            detail:
              'If this script ships in your build, Steam asks you to declare Live-Generated Content and describe your guardrails against illegal output.',
          },
        ],
      },
    ),
    // Changed vs lockfile (2)
    makeStaticItem(
      'sample-step',
      'assets/audio/step.wav',
      'audio',
      'Hash modified vs lockfile',
      'LOCK_CHANGED',
      'e84c0000000000000000000000005f3a',
      {
        evidence: [
          {
            kind: 'lockfile',
            label: 'File hash changed since stowaway-lock.json',
            compareFrom: '91bc…20ae',
            compareTo: 'e84c…5f3a',
            detail:
              'The contents of this file changed after your last review. Confirm who updated it and re-export your lockfile.',
          },
        ],
      },
    ),
    makeStaticItem(
      'sample-theme',
      'assets/audio/menu_theme.ogg',
      'audio',
      'New file since stowaway-lock.json',
      'LOCK_CHANGED',
      'c11b0000000000000000000000009a04',
      {
        evidence: [
          {
            kind: 'lockfile',
            label: 'Not present in previous stowaway-lock.json',
            compareFrom: 'Missing',
            compareTo: 'c11b…9a04',
            detail:
              'This audio file was added after your saved baseline. Mark its origin so it is tracked on future scans.',
          },
        ],
      },
    ),
    // Paired sample shown near top of table (total paired: 24)
    makeStaticItem(
      'sample-hero',
      'assets/hero/idle.png',
      'image',
      'Paired: src/hero/idle.aseprite',
      'SOURCE_PAIRED',
      '44c20000000000000000000000007a1b',
      {
        pairedSourcePath: 'src/hero/idle.aseprite',
        evidence: [
          {
            kind: 'source_pair',
            label: 'Editable authoring file found',
            compareFrom: 'assets/hero/idle.png',
            compareTo: 'src/hero/idle.aseprite',
            detail:
              'Matched by basename in your project tree. A paired source file helps confirm provenance, though you can still override if needed.',
          },
        ],
      },
    ),
    // Unverified (9)
    makeStaticItem(
      'sample-crate',
      'assets/props/crate.png',
      'image',
      'No tag or source file',
      'UNVERIFIED',
      '9f18000000000000000000000000c6e1',
      {
        evidence: [
          {
            kind: 'info',
            label: 'Nothing flagged, nothing paired',
            detail:
              'No PNG AI chunks, C2PA credentials, or matching .aseprite/.kra/.psd/.blend source file were found. Unverified means unchecked, not confirmed human.',
          },
        ],
      },
    ),
    ...[
      'assets/props/barrel.png',
      'assets/props/torch.png',
      'assets/props/banner.png',
      'assets/ui/panel_bg.webp',
      'assets/ui/title_card.jpg',
      'assets/ui/minimap_frame.png',
      'assets/env/fog_overlay.webp',
      'assets/marketing/screenshot_01.jpg',
    ].map((path, idx) =>
      makeStaticItem(
        `sample-unv-${idx}`,
        path,
        'image',
        path.endsWith('.webp')
          ? 'WebP (no EXIF/XMP metadata)'
          : path.endsWith('.jpg')
            ? 'Stripped JPEG (no source pair)'
            : 'No tag or source file',
        'UNVERIFIED',
        `7a${idx}e000000000000000000000000${idx}b1c`,
        {
          evidence: [
            {
              kind: path.endsWith('.webp') || path.endsWith('.jpg') ? 'warning' : 'info',
              label: path.endsWith('.webp')
                ? 'Limited metadata in WebP export'
                : path.endsWith('.jpg')
                  ? 'Metadata stripped or missing in JPEG'
                  : 'No tag or paired source file',
              detail: path.endsWith('.webp')
                ? 'Re-saving to WebP often strips PNG text chunks and C2PA manifests. Confirm the asset origin manually.'
                : path.endsWith('.jpg')
                  ? 'JPEGs lose PNG metadata on export. Check whether an editable source file exists.'
                  : 'No embedded AI metadata or matching authoring file was found. Confirm its origin below.',
            },
          ],
        },
      ),
    ),
    // Remaining Paired (23 more -> 24 total)
    ...[
      ['assets/hero/run.png', 'src/hero/run.aseprite'],
      ['assets/hero/jump.png', 'src/hero/jump.aseprite'],
      ['assets/hero/attack.png', 'src/hero/attack.aseprite'],
      ['assets/hero/hurt.png', 'src/hero/hurt.aseprite'],
      ['assets/enemies/slime_idle.png', 'src/enemies/slime.aseprite'],
      ['assets/enemies/slime_hop.png', 'src/enemies/slime.aseprite'],
      ['assets/enemies/golem.png', 'src/enemies/golem.kra'],
      ['assets/enemies/bat.png', 'src/enemies/bat.aseprite'],
      ['assets/tiles/stone_floor.png', 'src/tiles/ruins.kra'],
      ['assets/tiles/stone_wall.png', 'src/tiles/ruins.kra'],
      ['assets/tiles/moss_edge.png', 'src/tiles/ruins.kra'],
      ['assets/tiles/pillar.png', 'src/tiles/ruins.kra'],
      ['assets/ui/health_bar.png', 'src/ui/hud.psd'],
      ['assets/ui/mana_orb.png', 'src/ui/hud.psd'],
      ['assets/ui/coin_icon.png', 'src/ui/hud.psd'],
      ['assets/ui/key_icon.png', 'src/ui/hud.psd'],
      ['assets/models/archway.glb', 'src/models/archway.blend'],
      ['assets/models/statue.glb', 'src/models/statue.blend'],
      ['assets/audio/hit.wav', 'src/audio/sfx.als'],
      ['assets/audio/coin.wav', 'src/audio/sfx.als'],
      ['assets/audio/door_open.wav', 'src/audio/sfx.als'],
      ['assets/audio/ruins_ambient.ogg', 'src/audio/ruins_ambient.als'],
      ['scripts/player_controller.gd', 'scripts/player_controller.gd'],
    ].map(([path, src], idx) =>
      makeStaticItem(
        `sample-paired-${idx}`,
        path,
        path.endsWith('.gd')
          ? 'code'
          : path.endsWith('.wav') || path.endsWith('.ogg')
            ? 'audio'
            : path.endsWith('.glb')
              ? 'model'
              : 'image',
        `Paired: ${src}`,
        'SOURCE_PAIRED',
        `5b${idx.toString(16).padStart(2, '0')}000000000000000000000000${idx.toString(16).padStart(2, '0')}9d`,
        {
          pairedSourcePath: src,
          evidence: [
            {
              kind: 'source_pair',
              label: 'Editable authoring file found',
              compareFrom: path,
              compareTo: src,
              detail: 'Matched automatically inside your project folder.',
            },
          ],
        },
      ),
    ),
    // Extra 4 non-flagged checked items so Total = 42 (3 + 2 + 9 + 24 + 4)
    ...[
      ['scripts/inventory.gd', 'code', 'No runtime AI imports', 'USER_DECLARED_HUMAN'],
      ['scripts/save_system.gd', 'code', 'No runtime AI imports', 'USER_DECLARED_HUMAN'],
      ['scripts/dialogue_ui.gd', 'code', 'No runtime AI imports', 'USER_DECLARED_HUMAN'],
      ['scripts/audio_bus.gd', 'code', 'No runtime AI imports', 'USER_DECLARED_HUMAN'],
    ].map(([path, kind, finding, status], idx) =>
      makeStaticItem(
        `sample-clean-${idx}`,
        path,
        kind as AssetKind,
        finding,
        status as AssetStatus,
        `3c${idx}f000000000000000000000000${idx}e2a`,
        {
          evidence: [
            {
              kind: 'info',
              label: 'Reviewed clean',
              detail: 'No generative AI SDK imports or API endpoints were matched in this script.',
            },
          ],
        },
      ),
    ),
  ];

  return {
    projectName: 'hollow-ruins',
    engineHint: 'godot',
    isSampleDemo: true,
    bytesUploaded: 0,
    items,
    coverage: {
      checked: {
        pngs: 18,
        c2pa: 18,
        iptc: 11,
        audio: 6,
        code: 8,
        scratchFolders: 2,
      },
      notVerified: {
        webpNoExif: 2,
        strippedJpg: 3,
        lackSourceFiles: 9,
      },
      warnings: [],
    },
  };
}

/**
 * Scans user-selected local files using `readPngMetadata` + SHA-256.
 * Never uploads raw bytes; relative POSIX paths only.
 */
export async function scanLocalFolderSession(
  projectName: string,
  entries: Array<{ relativePath: string; file: Blob }>,
): Promise<ScanSession> {
  const items: ScanItem[] = [];
  let pngs = 0;
  let webpNoExif = 0;
  let strippedJpg = 0;
  let audio = 0;
  let code = 0;
  const warnings: string[] = [];

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const rel = entry.relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (isIgnoredPath(rel)) continue;
    const lower = rel.toLowerCase();

    if (lower.endsWith('.png')) {
      pngs += 1;
      const [meta, sha256] = await Promise.all([readPngMetadata(entry.file), computeSha256(entry.file)]);
      warnings.push(...meta.warnings.map((w) => `${rel}: ${w}`));

      const evidence: FindingEvidence[] = [];
      for (const chunk of meta.textChunks) {
        evidence.push({
          kind: 'metadata',
          label: `PNG ${chunk.type} / ${chunk.keyword}`,
          location: chunk.languageTag ? `Language: ${chunk.languageTag}` : 'Embedded text chunk',
          snippet: prettyJsonIfPossible(chunk.text).slice(0, 4000),
        });
      }
      if (meta.hasCabx) {
        evidence.push({
          kind: 'metadata',
          label: 'C2PA / JUMBF caBX chunk detected',
          location: `${meta.cabxByteLength} bytes`,
          detail:
            'A C2PA container is present. Full cryptographic signature verification requires the @contentauth/c2pa-web module.',
        });
      }
      for (const warn of meta.warnings) {
        evidence.push({
          kind: 'warning',
          label: 'PNG parse warning',
          detail: warn,
        });
      }
      if (evidence.length === 0) {
        evidence.push({
          kind: 'info',
          label: 'No embedded PNG text chunks or caBX container found',
          detail: 'Unverified means no tag was found, not that the asset is confirmed human-made.',
        });
      }

      if (meta.aiHints.length > 0) {
        items.push({
          id: `local-${i}`,
          relativePath: rel,
          assetKind: 'image',
          finding: meta.aiHints.map((h) => `${h.tool} (${h.chunkType})`).join(', '),
          status: 'FLAGGED_METADATA',
          initialStatus: 'FLAGGED_METADATA',
          sha256,
          shortHash: formatShortHash(sha256),
          warnings: meta.warnings,
          evidence,
        });
      } else {
        items.push({
          id: `local-${i}`,
          relativePath: rel,
          assetKind: 'image',
          finding: meta.warnings.length > 0 ? meta.warnings[0] : 'No tag or source file',
          status: 'UNVERIFIED',
          initialStatus: 'UNVERIFIED',
          sha256,
          shortHash: formatShortHash(sha256),
          warnings: meta.warnings,
          evidence,
        });
      }
    } else if (lower.endsWith('.webp')) {
      webpNoExif += 1;
      const sha256 = await computeSha256(entry.file);
      items.push({
        id: `local-${i}`,
        relativePath: rel,
        assetKind: 'image',
        finding: 'WebP (EXIF/XMP scanner not yet wired)',
        status: 'UNVERIFIED',
        initialStatus: 'UNVERIFIED',
        sha256,
        shortHash: formatShortHash(sha256),
        evidence: [
          {
            kind: 'warning',
            label: 'WebP metadata not inspected yet',
            detail: 'Connect the exifr module to inspect EXIF/XMP tags inside WebP exports.',
          },
        ],
      });
    } else if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
      strippedJpg += 1;
      const sha256 = await computeSha256(entry.file);
      items.push({
        id: `local-${i}`,
        relativePath: rel,
        assetKind: 'image',
        finding: 'JPEG (IPTC/XMP scanner not yet wired)',
        status: 'UNVERIFIED',
        initialStatus: 'UNVERIFIED',
        sha256,
        shortHash: formatShortHash(sha256),
        evidence: [
          {
            kind: 'warning',
            label: 'JPEG metadata not inspected yet',
            detail: 'Connect the exifr module to check IPTC trainedAlgorithmicMedia tags.',
          },
        ],
      });
    } else if (/\.(ogg|wav|mp3|flac)$/.test(lower)) {
      audio += 1;
      const sha256 = await computeSha256(entry.file);
      items.push({
        id: `local-${i}`,
        relativePath: rel,
        assetKind: 'audio',
        finding: 'Audio tag scanner not yet wired',
        status: 'UNVERIFIED',
        initialStatus: 'UNVERIFIED',
        sha256,
        shortHash: formatShortHash(sha256),
        evidence: [
          {
            kind: 'warning',
            label: 'Audio metadata not inspected yet',
            detail: 'Connect music-metadata (parseBlob) to read embedded audio tags locally.',
          },
        ],
      });
    } else if (/\.(gd|cs|ts|js|py|cpp|h)$/.test(lower)) {
      code += 1;
      const sha256 = await computeSha256(entry.file);
      items.push({
        id: `local-${i}`,
        relativePath: rel,
        assetKind: 'code',
        finding: 'Runtime AI code scanner not yet wired',
        status: 'UNVERIFIED',
        initialStatus: 'UNVERIFIED',
        sha256,
        shortHash: formatShortHash(sha256),
        evidence: [
          {
            kind: 'warning',
            label: 'Source code not scanned yet',
            detail: 'Connect the runtime AI code module to check for live LLM/TTS SDK imports.',
          },
        ],
      });
    } else if (lower.endsWith('.zip')) {
      warnings.push(`${rel}: ZIP extraction pending bounded fflate reader`);
      items.push({
        id: `local-${i}`,
        relativePath: rel,
        assetKind: 'other',
        finding: 'ZIP archive not extracted yet',
        status: 'UNVERIFIED',
        initialStatus: 'UNVERIFIED',
        sha256: null,
        shortHash: '-',
        evidence: [
          {
            kind: 'warning',
            label: 'Archive contents not extracted',
            detail: 'Connect the bounded fflate reader (>= 0.8.4) to inspect files inside .zip archives.',
          },
        ],
      });
    }
  }

  return {
    projectName,
    engineHint: entries.some((e) => e.relativePath.endsWith('project.godot')) ? 'godot' : 'other',
    isSampleDemo: false,
    bytesUploaded: 0,
    items,
    coverage: {
      checked: {
        pngs,
        c2pa: 0,
        iptc: 0,
        audio,
        code,
        scratchFolders: 0,
      },
      notVerified: {
        webpNoExif,
        strippedJpg,
        lackSourceFiles: items.filter((it) => it.status === 'UNVERIFIED').length,
      },
      warnings,
    },
  };
}

export function exportLockfileJson(session: ScanSession): string {
  const payload = {
    schemaVersion: 1,
    tool: 'stowaway',
    projectName: session.projectName,
    generatedAt: new Date().toISOString(),
    assets: session.items.map((item) => ({
      path: item.relativePath,
      sha256: item.sha256,
      status: item.status,
      declaredOrigin: item.declaredOrigin ?? null,
      note: item.overrideNote || null,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function buildDisclosureDraft(session: ScanSession): {
  preGenerated: string;
  liveGenerated: string;
  note: string;
} {
  const flaggedMeta = session.items.filter((i) => i.status === 'FLAGGED_METADATA').length;
  const flaggedPlaceholder = session.items.filter((i) => i.status === 'FLAGGED_PLACEHOLDER').length;
  const runtimeAi = session.items.filter((i) => i.status === 'FLAGGED_RUNTIME_AI').length;
  const declaredAi = session.items.filter((i) => i.status === 'USER_DECLARED_AI').length;
  const unverified = session.items.filter((i) => i.status === 'UNVERIFIED').length;

  const preGenParts: string[] = [];
  if (flaggedMeta > 0) {
    preGenParts.push(
      `${flaggedMeta} asset(s) contain embedded AI generation metadata (review whether shipped or replace before release)`,
    );
  }
  if (flaggedPlaceholder > 0) {
    preGenParts.push(
      `${flaggedPlaceholder} asset(s) match scratch/placeholder AI drafts and should be replaced or disclosed`,
    );
  }
  if (declaredAi > 0) {
    preGenParts.push(`${declaredAi} asset(s) explicitly declared as AI-generated or AI-edited`);
  }

  const preGenerated =
    preGenParts.length > 0
      ? `Pre-Generated Content (editable draft): ${preGenParts.join('; ')}.${unverified > 0 ? ` Note: ${unverified} asset(s) remain UNVERIFIED and must be reviewed before submitting to Steamworks.` : ''}`
      : `Pre-Generated Content (editable draft): No embedded AI metadata or placeholder matches were detected in the scanned files.${unverified > 0 ? ` However, ${unverified} asset(s) remain UNVERIFIED and require manual confirmation.` : ''}`;

  const liveGenerated =
    runtimeAi > 0
      ? `Live-Generated Content (editable draft): ${runtimeAi} code file(s) reference a runtime generative AI SDK or endpoint. If shipped, disclose what content is generated at runtime, describe guardrails preventing illegal content, and confirm compliance with Steam payment rules.`
      : 'Live-Generated Content (editable draft): No runtime generative AI SDK imports or endpoints were flagged in this scan.';

  return {
    preGenerated,
    liveGenerated,
    note: 'Deterministic local draft (not legal advice). Connect AWS Amplify Gen 3 + Amazon Bedrock to generate polished Steamworks wording from this structured summary.',
  };
}
