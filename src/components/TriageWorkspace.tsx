'use client';

import React, { useEffect, useMemo, useState } from 'react';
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
  Search,
  X,
} from 'lucide-react';
import { exportLockfileJson } from '../lib/scan-session.ts';
import type { DisclosureState } from '../lib/scan-store.ts';
import StowawayLogo from './StowawayLogo.tsx';
import ThemeToggle from './ThemeToggle.tsx';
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

interface TriageWorkspaceProps {
  session: ScanSession;
  scanId?: string;
  labelSlug?: string;
  initialDisclosure?: DisclosureState;
  onUpdateItem: (itemId: string, status: AssetStatus, declaredOrigin: DeclaredOrigin | null, note: string) => void;
  onSaveDisclosure?: (preGenerated: string, liveGenerated: string) => void;
  onBackHome: () => void;
}

interface TreeFolderNode {
  path: string;
  name: string;
  folders: TreeFolderNode[];
  files: ScanItem[];
  totalCount: number;
  flaggedCount: number;
}

function buildFileTree(items: ScanItem[]): TreeFolderNode {
  interface MutableNode {
    path: string;
    name: string;
    folderMap: Map<string, MutableNode>;
    files: ScanItem[];
  }

  const root: MutableNode = { path: '', name: '', folderMap: new Map(), files: [] };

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
    for (const child of folders) {
      totalCount += child.totalCount;
      flaggedCount += child.flaggedCount;
    }

    return { path: node.path, name: node.name, folders, files, totalCount, flaggedCount };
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

function getPlainSummary(item: ScanItem): string {
  if (item.status === 'FLAGGED_PLACEHOLDER') {
    return 'Visually similar (pHash distance 2) to a file in concept_ai/. Replace it with final art or mark it as AI-generated.';
  }
  if (item.status === 'FLAGGED_METADATA') {
    return 'Embedded generator metadata was found inside this file. Replace it with a clean export or mark it as AI-generated.';
  }
  if (item.status === 'FLAGGED_RUNTIME_AI') {
    return 'This script calls a live generative AI service. Remove the call or disclose it with guardrails under Live-generated content.';
  }
  if (item.status === 'LOCK_CHANGED') {
    return 'This file changed or was added since your last stowaway-lock.json baseline. Confirm its origin and re-export your lockfile.';
  }
  if (item.status === 'SOURCE_PAIRED') {
    return `Matched to an editable source file (${item.pairedSourcePath ?? 'found in project'}). Confirm no generative AI was used inside the source file.`;
  }
  if (item.status === 'USER_DECLARED_HUMAN') {
    return 'Marked as human-made. Re-export stowaway-lock.json to save this review decision in Git.';
  }
  if (item.status === 'USER_DECLARED_AI') {
    return 'Marked as AI-generated or AI-edited. This item is included in your Steamworks disclosure draft.';
  }
  if (item.status === 'DISMISSED_EXEMPT') {
    return 'Marked exempt from disclosure review. Re-export stowaway-lock.json to keep this decision.';
  }
  return 'No embedded AI metadata or matching editable source file was found. Unverified means unchecked, not confirmed human.';
}

function getSuggestedFix(item: ScanItem): string {
  switch (item.status) {
    case 'FLAGGED_METADATA':
      return 'Replace with a clean export inside your engine, or mark it AI-generated.';
    case 'FLAGGED_PLACEHOLDER':
      return 'Delete or swap this placeholder inside Godot/Unity so scene references stay intact, then re-scan.';
    case 'FLAGGED_RUNTIME_AI':
      return 'Remove the unused SDK call in your editor, or document guardrails under Live-generated content.';
    case 'LOCK_CHANGED':
      return 'Confirm what changed, mark origin below, and re-export stowaway-lock.json.';
    case 'HINT_CONTEXT_PATH':
      return 'Confirm whether this file came from an AI draft folder.';
    case 'SOURCE_PAIRED':
      return 'No action required unless the editable source file used generative AI.';
    case 'UNVERIFIED':
      return 'Confirm the asset origin manually and mark it below so it is tracked in stowaway-lock.json.';
    case 'USER_DECLARED_HUMAN':
    case 'USER_DECLARED_AI':
    case 'DISMISSED_EXEMPT':
      return 'Decision saved locally. Export stowaway-lock.json to commit it.';
  }
}

function getRawSignal(item: ScanItem): string {
  if (item.status === 'FLAGGED_PLACEHOLDER') return 'Match in scratch folder';
  if (item.status === 'FLAGGED_METADATA') return 'Embedded AI metadata tag';
  if (item.status === 'FLAGGED_RUNTIME_AI') return 'Runtime AI SDK / endpoint';
  if (item.status === 'LOCK_CHANGED') return 'Lockfile hash mismatch';
  if (item.status === 'SOURCE_PAIRED') return 'Editable source match';
  return item.finding;
}

function RuinPreviewSvg({ variant }: { variant: 'shipped' | 'draft' }) {
  const sky = variant === 'shipped' ? '#ecece8' : '#e7eae8';
  const farHill = variant === 'shipped' ? '#d4d4ce' : '#cdd5d1';
  const stone = variant === 'shipped' ? '#8c8c85' : '#7f8984';
  const stoneDark = variant === 'shipped' ? '#63635d' : '#58615d';
  const accent = variant === 'shipped' ? '#0f766e' : '#b91c1c';

  return (
    <svg
      viewBox="0 0 200 120"
      className="h-[116px] w-full rounded-[8px] border border-[var(--border-subtle)]"
      aria-label={variant === 'shipped' ? 'Shipped ruin asset preview' : 'Draft ruin concept preview'}
    >
      <rect width="200" height="120" fill={sky} />
      <path d="M0 90 Q55 62 110 82 T200 72 L200 120 L0 120 Z" fill={farHill} />
      {/* Broken stone archway */}
      <rect x="44" y="38" width="18" height="58" rx="1" fill={stone} />
      <rect x="138" y="46" width="18" height="50" rx="1" fill={stone} />
      <rect x="44" y="32" width="112" height="14" rx="1" fill={stoneDark} />
      <path d="M62 46 Q100 26 138 46 L138 56 Q100 38 62 56 Z" fill={sky} />
      <rect x="68" y="72" width="16" height="24" rx="1" fill={stoneDark} opacity="0.55" />
      <rect x="116" y="78" width="14" height="18" rx="1" fill={stoneDark} opacity="0.45" />
      {/* Subtle vine / moss accent */}
      <circle cx="52" cy="40" r="4" fill={accent} opacity="0.45" />
      <circle cx="145" cy="48" r="3" fill={accent} opacity="0.4" />
      {variant === 'draft' && (
        <rect
          x="10"
          y="10"
          width="180"
          height="100"
          rx="4"
          fill="none"
          stroke={accent}
          strokeDasharray="4 4"
          strokeOpacity="0.35"
        />
      )}
      <rect x="0" y="96" width="200" height="24" fill={stoneDark} opacity="0.22" />
    </svg>
  );
}

function AssetIcon({ kind }: { kind: AssetKind }) {
  const cls = 'h-4 w-4 shrink-0 text-[#73736d]';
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
    UNVERIFIED: 'bg-[#f1f1ee] text-[#52524e]',
    USER_DECLARED_HUMAN: 'bg-[#dcfce7] text-[#166534]',
    USER_DECLARED_AI: 'bg-[#fef3c7] text-[#92400e]',
    DISMISSED_EXEMPT: 'bg-[#f1f1ee] text-[#52524e]',
  };

  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-[6px] px-2 py-0.5 text-[11.5px] font-medium ${styleMap[status]}`}
    >
      {getStatusLabel(status)}
    </span>
  );
}

function EvidenceBlock({
  entry,
  copied,
  onCopySnippet,
}: {
  entry: FindingEvidence;
  copied: boolean;
  onCopySnippet: () => void;
}) {
  const icon =
    entry.kind === 'code' ? (
      <FileCode2 className="h-3.5 w-3.5 text-[#b91c1c]" />
    ) : entry.kind === 'metadata' ? (
      <FileImage className="h-3.5 w-3.5 text-[#b91c1c]" />
    ) : entry.kind === 'warning' ? (
      <AlertTriangle className="h-3.5 w-3.5 text-[#92400e]" />
    ) : entry.kind === 'source_pair' ? (
      <Link2 className="h-3.5 w-3.5 text-[#0f766e]" />
    ) : entry.kind === 'lockfile' || entry.kind === 'placeholder' ? (
      <GitCompareArrows className="h-3.5 w-3.5 text-[#9a3412]" />
    ) : (
      <Info className="h-3.5 w-3.5 text-[#73736d]" />
    );

  return (
    <div className="rounded-[8px] border border-[var(--border-subtle)] bg-white p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-[12px] font-medium text-[var(--text-primary)]">
          {icon}
          <span className="truncate">{entry.label}</span>
        </div>
        {entry.snippet && (
          <button
            type="button"
            onClick={onCopySnippet}
            className="inline-flex shrink-0 items-center gap-1 rounded-[6px] border border-[var(--border-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[#f7f7f5]"
          >
            {copied ? <Check className="h-3 w-3 text-[#0f766e]" /> : <Copy className="h-3 w-3" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        )}
      </div>

      {entry.compareFrom && entry.compareTo && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px]">
          <code className="rounded-[4px] bg-[#f1f1ee] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-primary)]">
            {entry.compareFrom}
          </code>
          <ArrowRight className="h-3 w-3 shrink-0 text-[#73736d]" />
          <code className="rounded-[4px] bg-[#f1f1ee] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-primary)]">
            {entry.compareTo}
          </code>
        </div>
      )}

      {entry.snippet && (
        <pre className="mt-2 max-h-48 overflow-auto rounded-[6px] bg-[#f1f1ee] p-2.5 font-mono text-[11px] leading-[1.55] text-[#141413]">
          {entry.snippet}
        </pre>
      )}
    </div>
  );
}

type OriginChoice = 'human' | 'ai-gen' | 'ai-edited' | 'exempt';

function statusFromChoice(choice: OriginChoice): AssetStatus {
  if (choice === 'human') return 'USER_DECLARED_HUMAN';
  if (choice === 'ai-gen' || choice === 'ai-edited') return 'USER_DECLARED_AI';
  return 'DISMISSED_EXEMPT';
}

function choiceFromItem(item: ScanItem): OriginChoice | null {
  if (item.declaredOrigin === 'human' || item.status === 'USER_DECLARED_HUMAN') return 'human';
  if (item.declaredOrigin === 'ai-edited') return 'ai-edited';
  if (item.declaredOrigin === 'ai-gen' || item.status === 'USER_DECLARED_AI') return 'ai-gen';
  if (item.declaredOrigin === 'exempt' || item.status === 'DISMISSED_EXEMPT') return 'exempt';
  return null;
}

export default function TriageWorkspace({
  session,
  scanId = 'hollow-ruins',
  labelSlug = 'hollow-ruins',
  initialDisclosure,
  onUpdateItem,
  onSaveDisclosure,
  onBackHome,
}: TriageWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<FilterTab>('needs-review');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(
    () =>
      session.items.find((item) => isNeedsReview(item.status))?.id ??
      session.items[0]?.id ??
      null,
  );
  const [drawerChoice, setDrawerChoice] = useState<OriginChoice | null>(() => {
    const first =
      session.items.find((item) => isNeedsReview(item.status)) ?? session.items[0] ?? null;
    return first ? choiceFromItem(first) : null;
  });
  const [drawerNote, setDrawerNote] = useState(() => {
    const first =
      session.items.find((item) => isNeedsReview(item.status)) ?? session.items[0] ?? null;
    return first?.overrideNote ?? '';
  });
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Disclosure modal state
  const [showDisclosureModal, setShowDisclosureModal] = useState(false);
  const [showCoveragePopover, setShowCoveragePopover] = useState(false);
  const [preGenDraft, setPreGenDraft] = useState(initialDisclosure?.preGenerated ?? '');
  const [liveGenDraft, setLiveGenDraft] = useState(initialDisclosure?.liveGenerated ?? '');

  useEffect(() => {
    if (initialDisclosure) {
      setPreGenDraft(initialDisclosure.preGenerated);
      setLiveGenDraft(initialDisclosure.liveGenerated);
    }
  }, [initialDisclosure]);

  const counts = useMemo(() => {
    let needsReview = 0;
    let flagged = 0;
    let unverified = 0;
    let changed = 0;
    let paired = 0;
    let preGenCount = 0;
    let liveCount = 0;

    for (const item of session.items) {
      if (isNeedsReview(item.status)) needsReview += 1;
      if (isFlagged(item.status)) flagged += 1;
      if (item.status === 'UNVERIFIED') unverified += 1;
      if (item.status === 'LOCK_CHANGED') changed += 1;
      if (item.status === 'SOURCE_PAIRED') paired += 1;
      if (
        item.status === 'FLAGGED_METADATA' ||
        item.status === 'FLAGGED_PLACEHOLDER' ||
        (item.status === 'USER_DECLARED_AI' && item.initialStatus !== 'FLAGGED_RUNTIME_AI')
      ) {
        preGenCount += 1;
      }
      if (
        item.status === 'FLAGGED_RUNTIME_AI' ||
        (item.status === 'USER_DECLARED_AI' && item.initialStatus === 'FLAGGED_RUNTIME_AI')
      ) {
        liveCount += 1;
      }
    }

    return {
      total: session.items.length,
      needsReview,
      flagged,
      unverified,
      changed,
      paired,
      preGenCount,
      liveCount,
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

  const selectedItem = useMemo(
    () => session.items.find((it) => it.id === selectedId) ?? null,
    [session.items, selectedId],
  );

  const selectedIndex = useMemo(() => {
    if (!selectedId) return -1;
    return filteredItems.findIndex((it) => it.id === selectedId);
  }, [filteredItems, selectedId]);

  const openDrawer = (item: ScanItem) => {
    setSelectedId(item.id);
    setDrawerChoice(choiceFromItem(item));
    setDrawerNote(item.overrideNote ?? '');
  };

  useEffect(() => {
    if (filteredItems.length === 0) {
      if (selectedId !== null) setSelectedId(null);
      return;
    }
    const stillVisible = selectedId && filteredItems.some((item) => item.id === selectedId);
    if (!stillVisible) {
      const top = filteredItems[0];
      setSelectedId(top.id);
      setDrawerChoice(choiceFromItem(top));
      setDrawerNote(top.overrideNote ?? '');
    }
  }, [filteredItems, selectedId]);

  const handleSaveAndNext = () => {
    if (!selectedItem) return;
    if (drawerChoice) {
      onUpdateItem(selectedItem.id, statusFromChoice(drawerChoice), drawerChoice, drawerNote);
    } else if (drawerNote !== (selectedItem.overrideNote ?? '')) {
      onUpdateItem(
        selectedItem.id,
        selectedItem.status,
        selectedItem.declaredOrigin ?? null,
        drawerNote,
      );
    }

    const nextIdx = selectedIndex >= 0 ? selectedIndex + 1 : -1;
    if (nextIdx >= 0 && nextIdx < filteredItems.length) {
      openDrawer(filteredItems[nextIdx]);
    } else if (filteredItems.length > 0) {
      openDrawer(filteredItems[0]);
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowDisclosureModal(false);
        setShowCoveragePopover(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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

  const handleSaveDisclosureModal = () => {
    onSaveDisclosure?.(preGenDraft, liveGenDraft);
    setShowDisclosureModal(false);
  };

  const fileTree = useMemo(() => buildFileTree(filteredItems), [filteredItems]);
  const allFolderPaths = useMemo(() => collectFolderPaths(fileTree), [fileTree]);

  const toggleFolder = (path: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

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
              className="flex w-full items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[#fbfbfa] py-2.5 pr-4 text-left transition-colors hover:bg-[#f1f1ee]"
            >
              <div className="flex min-w-0 items-center gap-2">
                {isCollapsed ? (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#9ca3af]" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#73736d]" />
                )}
                {isCollapsed ? (
                  <Folder className="h-4 w-4 shrink-0 text-[#73736d]" strokeWidth={1.7} />
                ) : (
                  <FolderOpen className="h-4 w-4 shrink-0 text-[var(--accent-teal)]" strokeWidth={1.7} />
                )}
                <span className="truncate font-mono text-[12.5px] font-semibold text-[var(--text-primary)]">
                  {folder.name}/
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {folder.flaggedCount > 0 && (
                  <span className="rounded-[6px] bg-[#fee2e2] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[#b91c1c]">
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
          <button
            key={item.id}
            type="button"
            onClick={() => openDrawer(item)}
            style={{ paddingLeft: `${28 + depth * 18}px` }}
            className={`flex w-full items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-3 pr-4 text-left transition-colors last:border-b-0 ${
              isSelected
                ? 'bg-[#f1f1ee] shadow-[inset_3px_0_0_#0f766e]'
                : 'bg-white hover:bg-[#fafaf8]'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2">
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
        );
      })}
    </>
  );

  const originOptions: Array<{ id: OriginChoice; label: string }> = [
    { id: 'human', label: 'Human' },
    { id: 'ai-gen', label: 'AI-generated' },
    { id: 'ai-edited', label: 'AI-edited' },
    { id: 'exempt', label: 'Exempt' },
  ];

  const defaultPreText =
    session.isSampleDemo
      ? 'Two pre-generated AI assets were detected during our local scan: 1 ComfyUI UI icon (assets/ui/potion.png) and 1 placeholder prop matching concept_ai/ruin_draft.png. Both will be replaced with final human art or disclosed before launch.'
      : `Detected ${counts.preGenCount} pre-generated AI asset(s) during local scanning. Replace before launch or disclose accurately in Steamworks.`;

  const defaultLiveText =
    session.isSampleDemo
      ? 'One script (scripts/npc_ai.gd) calls an external LLM API for runtime NPC dialogue. Include what content is generated while playing, your guardrails against illegal output, and any Steam payment handling.'
      : `Detected ${counts.liveCount} runtime AI code file(s). If shipped, describe runtime behavior and guardrails against illegal content.`;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="flex h-14 w-full flex-wrap items-center justify-between gap-3 px-6">
          <div className="flex min-w-0 items-center gap-2.5 text-[14px]">
            <button
              type="button"
              onClick={onBackHome}
              className="flex items-center gap-2 font-semibold tracking-tight text-[var(--text-primary)] hover:opacity-80"
              title="Back to Stowaway home"
            >
              <StowawayLogo size={26} />
              <span>Stowaway</span>
            </button>
            <span className="text-[#c4c4be]">/</span>
            <span className="truncate font-mono text-[13.5px] font-semibold text-[var(--text-primary)]">
              {session.projectName}
            </span>
            <span className="hidden rounded-[6px] bg-[#f1f1ee] px-2.5 py-0.5 text-[11.5px] font-medium text-[#52524e] sm:inline-flex">
              {counts.needsReview} left to review
            </span>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <button
              type="button"
              onClick={handleExportLockfile}
              className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-[var(--border-subtle)] bg-white px-3 text-[12.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[#f7f7f5]"
            >
              <Download className="h-3.5 w-3.5 text-[#52524e]" strokeWidth={1.8} />
              Export lockfile
            </button>
            <button
              type="button"
              onClick={() => {
                if (!preGenDraft) setPreGenDraft(defaultPreText);
                if (!liveGenDraft) setLiveGenDraft(defaultLiveText);
                setShowDisclosureModal(true);
              }}
              className="inline-flex h-8 items-center rounded-[6px] border border-[var(--border-subtle)] bg-white px-3 text-[12.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[#f7f7f5]"
            >
              Draft disclosure
            </button>
            <Link
              href={`/label/${labelSlug}`}
              className="inline-flex h-8 items-center rounded-[6px] bg-[#141413] px-3.5 text-[12.5px] font-medium text-white transition-colors hover:bg-[#2a2a28]"
            >
              Publish summary
            </Link>
          </div>
        </div>
      </header>

      {/* Full-width Split Layout: File Browser (left) | Fixed Inspector Sidebar (right) */}
      <div className="grid w-full items-start lg:grid-cols-[minmax(0,1fr)_400px]">
        <main className="min-w-0 px-6 pb-16 pt-4">
          {/* Tabs + Filter + List/Tree */}
          <section className="min-w-0">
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
                    className="h-8 w-full rounded-[6px] border border-[var(--border-subtle)] bg-white pl-8 pr-3 text-[12.5px] text-[var(--text-primary)] placeholder:text-[#9ca3af] focus:border-[var(--accent-teal)] focus:outline-none"
                  />
                </div>

                {/* List / Tree toggle */}
                <div
                  role="group"
                  aria-label="View mode"
                  className="inline-flex h-8 shrink-0 items-center rounded-[6px] border border-[var(--border-subtle)] bg-[#f1f1ee] p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    aria-pressed={viewMode === 'list'}
                    className={`inline-flex h-7 items-center gap-1 rounded-[4px] px-2 text-[12px] font-medium transition-colors ${
                      viewMode === 'list'
                        ? 'bg-white text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <List className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">List</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('tree')}
                    aria-pressed={viewMode === 'tree'}
                    className={`inline-flex h-7 items-center gap-1 rounded-[4px] px-2 text-[12px] font-medium transition-colors ${
                      viewMode === 'tree'
                        ? 'bg-white text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <FolderTree className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Tree</span>
                  </button>
                </div>
              </div>
            </div>

            {viewMode === 'tree' ? (
              <div className="mt-3 overflow-hidden rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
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
              <div className="mt-3 overflow-hidden rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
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
                            <tr
                              key={item.id}
                              onClick={() => openDrawer(item)}
                              className={`cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-[#f1f1ee] shadow-[inset_3px_0_0_#0f766e]'
                                  : 'hover:bg-[#fafaf8]'
                              }`}
                            >
                              <td className="px-4 py-3.5">
                                <div className="flex items-center gap-2.5">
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
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </main>

        {/* Right: Full-height Fixed Inspector Sidebar */}
        <aside className="flex flex-col border-t border-[var(--border-subtle)] bg-white pb-9 lg:sticky lg:top-14 lg:h-[calc(100vh-56px)] lg:border-l lg:border-t-0">
            {!selectedItem ? (
              <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
                <StowawayLogo size={36} />
                <h2 className="mt-3.5 text-[14px] font-semibold text-[#141413]">
                  Select a file to inspect
                </h2>
                <p className="mt-1.5 max-w-[240px] text-[12.5px] leading-[1.5] text-[var(--text-muted)]">
                  Click any row on the left to view metadata, code matches, hashes, and mark its
                  origin here.
                </p>
              </div>
            ) : (
              <>
                {/* Inspector Header */}
                <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="truncate font-mono text-[13px] font-semibold text-[#141413]">
                        {selectedItem.relativePath}
                      </h2>
                      <button
                        type="button"
                        onClick={() => void handleCopy(`path-${selectedItem.id}`, selectedItem.relativePath)}
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] border border-[var(--border-subtle)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-dropzone)] hover:text-[var(--text-primary)]"
                        title="Copy path"
                      >
                        {copiedKey === `path-${selectedItem.id}` ? (
                          <Check className="h-3 w-3 text-[#0f766e]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                    <div className="mt-2 flex items-center gap-2.5">
                      <StatusPill status={selectedItem.status} />
                      <span className="font-mono text-[11.5px] text-[var(--text-muted)]">
                        {selectedIndex >= 0 ? `${selectedIndex + 1} of ${filteredItems.length}` : '1 of 1'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Scrollable Body */}
                <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
                  {/* Plain summary box */}
                  <div className="rounded-[8px] bg-[#f1f1ee] p-3 text-[12.5px] leading-[1.55] text-[#141413]">
                    {getPlainSummary(selectedItem)}
                  </div>

                  {/* Side-by-side image previews for placeholder match */}
                  {selectedItem.status === 'FLAGGED_PLACEHOLDER' && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <RuinPreviewSvg variant="shipped" />
                        <p className="mt-1.5 text-[11.5px] font-medium text-[var(--text-secondary)]">
                          Shipped file
                        </p>
                      </div>
                      <div>
                        <RuinPreviewSvg variant="draft" />
                        <p className="mt-1.5 truncate font-mono text-[11px] text-[var(--text-secondary)]">
                          concept_ai/ruin_draft.png
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Evidence snippets (for metadata, code, lockfile, warnings) */}
                  {selectedItem.evidence &&
                    selectedItem.evidence.some((e) => e.snippet || e.compareFrom) &&
                    selectedItem.status !== 'FLAGGED_PLACEHOLDER' && (
                      <div className="space-y-2">
                        {selectedItem.evidence.map((entry, idx) => (
                          <EvidenceBlock
                            key={`${selectedItem.id}-ev-${idx}`}
                            entry={entry}
                            copied={copiedKey === `ev-${selectedItem.id}-${idx}`}
                            onCopySnippet={() => {
                              if (entry.snippet) {
                                void handleCopy(`ev-${selectedItem.id}-${idx}`, entry.snippet);
                              }
                            }}
                          />
                        ))}
                      </div>
                    )}

                  {/* Compact details list */}
                  <dl className="divide-y divide-[var(--border-subtle)] rounded-[8px] border border-[var(--border-subtle)] text-[12px]">
                    <div className="flex items-center justify-between gap-3 px-3 py-2">
                      <dt className="text-[var(--text-muted)]">SHA-256</dt>
                      <dd className="flex items-center gap-1.5 font-mono text-[11.5px] text-[#141413]">
                        <span>{selectedItem.shortHash}</span>
                        {selectedItem.sha256 && (
                          <button
                            type="button"
                            onClick={() => void handleCopy(`sha-${selectedItem.id}`, selectedItem.sha256!)}
                            className="text-[11px] text-[var(--accent-teal)] hover:underline"
                          >
                            {copiedKey === `sha-${selectedItem.id}` ? 'Copied' : 'Copy'}
                          </button>
                        )}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-3 py-2">
                      <dt className="text-[var(--text-muted)]">Source pair</dt>
                      <dd className="truncate font-mono text-[11.5px] text-[#141413]">
                        {selectedItem.pairedSourcePath ?? 'None found'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-3 py-2">
                      <dt className="text-[var(--text-muted)]">Raw signal</dt>
                      <dd className="text-right text-[#141413]">{getRawSignal(selectedItem)}</dd>
                    </div>
                    <div className="px-3 py-2">
                      <dt className="text-[11px] font-medium text-[var(--text-muted)]">
                        Suggested fix
                      </dt>
                      <dd className="mt-1 text-[11.5px] leading-[1.45] text-[var(--text-secondary)]">
                        {getSuggestedFix(selectedItem)}
                      </dd>
                    </div>
                  </dl>

                  {/* Mark origin segmented toggle */}
                  <div>
                    <p className="text-[12px] font-semibold text-[#141413]">Mark origin</p>
                    <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-[8px] border border-[var(--border-subtle)] bg-[#f1f1ee] p-1 sm:grid-cols-4">
                      {originOptions.map((opt) => {
                        const active = drawerChoice === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setDrawerChoice(opt.id)}
                            className={`rounded-[6px] px-1.5 py-1.5 text-[11px] font-medium transition-colors ${
                              active
                                ? 'bg-[#141413] text-white'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Optional note field */}
                  <div>
                    <label
                      htmlFor="inspector-note"
                      className="flex items-center justify-between text-[12px] font-medium text-[#141413]"
                    >
                      <span>Note (optional)</span>
                      <span className="font-mono text-[10.5px] font-normal text-[var(--text-muted)]">
                        Added to stowaway-lock.json
                      </span>
                    </label>
                    <textarea
                      id="inspector-note"
                      rows={2}
                      value={drawerNote}
                      onChange={(e) => setDrawerNote(e.target.value)}
                      placeholder="Add context for your team or Steam review..."
                      className="mt-1.5 w-full rounded-[6px] border border-[var(--border-subtle)] bg-white p-2.5 text-[12px] text-[#141413] placeholder:text-[#9ca3af] focus:border-[var(--accent-teal)] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Pinned Footer */}
                <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-white px-5 py-3">
                  <button
                    type="button"
                    onClick={handleExportLockfile}
                    className="text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                  >
                    Export lockfile
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveAndNext}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[6px] bg-[#141413] px-3.5 text-[12px] font-medium text-white transition-colors hover:bg-[#2a2a28]"
                  >
                    <span>Save &amp; next</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </>
            )}
          </aside>
        </div>

      {/* Single-row Bottom Status Bar (file-explorer style, all stats preserved) */}
      <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        {/* Optional upward coverage detail popover */}
        {showCoveragePopover && (
          <div className="absolute bottom-10 right-4 z-40 w-[320px] rounded-[8px] border border-[var(--border-subtle)] bg-white p-4 shadow-[0_8px_24px_rgba(20,20,19,0.12)]">
            <div className="flex items-center justify-between">
              <h3 className="text-[12.5px] font-semibold text-[#141413]">Scan coverage</h3>
              <button
                type="button"
                onClick={() => setShowCoveragePopover(false)}
                className="rounded-[4px] p-0.5 text-[#73736d] hover:bg-[#f1f1ee]"
                aria-label="Close coverage details"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12px]">
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">PNGs</dt>
                <dd className="font-mono tabular-nums">{session.coverage.checked.pngs}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">C2PA</dt>
                <dd className="font-mono tabular-nums">{session.coverage.checked.c2pa}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">IPTC</dt>
                <dd className="font-mono tabular-nums">{session.coverage.checked.iptc}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Audio</dt>
                <dd className="font-mono tabular-nums">{session.coverage.checked.audio}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Code</dt>
                <dd className="font-mono tabular-nums">{session.coverage.checked.code}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Scratch</dt>
                <dd className="font-mono tabular-nums">{session.coverage.checked.scratchFolders}</dd>
              </div>
            </dl>
            <div className="my-2.5 border-t border-[var(--border-subtle)]" />
            <p className="text-[11px] font-medium text-[#92400e]">Not verified</p>
            <dl className="mt-1 space-y-1 text-[12px]">
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">.webp (no EXIF/XMP)</dt>
                <dd className="font-mono tabular-nums">{session.coverage.notVerified.webpNoExif}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Stripped .jpg</dt>
                <dd className="font-mono tabular-nums">{session.coverage.notVerified.strippedJpg}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Lack source files</dt>
                <dd className="font-mono tabular-nums">{lackSourceLive}</dd>
              </div>
            </dl>
            <p className="mt-3 rounded-[6px] bg-[#f1f1ee] px-2.5 py-1.5 text-[11px] text-[#52524e]">
              Unverified means unchecked, not confirmed human.
            </p>
          </div>
        )}

        <div className="flex h-9 items-center justify-between gap-4 overflow-x-auto whitespace-nowrap px-4 font-mono text-[11px] text-[var(--text-secondary)]">
          {/* Left: Triage counts */}
          <div className="flex shrink-0 items-center gap-3 tabular-nums">
            <span>
              <strong className="font-semibold text-[var(--text-primary)]">{counts.total}</strong> total
            </span>
            <span className="text-[var(--border-strong)]">|</span>
            <span>
              <strong className="font-semibold text-[var(--text-primary)]">{counts.needsReview}</strong> review
            </span>
            <span className="text-[#b91c1c]">
              <strong className="font-semibold">{counts.flagged}</strong> flagged
            </span>
            <span>
              <strong className="font-semibold text-[var(--text-primary)]">{counts.unverified}</strong> unverified
            </span>
            <span className="text-[#9a3412]">
              <strong className="font-semibold">{counts.changed}</strong> changed
            </span>
            <span className="text-[var(--accent-teal)]">
              <strong className="font-semibold">{counts.paired}</strong> paired
            </span>
          </div>

          {/* Right: Scan coverage counts + info popover toggle */}
          <button
            type="button"
            onClick={() => setShowCoveragePopover((prev) => !prev)}
            className="flex shrink-0 items-center gap-2.5 rounded-[4px] px-1.5 py-0.5 tabular-nums transition-colors hover:bg-[#f1f1ee]"
            title="Click for scan coverage details"
          >
            <span className="text-[var(--text-muted)]">Checked:</span>
            <span>{session.coverage.checked.pngs} PNG</span>
            <span>{session.coverage.checked.c2pa} C2PA</span>
            <span>{session.coverage.checked.iptc} IPTC</span>
            <span>{session.coverage.checked.audio} Audio</span>
            <span>{session.coverage.checked.code} Code</span>
            <span>{session.coverage.checked.scratchFolders} Scratch</span>
            <span className="text-[var(--border-strong)]">|</span>
            <span className="text-[#92400e]">Unchecked:</span>
            <span>{session.coverage.notVerified.webpNoExif} .webp</span>
            <span>{session.coverage.notVerified.strippedJpg} .jpg</span>
            <span>{lackSourceLive} no source</span>
            <Info className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          </button>
        </div>
      </footer>

      {/* 2. Draft Disclosure Modal (680px centered #FFFFFF card) */}
      {showDisclosureModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(20,20,19,0.22)] p-4"
          onClick={() => setShowDisclosureModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="disclosure-modal-title"
            className="w-full max-w-[680px] rounded-[8px] border border-[var(--border-subtle)] bg-white shadow-[0_16px_40px_rgba(20,20,19,0.14)]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] px-6 py-5">
              <div>
                <h2
                  id="disclosure-modal-title"
                  className="text-[18px] font-semibold tracking-[-0.02em] text-[#141413]"
                >
                  Steam disclosure draft
                </h2>
                <p className="mt-1 text-[13px] text-[var(--text-muted)]">
                  Drafted from scan counts via Amazon Bedrock
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDisclosureModal(false)}
                aria-label="Close modal"
                className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-dropzone)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="space-y-5 px-6 py-5">
              {/* Compact summary chips */}
              <div className="inline-flex flex-wrap items-center gap-2 rounded-[6px] bg-[#f1f1ee] px-3 py-1.5 font-mono text-[12px] text-[#141413]">
                <span>{counts.preGenCount} Pre-generated</span>
                <span className="text-[#9ca3af]">·</span>
                <span>{counts.liveCount} Live-generated</span>
                <span className="text-[#9ca3af]">·</span>
                <span>{counts.unverified} Unverified</span>
              </div>

              {/* Pre-generated textarea */}
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="modal-pre-gen"
                    className="text-[13px] font-semibold text-[#141413]"
                  >
                    Pre-generated content
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleCopy('modal-pre', preGenDraft)}
                    className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--border-subtle)] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[#f7f7f5]"
                  >
                    {copiedKey === 'modal-pre' ? (
                      <Check className="h-3 w-3 text-[#0f766e]" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedKey === 'modal-pre' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <textarea
                  id="modal-pre-gen"
                  rows={4}
                  value={preGenDraft}
                  onChange={(e) => setPreGenDraft(e.target.value)}
                  className="mt-2 w-full rounded-[8px] border border-[var(--border-subtle)] bg-[#f7f7f5] p-3 text-[13px] leading-[1.55] text-[#141413] focus:border-[var(--accent-teal)] focus:bg-white focus:outline-none"
                />
              </div>

              {/* Live-generated textarea */}
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="modal-live-gen"
                    className="text-[13px] font-semibold text-[#141413]"
                  >
                    Live-generated content (include guardrails)
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleCopy('modal-live', liveGenDraft)}
                    className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--border-subtle)] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[#f7f7f5]"
                  >
                    {copiedKey === 'modal-live' ? (
                      <Check className="h-3 w-3 text-[#0f766e]" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedKey === 'modal-live' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <textarea
                  id="modal-live-gen"
                  rows={4}
                  value={liveGenDraft}
                  onChange={(e) => setLiveGenDraft(e.target.value)}
                  className="mt-2 w-full rounded-[8px] border border-[var(--border-subtle)] bg-[#f7f7f5] p-3 text-[13px] leading-[1.55] text-[#141413] focus:border-[var(--accent-teal)] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-6 py-4">
              <p className="text-[12px] text-[var(--text-muted)]">
                Starting draft only, not legal advice.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDisclosureModal(false)}
                  className="h-9 rounded-[6px] border border-[var(--border-subtle)] bg-white px-3.5 text-[12.5px] font-medium text-[#141413] hover:bg-[#f7f7f5]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveDisclosureModal}
                  className="h-9 rounded-[6px] bg-[#141413] px-4 text-[12.5px] font-medium text-white hover:bg-[#2a2a28]"
                >
                  Save draft
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
