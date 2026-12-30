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
    declaredHuman: number;
    declaredAi: number;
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

export function buildDefaultDisclosure(session: ScanSession): DisclosureState {
  const draft = buildDisclosureDraft(session);
  const flagged = session.items.filter((i) => isFlagged(i.status)).length;
  const declaredAi = session.items.filter((i) => i.status === 'USER_DECLARED_AI').length;
  const unverified = session.items.filter((i) => i.status === 'UNVERIFIED').length;

  const storeBlurb =
    declaredAi > 0 || flagged > 0
      ? `We audited ${session.items.length} project files locally with Stowaway before launch. See our Pre-Generated and Live-Generated disclosures below for what was reviewed (${unverified} file(s) still marked unverified).`
      : `We audited ${session.items.length} project files locally with Stowaway before launch. No embedded AI tags or runtime AI SDK calls were flagged in the scanned files (${unverified} file(s) still marked unverified).`;

  return {
    preGenerated: draft.preGenerated,
    liveGenerated: draft.liveGenerated,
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
 * Produces a sanitised public Asset Ingredient Label snapshot.
 * Zero private file paths, zero scratch asset names, zero owner_id.
 */
export function buildPublicLabelSnapshot(record: StoredScanRecord): PublicLabelSnapshot {
  const { session, disclosure, slug, updatedAt } = record;
  let needsReview = 0;
  let flagged = 0;
  let declaredHuman = 0;
  let declaredAi = 0;
  let sourcePaired = 0;
  let exempt = 0;
  let unverified = 0;

  for (const item of session.items) {
    if (isNeedsReview(item.status)) needsReview += 1;
    if (isFlagged(item.status)) flagged += 1;
    if (item.status === 'USER_DECLARED_HUMAN') declaredHuman += 1;
    if (item.status === 'USER_DECLARED_AI') declaredAi += 1;
    if (item.status === 'SOURCE_PAIRED') sourcePaired += 1;
    if (item.status === 'DISMISSED_EXEMPT') exempt += 1;
    if (item.status === 'UNVERIFIED') unverified += 1;
  }

  const total = session.items.length;
  const lackSourceFiles = session.isSampleDemo
    ? Math.max(session.coverage.notVerified.lackSourceFiles, unverified)
    : unverified;

  return {
    slug,
    projectTitle: session.projectName,
    engineHint: session.engineHint,
    publishedAt: updatedAt,
    isDraftPreview: true,
    counts: {
      total,
      reviewed: Math.max(0, total - needsReview),
      needsReview,
      flagged,
      declaredHuman,
      declaredAi,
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
    `## AI Asset Summary: ${label.projectTitle}`,
    '',
    `- **Assets scanned:** ${label.counts.total}`,
    `- **Reviewed:** ${label.counts.reviewed} of ${label.counts.total}`,
    `- **Source paired:** ${label.counts.sourcePaired}`,
    `- **Declared human:** ${label.counts.declaredHuman}`,
    `- **Declared AI:** ${label.counts.declaredAi}`,
    `- **Unverified:** ${label.counts.unverified} (unchecked, not confirmed human)`,
    '',
    '### Pre-Generated Content',
    label.disclosure.preGenerated,
    '',
    '### Live-Generated Content',
    label.disclosure.liveGenerated,
    '',
    '_Generated locally with Stowaway. Editable summary, not legal advice._',
  ];
  return lines.join('\n');
}
