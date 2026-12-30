'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileAudio,
  FileCode2,
  FileImage,
  FileText,
  Folder,
  FolderOpen,
  FolderTree,
  GitCompareArrows,
  Info,
  Link2,
  List,
  Scan,
  Search,
} from 'lucide-react';
import { exportLockfileJson } from '../lib/scan-session.ts';
import {
  getStatusLabel,
  isFlagged,
  isNeedsReview,
  type AssetKind,
  type AssetStatus,
  type DeclaredOrigin,
  type FindingEvidence,
  type ScanItem,
  type ScanSession,
} from '../lib/types.ts';

type FilterTab = 'needs-review' | 'flagged' | 'unverified' | 'changed' | 'paired' | 'all';
type ViewMode = 'list' | 'tree';

interface TreeFolderNode {
  path: string;
  name: string;
  folders: TreeFolderNode[];
  files: ScanItem[];
  totalCount: number;
  flaggedCount: number;
  needsReviewCount: number;
}

function buildFileTree(items: ScanItem[]): TreeFolderNode {
  interface MutableNode {
    path: string;
    name: string;
    folderMap: Map<string, MutableNode>;
    files: ScanItem[];
  }

  const root: MutableNode = {
    path: '',
    name: '',
    folderMap: new Map(),
    files: [],
  };

  for (const item of items) {
    const parts = item.relativePath.split('/').filter(Boolean);
    let current = root;
    let builtPath = '';
    for (let i = 0; i < parts.length - 1; i += 1) {
      const part = parts[i];
      builtPath = builtPath ? `${builtPath}/${part}` : part;
      let next = current.folderMap.get(part);
      if (!next) {
        next = { path: builtPath, name: part, folderMap: new Map(), files: [] };
        current.folderMap.set(part, next);
      }
      current = next;
    }
    current.files.push(item);
  }

  function finalize(node: MutableNode): TreeFolderNode {
    const folders = Array.from(node.folderMap.values())
      .map(finalize)
      .sort((a, b) => a.name.localeCompare(b.name));
    const files = [...node.files].sort((a, b) => a.relativePath.localeCompare(b.relativePath));

    let totalCount = files.length;
    let flaggedCount = files.filter((f) => isFlagged(f.status)).length;
    let needsReviewCount = files.filter((f) => isNeedsReview(f.status)).length;

    for (const child of folders) {
      totalCount += child.totalCount;
      flaggedCount += child.flaggedCount;
      needsReviewCount += child.needsReviewCount;
    }

    return {
      path: node.path,
      name: node.name,
      folders,
      files,
      totalCount,
      flaggedCount,
      needsReviewCount,
    };
  }

  return finalize(root);
}

function collectFolderPaths(node: TreeFolderNode, acc: string[] = []): string[] {
  for (const child of node.folders) {
    acc.push(child.path);
    collectFolderPaths(child, acc);
  }
  return acc;
}

function getFileName(relativePath: string): string {
  const parts = relativePath.split('/');
  return parts[parts.length - 1] || relativePath;
}

interface TriageWorkspaceProps {
  session: ScanSession;
  scanId?: string;
  labelSlug?: string;
  onUpdateItem: (itemId: string, status: AssetStatus, declaredOrigin: DeclaredOrigin | null, note: string) => void;
  onBackHome: () => void;
}

function AssetIcon({ kind }: { kind: AssetKind }) {
  const cls = 'h-4 w-4 shrink-0 text-[#737373]';
  switch (kind) {
    case 'code':
      return <FileCode2 className={cls} strokeWidth={1.7} />;
    case 'audio':
      return <FileAudio className={cls} strokeWidth={1.7} />;
    case 'image':
      return <FileImage className={cls} strokeWidth={1.7} />;
    default:
      return <FileText className={cls} strokeWidth={1.7} />;
  }
}

