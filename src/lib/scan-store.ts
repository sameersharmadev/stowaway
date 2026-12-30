import { buildDisclosureDraft, buildSampleHollowRuinsSession } from './scan-session.ts';
import {
  isFlagged,
  isNeedsReview,
  type AssetStatus,
  type CoverageStats,
  type DeclaredOrigin,
  type ScanSession,
} from './types.ts';

const STORAGE_KEY = 'stowaway:scans:v1';

export interface DisclosureState {
  preGenerated: string;
  liveGenerated: string;
  storeBlurb: string;
  updatedAt: string;
}

export interface StoredScanRecord {
  id: string;
  slug: string;
  session: ScanSession;
  disclosure: DisclosureState;
  updatedAt: string;
}

export interface PublicLabelSnapshot {
  slug: string;
  projectTitle: string;
  engineHint: 'godot' | 'unity' | 'other';
  publishedAt: string;
  isDraftPreview: boolean;
  counts: {
    total: number;
    reviewed: number;
    needsReview: number;
    flagged: number;
    flaggedInitial: number;
    flaggedResolved: number;
    declaredHuman: number;
    declaredAi: number;
    preGenAi: number;
    liveGenAi: number;
    sourcePaired: number;
    exempt: number;
    unverified: number;
  };
  coverage: {
    checked: CoverageStats['checked'];
    notVerified: CoverageStats['notVerified'];
    warningsCount: number;
  };
  disclosure: {
    preGenerated: string;
    liveGenerated: string;
    storeBlurb: string;
  };
}

export function slugifyProjectName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'untitled-project';
}

export function formatProjectTitle(slugOrName: string): string {
  if (slugOrName === 'hollow-ruins') return 'Hollow Ruins';
  return slugOrName
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function buildDefaultDisclosure(session: ScanSession): DisclosureState {
  const draft = buildDisclosureDraft(session);
  const preGenCount = session.items.filter(
    (i) =>
      i.status === 'FLAGGED_METADATA' ||
      i.status === 'FLAGGED_PLACEHOLDER' ||
      (i.status === 'USER_DECLARED_AI' && i.initialStatus !== 'FLAGGED_RUNTIME_AI'),
  ).length;
  const liveCount = session.items.filter(
    (i) =>
      i.status === 'FLAGGED_RUNTIME_AI' ||
      (i.status === 'USER_DECLARED_AI' && i.initialStatus === 'FLAGGED_RUNTIME_AI'),
  ).length;
  const unverified = session.items.filter((i) => i.status === 'UNVERIFIED').length;

  const storeBlurb =
    session.isSampleDemo
      ? 'We audited 42 project files locally with Stowaway before release. Two pre-generated AI assets (a UI icon and an early prop draft) and one live NPC dialogue integration with content guardrails are disclosed below. Nine files lacked metadata or source pairs and remain marked unverified.'
      : preGenCount > 0 || liveCount > 0
        ? `We audited ${session.items.length} project files locally with Stowaway before launch. ${preGenCount} pre-generated AI item(s) and ${liveCount} live-generated AI integration(s) were noted for disclosure, and ${unverified} file(s) remain unverified.`
        : `We audited ${session.items.length} project files locally with Stowaway before launch. No embedded AI tags or runtime AI SDK calls were flagged in the scanned files (${unverified} file(s) remain unverified).`;

  return {
    preGenerated: session.isSampleDemo
      ? 'Two pre-generated AI assets were detected during our local scan: 1 ComfyUI UI icon (assets/ui/potion.png) and 1 placeholder prop matching concept_ai/ruin_draft.png. Both will be replaced with final human art or declared before launch.'
      : draft.preGenerated,
    liveGenerated: session.isSampleDemo
      ? 'One script (scripts/npc_ai.gd) calls an external LLM API for runtime NPC dialogue. Before shipping, describe how players interact with it and what guardrails block illegal or harmful output, plus confirm payment rules if applicable.'
      : draft.liveGenerated,
    storeBlurb,
    updatedAt: new Date().toISOString(),
  };
}

function readAllRecords(): Record<string, StoredScanRecord> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, StoredScanRecord>;
  } catch {
    return {};
  }
}

function writeAllRecords(records: Record<string, StoredScanRecord>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore quota errors in restricted browsers
  }
}

