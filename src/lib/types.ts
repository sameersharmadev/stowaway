export type AssetStatus =
  | 'FLAGGED_METADATA'
  | 'FLAGGED_PLACEHOLDER'
  | 'FLAGGED_RUNTIME_AI'
  | 'HINT_CONTEXT_PATH'
  | 'LOCK_CHANGED'
  | 'SOURCE_PAIRED'
  | 'UNVERIFIED'
  | 'USER_DECLARED_HUMAN'
  | 'USER_DECLARED_AI'
  | 'DISMISSED_EXEMPT';

export type DeclaredOrigin = 'human' | 'ai-gen' | 'ai-edited' | 'third-party' | 'exempt';

export type AssetKind = 'image' | 'audio' | 'code' | 'model' | 'other';

export type EvidenceKind =
  | 'metadata'
  | 'code'
  | 'placeholder'
  | 'lockfile'
  | 'source_pair'
  | 'warning'
  | 'info';

export interface FindingEvidence {
  kind: EvidenceKind;
  label: string;
  location?: string;
  snippet?: string;
  detail?: string;
  compareFrom?: string;
  compareTo?: string;
}

export interface ScanItem {
  id: string;
  relativePath: string;
  assetKind: AssetKind;
  finding: string;
  status: AssetStatus;
  initialStatus: AssetStatus;
  sha256: string | null;
  shortHash: string;
  pairedSourcePath?: string | null;
  declaredOrigin?: DeclaredOrigin | null;
  overrideNote?: string;
  warnings?: string[];
  evidence?: FindingEvidence[];
  isSample?: boolean;
}

export interface CoverageStats {
  checked: {
    pngs: number;
    c2pa: number;
    iptc: number;
    audio: number;
    code: number;
    scratchFolders: number;
  };
  notVerified: {
    webpNoExif: number;
    strippedJpg: number;
    lackSourceFiles: number;
  };
  warnings: string[];
}

export interface ScanSession {
  projectName: string;
  engineHint: 'godot' | 'unity' | 'other';
  isSampleDemo: boolean;
  bytesUploaded: 0;
  items: ScanItem[];
  coverage: CoverageStats;
}

export const NEEDS_REVIEW_STATUSES = new Set<AssetStatus>([
  'FLAGGED_METADATA',
  'FLAGGED_PLACEHOLDER',
  'FLAGGED_RUNTIME_AI',
  'HINT_CONTEXT_PATH',
  'LOCK_CHANGED',
  'UNVERIFIED',
]);

export const FLAGGED_STATUSES = new Set<AssetStatus>([
  'FLAGGED_METADATA',
  'FLAGGED_PLACEHOLDER',
  'FLAGGED_RUNTIME_AI',
]);

export function formatShortHash(sha256: string | null): string {
  if (!sha256) return '-';
  if (sha256.length <= 10) return sha256;
  return `${sha256.slice(0, 4)}…${sha256.slice(-4)}`;
}

export function getStatusLabel(status: AssetStatus): string {
  switch (status) {
    case 'FLAGGED_METADATA':
      return 'AI metadata';
    case 'FLAGGED_PLACEHOLDER':
      return 'Placeholder match';
    case 'FLAGGED_RUNTIME_AI':
      return 'Runtime AI code';
    case 'HINT_CONTEXT_PATH':
      return 'Context hint';
    case 'LOCK_CHANGED':
      return 'Changed';
    case 'SOURCE_PAIRED':
      return 'Source paired';
    case 'UNVERIFIED':
      return 'Unverified';
    case 'USER_DECLARED_HUMAN':
      return 'Declared human';
    case 'USER_DECLARED_AI':
      return 'Declared AI';
    case 'DISMISSED_EXEMPT':
      return 'Exempt';
  }
}

export function isNeedsReview(status: AssetStatus): boolean {
  return NEEDS_REVIEW_STATUSES.has(status);
}

export function isFlagged(status: AssetStatus): boolean {
  return FLAGGED_STATUSES.has(status);
}