function StatusPill({ status }: { status: AssetStatus }) {
  const styleMap: Record<AssetStatus, string> = {
    FLAGGED_METADATA: 'bg-[#fee2e2] text-[#b91c1c]',
    FLAGGED_PLACEHOLDER: 'bg-[#fee2e2] text-[#b91c1c]',
    FLAGGED_RUNTIME_AI: 'bg-[#fee2e2] text-[#b91c1c]',
    HINT_CONTEXT_PATH: 'bg-[#fef3c7] text-[#92400e]',
    LOCK_CHANGED: 'bg-[#ffedd5] text-[#9a3412]',
    SOURCE_PAIRED: 'bg-[#e6f4f3] text-[#0f766e]',
    UNVERIFIED: 'bg-[#f3f4f6] text-[#4b5563]',
    USER_DECLARED_HUMAN: 'bg-[#dcfce7] text-[#166534]',
    USER_DECLARED_AI: 'bg-[#fef3c7] text-[#92400e]',
    DISMISSED_EXEMPT: 'bg-[#f3f4f6] text-[#6b7280]',
  };

  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-md px-2.5 py-0.5 text-[11.5px] font-medium ${styleMap[status]}`}
    >
      {getStatusLabel(status)}
    </span>
  );
}

function EvidenceCard({
  entry,
  onCopySnippet,
  copied,
}: {
  entry: FindingEvidence;
  onCopySnippet: () => void;
  copied: boolean;
}) {
  const toneStyles: Record<FindingEvidence['kind'], { border: string; icon: React.ReactNode }> = {
    metadata: {
      border: 'border-[#fecaca] bg-white',
      icon: <FileImage className="h-3.5 w-3.5 text-[#b91c1c]" />,
    },
    code: {
      border: 'border-[#fecaca] bg-white',
      icon: <FileCode2 className="h-3.5 w-3.5 text-[#b91c1c]" />,
    },
    placeholder: {
      border: 'border-[#fecaca] bg-white',
      icon: <GitCompareArrows className="h-3.5 w-3.5 text-[#b91c1c]" />,
    },
    lockfile: {
      border: 'border-[#fed7aa] bg-white',
      icon: <GitCompareArrows className="h-3.5 w-3.5 text-[#9a3412]" />,
    },
    source_pair: {
      border: 'border-[#99f6e4] bg-white',
      icon: <Link2 className="h-3.5 w-3.5 text-[#0f766e]" />,
    },
    warning: {
      border: 'border-[#fde68a] bg-[#fffbeb]',
      icon: <AlertTriangle className="h-3.5 w-3.5 text-[#92400e]" />,
    },
    info: {
      border: 'border-[var(--border-subtle)] bg-white',
      icon: <Info className="h-3.5 w-3.5 text-[#525252]" />,
    },
  };

  const tone = toneStyles[entry.kind];

  return (
    <div className={`rounded-lg border p-3.5 ${tone.border}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[var(--text-primary)]">
          {tone.icon}
          <span>{entry.label}</span>
          {entry.location && (
            <span className="rounded bg-[#f1f1ee] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[#525252]">
              {entry.location}
            </span>
          )}
        </div>

        {entry.snippet && (
          <button
            type="button"
            onClick={onCopySnippet}
            className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-white px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-neutral-50"
          >
            {copied ? <Check className="h-3 w-3 text-[#0f766e]" /> : <Copy className="h-3 w-3" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        )}
      </div>

      {entry.compareFrom && entry.compareTo && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[12px]">
          <code className="rounded bg-[#f4f4f1] px-2 py-1 font-mono text-[11.5px] text-[var(--text-primary)]">
            {entry.compareFrom}
          </code>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#9ca3af]" />
          <code
            className={`rounded px-2 py-1 font-mono text-[11.5px] ${
              entry.kind === 'placeholder'
                ? 'bg-[#fee2e2] text-[#991b1b]'
                : entry.kind === 'lockfile'
                  ? 'bg-[#ffedd5] text-[#9a3412]'
                  : 'bg-[#e6f4f3] text-[#0f766e]'
            }`}
          >
            {entry.compareTo}
          </code>
        </div>
      )}

      {entry.snippet && (
        <pre className="mt-2.5 max-h-52 overflow-auto rounded-md border border-[var(--border-subtle)] bg-[#f7f7f4] p-3 font-mono text-[11.5px] leading-[1.55] text-[#262626]">
          {entry.snippet}
        </pre>
      )}

      {entry.detail && (
        <p className="mt-2 text-[12px] leading-[1.5] text-[var(--text-secondary)]">
          {entry.detail}
        </p>
      )}
    </div>
  );
}