export function listSavedScans(): StoredScanRecord[] {
  const records = Object.values(readAllRecords());
  return records.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function saveScanSession(session: ScanSession, customId?: string): StoredScanRecord {
  const id = slugifyProjectName(customId ?? session.projectName);
  const records = readAllRecords();
  const existing = records[id];
  const record: StoredScanRecord = {
    id,
    slug: id,
    session,
    disclosure: existing?.disclosure ?? buildDefaultDisclosure(session),
    updatedAt: new Date().toISOString(),
  };
  records[id] = record;
  writeAllRecords(records);
  return record;
}

export function loadScanRecord(id: string): StoredScanRecord | null {
  const records = readAllRecords();
  return records[id] ?? null;
}

export async function loadOrCreateScanRecord(id: string): Promise<StoredScanRecord | null> {
  const existing = loadScanRecord(id);
  if (existing) return existing;
  if (id === 'hollow-ruins') {
    const sample = await buildSampleHollowRuinsSession();
    return saveScanSession(sample, 'hollow-ruins');
  }
  return null;
}

export function updateStoredScanItem(
  id: string,
  itemId: string,
  status: AssetStatus,
  declaredOrigin: DeclaredOrigin | null,
  note: string,
): StoredScanRecord | null {
  const records = readAllRecords();
  const current = records[id];
  if (!current) return null;

  const updatedSession: ScanSession = {
    ...current.session,
    items: current.session.items.map((item) =>
      item.id === itemId
        ? { ...item, status, declaredOrigin, overrideNote: note }
        : item,
    ),
  };

  const next: StoredScanRecord = {
    ...current,
    session: updatedSession,
    updatedAt: new Date().toISOString(),
  };
  records[id] = next;
  writeAllRecords(records);
  return next;
}

export function updateStoredDisclosure(
  id: string,
  disclosure: Omit<DisclosureState, 'updatedAt'>,
): StoredScanRecord | null {
  const records = readAllRecords();
  const current = records[id];
  if (!current) return null;

  const next: StoredScanRecord = {
    ...current,
    disclosure: {
      ...disclosure,
      updatedAt: new Date().toISOString(),
    },
    updatedAt: new Date().toISOString(),
  };
  records[id] = next;
  writeAllRecords(records);
  return next;
}

/**
 * Produces a sanitised public Asset Summary snapshot.
 * Zero private file paths, zero scratch asset names, zero owner_id.
 */
export function buildPublicLabelSnapshot(record: StoredScanRecord): PublicLabelSnapshot {
  const { session, disclosure, slug, updatedAt } = record;
  let needsReview = 0;
  let flagged = 0;
  let flaggedInitial = 0;
  let flaggedResolved = 0;
  let declaredHuman = 0;
  let declaredAi = 0;
  let preGenAi = 0;
  let liveGenAi = 0;
  let sourcePaired = 0;
  let exempt = 0;
  let unverified = 0;

  for (const item of session.items) {
    if (isNeedsReview(item.status)) needsReview += 1;
    if (isFlagged(item.status)) flagged += 1;
    if (isFlagged(item.initialStatus)) {
      flaggedInitial += 1;
      if (!isFlagged(item.status)) flaggedResolved += 1;
    }
    if (item.status === 'USER_DECLARED_HUMAN') declaredHuman += 1;
    if (item.status === 'USER_DECLARED_AI') declaredAi += 1;
    if (item.status === 'SOURCE_PAIRED') sourcePaired += 1;
    if (item.status === 'DISMISSED_EXEMPT') exempt += 1;
    if (item.status === 'UNVERIFIED') unverified += 1;

    if (
      item.status === 'FLAGGED_METADATA' ||
      item.status === 'FLAGGED_PLACEHOLDER' ||
      (item.status === 'USER_DECLARED_AI' && item.initialStatus !== 'FLAGGED_RUNTIME_AI')
    ) {
      preGenAi += 1;
    }
    if (
      item.status === 'FLAGGED_RUNTIME_AI' ||
      (item.status === 'USER_DECLARED_AI' && item.initialStatus === 'FLAGGED_RUNTIME_AI')
    ) {
      liveGenAi += 1;
    }
  }

  const total = session.items.length;
  const lackSourceFiles = session.isSampleDemo
    ? Math.max(session.coverage.notVerified.lackSourceFiles, unverified)
    : unverified;

  return {
    slug,
    projectTitle: formatProjectTitle(session.projectName),
    engineHint: session.engineHint,
    publishedAt: updatedAt,
    isDraftPreview: true,
    counts: {
      total,
      reviewed: Math.max(0, total - needsReview),
      needsReview,
      flagged,
      flaggedInitial,
      flaggedResolved,
      declaredHuman,
      declaredAi,
      preGenAi,
      liveGenAi,
      sourcePaired,
      exempt,
      unverified,
    },
    coverage: {
      checked: { ...session.coverage.checked },
      notVerified: {
        webpNoExif: session.coverage.notVerified.webpNoExif,
        strippedJpg: session.coverage.notVerified.strippedJpg,
        lackSourceFiles,
      },
      warningsCount: session.coverage.warnings.length,
    },
    disclosure: {
      preGenerated: disclosure.preGenerated,
      liveGenerated: disclosure.liveGenerated,
      storeBlurb: disclosure.storeBlurb,
    },
  };
}

export function buildLabelMarkdown(label: PublicLabelSnapshot): string {
  const lines = [
    `## Asset Summary: ${label.projectTitle}`,
    '',
    `- **Files scanned:** ${label.counts.total}`,
    `- **Source paired:** ${label.counts.sourcePaired}`,
    `- **Marked human:** ${label.counts.declaredHuman}`,
    `- **Pre-generated AI:** ${label.counts.preGenAi}`,
    `- **Live-generated AI:** ${label.counts.liveGenAi}`,
    `- **Unverified:** ${label.counts.unverified}`,
    `- **Flagged items resolved:** ${label.counts.flaggedResolved} of ${label.counts.flaggedInitial}`,
    '',
    '### Developer disclosure',
    label.disclosure.storeBlurb,
    '',
    '_No private paths or game files stored. Self-declared summary, not legal certification._',
  ];
  return lines.join('\n');
}