function getSuggestedFix(item: ScanItem): string {
  switch (item.status) {
    case 'FLAGGED_METADATA':
      return 'Replace with a clean export inside your engine, or mark it AI-generated so it appears in your Steam Pre-Generated disclosure.';
    case 'FLAGGED_PLACEHOLDER':
      return 'Delete or swap this placeholder inside Godot/Unity so scene references stay intact, then re-scan. Or mark it AI-generated if you plan to ship it.';
    case 'FLAGGED_RUNTIME_AI':
      return 'Remove the unused SDK/endpoint in your code editor, or keep it and document your guardrails under Live-Generated Content in the disclosure draft.';
    case 'LOCK_CHANGED':
      return 'Confirm what changed since your last stowaway-lock.json, mark the asset origin, and re-export the lockfile.';
    case 'HINT_CONTEXT_PATH':
      return 'Check whether this file came from an AI draft folder. Rename, replace, or declare its origin below.';
    case 'SOURCE_PAIRED':
      return 'No action required unless the editable source file itself used generative AI.';
    case 'UNVERIFIED':
      return 'Check the file origin manually and mark it Human-made, AI-generated, or Exempt so it is tracked in stowaway-lock.json.';
    case 'USER_DECLARED_HUMAN':
    case 'USER_DECLARED_AI':
    case 'DISMISSED_EXEMPT':
      return 'Decision recorded locally. Re-export stowaway-lock.json to save this choice in Git.';
  }
}

function ExpandedFindingsPanel({
  item,
  copiedKey,
  onCopy,
  onUpdateItem,
}: {
  item: ScanItem;
  copiedKey: string | null;
  onCopy: (key: string, text: string) => void;
  onUpdateItem: (itemId: string, status: AssetStatus, declaredOrigin: DeclaredOrigin | null, note: string) => void;
}) {
  const evidenceList: FindingEvidence[] =
    item.evidence && item.evidence.length > 0
      ? item.evidence
      : [
          {
            kind: 'info',
            label: item.finding,
            detail: 'No additional snippet was recorded for this file.',
          },
        ];

  return (
    <div className="bg-[#f9f9f6] px-5 pb-4 pt-3.5 shadow-[inset_3px_0_0_#147a74]">
      {/* Metadata header row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            <span>Findings</span>
            <span className="rounded-full bg-[#e9e9e4] px-1.5 py-0.5 font-mono text-[10.5px] normal-case text-[#525252]">
              {evidenceList.length}
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCopy(`path-${item.id}`, item.relativePath);
            }}
            className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-white px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-neutral-50"
            title={`Copy ${item.relativePath}`}
          >
            {copiedKey === `path-${item.id}` ? (
              <Check className="h-3 w-3 text-[#0f766e]" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            {copiedKey === `path-${item.id}` ? 'Path copied' : 'Copy path'}
          </button>
        </div>

        {item.sha256 && (
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <span>SHA-256:</span>
            <code className="max-w-[200px] truncate rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-[#404040] ring-1 ring-[var(--border-subtle)] sm:max-w-none">
              {item.sha256}
            </code>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCopy(`hash-${item.id}`, item.sha256!);
              }}
              className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--text-secondary)] hover:bg-neutral-50"
            >
              {copiedKey === `hash-${item.id}` ? (
                <Check className="h-3 w-3 text-[#0f766e]" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              {copiedKey === `hash-${item.id}` ? 'Copied' : 'Copy'}
            </button>
          </div>
        )}
      </div>

      {/* Evidence cards */}
      <div className="mt-2.5 space-y-2.5">
        {evidenceList.map((entry, idx) => (
          <EvidenceCard
            key={`${item.id}-ev-${idx}`}
            entry={entry}
            copied={copiedKey === `ev-${item.id}-${idx}`}
            onCopySnippet={() => {
              if (entry.snippet) {
                onCopy(`ev-${item.id}-${idx}`, entry.snippet);
              }
            }}
          />
        ))}
      </div>

      {/* Suggested fix */}
      <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-[#dbeae8] bg-[#f2f8f7] px-3 py-2 text-[12px] leading-[1.45] text-[#115e59]">
        <span className="shrink-0 font-semibold">Suggested fix:</span>
        <span>{getSuggestedFix(item)}</span>
      </div>

      {/* Triage action bar */}
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11.5px] font-medium text-[var(--text-muted)]">Mark as:</span>
          <button
            type="button"
            onClick={() =>
              onUpdateItem(item.id, 'USER_DECLARED_HUMAN', 'human', item.overrideNote ?? '')
            }
            className={`rounded-md border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
              item.status === 'USER_DECLARED_HUMAN'
                ? 'border-[#16a34a] bg-[#dcfce7] text-[#14532d] ring-1 ring-[#16a34a]'
                : 'border-[#bbf7d0] bg-[#f0fdf4] text-[#166534] hover:bg-[#dcfce7]'
            }`}
          >
            Human-made
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateItem(item.id, 'USER_DECLARED_AI', 'ai-gen', item.overrideNote ?? '')
            }
            className={`rounded-md border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
              item.status === 'USER_DECLARED_AI'
                ? 'border-[#d97706] bg-[#fef3c7] text-[#78350f] ring-1 ring-[#d97706]'
                : 'border-[#fde68a] bg-[#fffbeb] text-[#92400e] hover:bg-[#fef3c7]'
            }`}
          >
            AI-generated
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateItem(item.id, 'DISMISSED_EXEMPT', 'exempt', item.overrideNote ?? '')
            }
            className={`rounded-md border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
              item.status === 'DISMISSED_EXEMPT'
                ? 'border-[#525252] bg-[#e5e7eb] text-[#111827] ring-1 ring-[#525252]'
                : 'border-[var(--border-strong)] bg-white text-[var(--text-secondary)] hover:bg-neutral-50'
            }`}
          >
            Exempt
          </button>
          {item.status !== item.initialStatus && (
            <button
              type="button"
              onClick={() => onUpdateItem(item.id, item.initialStatus, null, '')}
              className="ml-1 text-[11.5px] font-medium text-[var(--accent-teal)] hover:underline"
            >
              Reset
            </button>
          )}
        </div>

        <input
          type="text"
          value={item.overrideNote ?? ''}
          onChange={(e) =>
            onUpdateItem(item.id, item.status, item.declaredOrigin ?? null, e.target.value)
          }
          placeholder="Add review note (saved in lockfile)..."
          className="h-7 w-full rounded border border-[var(--border-subtle)] bg-white px-2.5 text-[12px] text-[var(--text-primary)] placeholder:text-[#9ca3af] focus:border-[var(--accent-teal)] focus:outline-none sm:w-64"
        />
      </div>
    </div>
  );
}

export default function TriageWorkspace({
  session,
  scanId = 'hollow-ruins',
  labelSlug = 'hollow-ruins',
  onUpdateItem,
  onBackHome,
}: TriageWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<FilterTab>('needs-review');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const counts = useMemo(() => {
    let needsReview = 0;
    let flagged = 0;
    let unverified = 0;
    let changed = 0;
    let paired = 0;

    for (const item of session.items) {
      if (isNeedsReview(item.status)) needsReview += 1;
      if (isFlagged(item.status)) flagged += 1;
      if (item.status === 'UNVERIFIED') unverified += 1;
      if (item.status === 'LOCK_CHANGED') changed += 1;
      if (item.status === 'SOURCE_PAIRED') paired += 1;
    }

    return {
      total: session.items.length,
      needsReview,
      flagged,
      unverified,
      changed,
      paired,
    };
  }, [session.items]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return session.items.filter((item) => {
      const tabMatch =
        activeTab === 'all'
          ? true
          : activeTab === 'needs-review'
            ? isNeedsReview(item.status)
            : activeTab === 'flagged'
              ? isFlagged(item.status)
              : activeTab === 'unverified'
                ? item.status === 'UNVERIFIED'
                : activeTab === 'changed'
                  ? item.status === 'LOCK_CHANGED'
                  : item.status === 'SOURCE_PAIRED';

      if (!tabMatch) return false;
      if (!q) return true;
      return (
        item.relativePath.toLowerCase().includes(q) ||
        item.finding.toLowerCase().includes(q) ||
        getStatusLabel(item.status).toLowerCase().includes(q)
      );
    });
  }, [session.items, activeTab, query]);

  const handleExportLockfile = () => {
    const content = exportLockfileJson(session);
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'stowaway-lock.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleToggleRow = (item: ScanItem) => {
    setSelectedId((prev) => (prev === item.id ? null : item.id));
  };

  const fileTree = useMemo(() => buildFileTree(filteredItems), [filteredItems]);
  const allFolderPaths = useMemo(() => collectFolderPaths(fileTree), [fileTree]);

  const toggleFolder = (path: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const renderTreeBranch = (node: TreeFolderNode, depth: number): React.ReactNode => (
    <>
      {node.folders.map((folder) => {
        const isCollapsed = collapsedFolders.has(folder.path);
        return (
          <div key={folder.path}>
            <button
              type="button"
              onClick={() => toggleFolder(folder.path)}
              style={{ paddingLeft: `${12 + depth * 18}px` }}
              className="flex w-full items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[#fbfbfa] py-2.5 pr-4 text-left transition-colors hover:bg-[#f4f4f1]"
            >
              <div className="flex min-w-0 items-center gap-2">
                {isCollapsed ? (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#9ca3af]" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#737373]" />
                )}
                {isCollapsed ? (
                  <Folder className="h-4 w-4 shrink-0 text-[#737373]" strokeWidth={1.7} />
                ) : (
                  <FolderOpen className="h-4 w-4 shrink-0 text-[var(--accent-teal)]" strokeWidth={1.7} />
                )}
                <span className="truncate font-mono text-[12.5px] font-semibold text-[var(--text-primary)]">
                  {folder.name}/
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {folder.flaggedCount > 0 && (
                  <span className="rounded bg-[#fee2e2] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[#b91c1c]">
                    {folder.flaggedCount} flagged
                  </span>
                )}
                <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                  {folder.totalCount} {folder.totalCount === 1 ? 'file' : 'files'}
                </span>
              </div>
            </button>

            {!isCollapsed && renderTreeBranch(folder, depth + 1)}
          </div>
        );
      })}

      {node.files.map((item) => {
        const isSelected = selectedId === item.id;
        return (
          <div key={item.id} className="border-b border-[var(--border-subtle)] last:border-b-0">
            <button
              type="button"
              onClick={() => handleToggleRow(item)}
              aria-expanded={isSelected}
              style={{ paddingLeft: `${12 + depth * 18}px` }}
              className={`flex w-full flex-wrap items-center justify-between gap-3 py-3 pr-4 text-left transition-colors ${
                isSelected
                  ? 'bg-[#f4f4f1] shadow-[inset_3px_0_0_#147a74]'
                  : 'bg-white hover:bg-[#fafaf8]'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                {isSelected ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--accent-teal)]" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#9ca3af]" />
                )}
                <AssetIcon kind={item.assetKind} />
                <span className="truncate font-mono text-[12.5px] font-medium text-[var(--text-primary)]">
                  {getFileName(item.relativePath)}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-3">
                <span className="hidden text-[12px] text-[var(--text-secondary)] md:inline">
                  {item.finding}
                </span>
                <StatusPill status={item.status} />
                <span className="hidden w-20 text-right font-mono text-[11.5px] text-[var(--text-muted)] sm:inline">
                  {item.shortHash}
                </span>
              </div>
            </button>

            {isSelected && (
              <div className="border-t border-[var(--border-subtle)]">
                <ExpandedFindingsPanel
                  item={item}
                  copiedKey={copiedKey}
                  onCopy={(k, t) => void handleCopy(k, t)}
                  onUpdateItem={onUpdateItem}
                />
              </div>
            )}
          </div>
        );
      })}
    </>
  );

  const tabs: Array<{ id: FilterTab; label: string; count: number }> = [
    { id: 'needs-review', label: 'Needs review', count: counts.needsReview },
    { id: 'flagged', label: 'Flagged', count: counts.flagged },
    { id: 'unverified', label: 'Unverified', count: counts.unverified },
    { id: 'changed', label: 'Changed', count: counts.changed },
    { id: 'paired', label: 'Paired', count: counts.paired },
    { id: 'all', label: 'All', count: counts.total },
  ];

  const lackSourceLive = Math.max(
    session.isSampleDemo ? session.coverage.notVerified.lackSourceFiles : counts.unverified,
    counts.unverified,
  );

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Bar */}
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex h-14 max-w-[1280px] flex-wrap items-center justify-between gap-3 px-6">
          <div className="flex min-w-0 items-center gap-2.5 text-[14px]">
            <button
              type="button"
              onClick={onBackHome}
              className="flex items-center gap-2 font-semibold tracking-tight text-[var(--text-primary)] hover:opacity-80"
              title="Back to Stowaway home"
            >
              <Scan className="h-[18px] w-[18px] text-[var(--accent-teal)]" strokeWidth={2.2} />
              <span>Stowaway</span>
            </button>
            <span className="text-[#c4c4be]">/</span>
            <span className="truncate font-mono text-[13.5px] font-semibold text-[var(--text-primary)]">
              {session.projectName}
            </span>
            <span className="hidden rounded-full bg-[#f1f1ee] px-2.5 py-0.5 text-[11.5px] font-medium text-[#525252] sm:inline-flex">
              {counts.needsReview} left to review
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportLockfile}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-white px-3 text-[12.5px] font-medium text-[var(--text-primary)] shadow-[0_1px_1px_rgba(0,0,0,0.03)] transition-colors hover:bg-neutral-50"
            >
              <Download className="h-3.5 w-3.5 text-[#525252]" strokeWidth={1.8} />
              Export lockfile
            </button>
            <Link
              href={`/scans/${scanId}/disclosure`}
              className="inline-flex h-8 items-center rounded-md border border-[var(--border-strong)] bg-white px-3 text-[12.5px] font-medium text-[var(--text-primary)] shadow-[0_1px_1px_rgba(0,0,0,0.03)] transition-colors hover:bg-neutral-50"
            >
              Draft disclosure
            </Link>
            <Link
              href={`/label/${labelSlug}`}
              className="inline-flex h-8 items-center rounded-md bg-[#181818] px-3.5 text-[12.5px] font-medium text-white shadow-sm transition-colors hover:bg-[#2b2b2b]"
            >
              Publish summary
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-6 pb-16 pt-6">
        {/* 6-column KPI Summary Strip */}
        <section className="grid grid-cols-2 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] sm:grid-cols-3 sm:divide-y-0 md:grid-cols-6 md:divide-x">
          <div className="px-5 py-4">
            <p className="text-[12px] text-[var(--text-muted)]">Total</p>
            <p className="mt-1 font-mono text-[22px] font-medium tabular-nums text-[var(--text-primary)]">
              {counts.total}
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-[12px] text-[var(--text-muted)]">Needs review</p>
            <p className="mt-1 font-mono text-[22px] font-medium tabular-nums text-[var(--text-primary)]">
              {counts.needsReview}
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-[12px] text-[var(--text-muted)]">Flagged</p>
            <p className="mt-1 font-mono text-[22px] font-medium tabular-nums text-[#b91c1c]">
              {counts.flagged}
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-[12px] text-[var(--text-muted)]">Unverified</p>
            <p className="mt-1 font-mono text-[22px] font-medium tabular-nums text-[var(--text-primary)]">
              {counts.unverified}
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-[12px] text-[var(--text-muted)]">Changed</p>
            <p className="mt-1 font-mono text-[22px] font-medium tabular-nums text-[#a16207]">
              {counts.changed}
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-[12px] text-[var(--text-muted)]">Paired</p>
            <p className="mt-1 font-mono text-[22px] font-medium tabular-nums text-[var(--accent-teal)]">
              {counts.paired}
            </p>
          </div>
        </section>

        {/* Main Workspace Two-Column Grid */}
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_290px]">
          {/* Left: Tabs + Filter + Table */}
          <section className="min-w-0">
            {/* Tabs & Search */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-5 overflow-x-auto">
                {tabs.map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 pb-2.5 text-[13px] transition-colors ${
                        isActive
                          ? 'border-[var(--accent-teal)] font-semibold text-[var(--text-primary)]'
                          : 'border-transparent font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`font-mono text-[12px] tabular-nums ${
                          isActive ? 'text-[var(--accent-teal)]' : 'text-[#9ca3af]'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mb-2 flex w-full items-center gap-2 sm:w-auto">
                <div className="relative flex-1 sm:w-48">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9ca3af]" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter files..."
                    className="h-8 w-full rounded-md border border-[var(--border-subtle)] bg-white pl-8 pr-3 text-[12.5px] text-[var(--text-primary)] placeholder:text-[#9ca3af] focus:border-[var(--accent-teal)] focus:outline-none"
                  />
                </div>

                {/* List / Tree toggle */}
                <div
                  role="group"
                  aria-label="View mode"
                  className="inline-flex h-8 shrink-0 items-center rounded-md border border-[var(--border-subtle)] bg-[#f4f4f1] p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    aria-pressed={viewMode === 'list'}
                    className={`inline-flex h-7 items-center gap-1 rounded px-2 text-[12px] font-medium transition-colors ${
                      viewMode === 'list'
                        ? 'bg-white text-[var(--text-primary)] shadow-[0_1px_1px_rgba(0,0,0,0.05)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                    title="List view"
                  >
                    <List className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">List</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('tree')}
                    aria-pressed={viewMode === 'tree'}
                    className={`inline-flex h-7 items-center gap-1 rounded px-2 text-[12px] font-medium transition-colors ${
                      viewMode === 'tree'
                        ? 'bg-white text-[var(--text-primary)] shadow-[0_1px_1px_rgba(0,0,0,0.05)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                    title="Folder tree view"
                  >
                    <FolderTree className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Tree</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Table Card (List view) or Folder Tree Card (Tree view) */}
            {viewMode === 'tree' ? (
              <div className="mt-3 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2 text-[12px] text-[var(--text-muted)]">
                  <span>
                    {allFolderPaths.length} {allFolderPaths.length === 1 ? 'folder' : 'folders'} ·{' '}
                    {filteredItems.length} {filteredItems.length === 1 ? 'file' : 'files'}
                  </span>
                  {allFolderPaths.length > 0 && (
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setCollapsedFolders(new Set())}
                        className="font-medium text-[var(--accent-teal)] hover:underline"
                      >
                        Expand all
                      </button>
                      <button
                        type="button"
                        onClick={() => setCollapsedFolders(new Set(allFolderPaths))}
                        className="font-medium text-[var(--text-secondary)] hover:underline"
                      >
                        Collapse all
                      </button>
                    </div>
                  )}
                </div>

                {filteredItems.length === 0 ? (
                  <div className="px-4 py-10 text-center text-[13px] text-[var(--text-muted)]">
                    No files match this filter.
                  </div>
                ) : (
                  <div>{renderTreeBranch(fileTree, 0)}</div>
                )}
              </div>
            ) : (
            <div className="mt-3 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[12px] font-medium text-[var(--text-muted)]">
                      <th className="px-4 py-2.5 font-medium">File</th>
                      <th className="px-4 py-2.5 font-medium">Finding</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-4 py-2.5 font-medium">Hash</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {filteredItems.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-4 py-10 text-center text-[13px] text-[var(--text-muted)]"
                        >
                          No files match this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredItems.map((item) => {
                        const isSelected = selectedId === item.id;
                        return (
                          <React.Fragment key={item.id}>
                            <tr
                              onClick={() => handleToggleRow(item)}
                              aria-expanded={isSelected}
                              className={`cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-[#f4f4f1] shadow-[inset_3px_0_0_#147a74]'
                                  : 'hover:bg-[#fafaf8]'
                              }`}
                            >
                              <td className="px-4 py-3.5">
                                <div className="flex items-center gap-2">
                                  {isSelected ? (
                                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--accent-teal)]" />
                                  ) : (
                                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#9ca3af]" />
                                  )}
                                  <AssetIcon kind={item.assetKind} />
                                  <span className="font-mono text-[12.5px] font-medium text-[var(--text-primary)]">
                                    {item.relativePath}
                                  </span>
                                </div>
                              </td>
                              <td className="px-4 py-3.5 text-[12.5px] text-[var(--text-secondary)]">
                                {item.finding}
                              </td>
                              <td className="px-4 py-3.5">
                                <StatusPill status={item.status} />
                              </td>
                              <td className="px-4 py-3.5 font-mono text-[12px] text-[var(--text-muted)]">
                                {item.shortHash}
                              </td>
                            </tr>

                            {/* Expanded findings + triage panel */}
                            {isSelected && (
                              <tr>
                                <td colSpan={4} className="border-t border-[var(--border-subtle)] p-0">
                                  <ExpandedFindingsPanel
                                    item={item}
                                    copiedKey={copiedKey}
                                    onCopy={(k, t) => void handleCopy(k, t)}
                                    onUpdateItem={onUpdateItem}
                                  />
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            )}
          </section>

          {/* Right: Scan Coverage Card */}
          <aside className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              Scan coverage
            </h2>

            <div className="mt-4">
              <h3 className="text-[11.5px] font-semibold text-[var(--text-primary)]">Checked</h3>
              <dl className="mt-2 space-y-2 text-[12.5px]">
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">PNGs</dt>
                  <dd className="font-mono tabular-nums text-[var(--text-primary)]">
                    {session.coverage.checked.pngs}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">C2PA</dt>
                  <dd className="font-mono tabular-nums text-[var(--text-primary)]">
                    {session.coverage.checked.c2pa}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">IPTC</dt>
                  <dd className="font-mono tabular-nums text-[var(--text-primary)]">
                    {session.coverage.checked.iptc}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">Audio</dt>
                  <dd className="font-mono tabular-nums text-[var(--text-primary)]">
                    {session.coverage.checked.audio}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">Code</dt>
                  <dd className="font-mono tabular-nums text-[var(--text-primary)]">
                    {session.coverage.checked.code}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">Scratch folders</dt>
                  <dd className="font-mono tabular-nums text-[var(--text-primary)]">
                    {session.coverage.checked.scratchFolders}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
              <h3 className="text-[11.5px] font-semibold text-[var(--text-primary)]">
                Not verified
              </h3>
              <dl className="mt-2 space-y-2 text-[12.5px]">
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">.webp (no EXIF/XMP)</dt>
                  <dd className="font-mono tabular-nums text-[var(--text-primary)]">
                    {session.coverage.notVerified.webpNoExif}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">Stripped .jpg</dt>
                  <dd className="font-mono tabular-nums text-[var(--text-primary)]">
                    {session.coverage.notVerified.strippedJpg}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">Lack source files</dt>
                  <dd className="font-mono tabular-nums text-[var(--text-primary)]">
                    {lackSourceLive}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="mt-5 rounded-lg bg-[#f4f4f1] px-3 py-2.5 text-[11.5px] leading-[1.45] text-[#525252]">
              Unverified means unchecked, not confirmed human.
            </div>

            {session.coverage.warnings.length > 0 && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11.5px] text-amber-800">
                {session.coverage.warnings.length} file warning(s) recorded during local scan.
              </div>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
