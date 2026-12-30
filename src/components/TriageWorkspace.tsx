'use client';

import React, { useMemo, useState } from 'react';
import {
  Download,
  FileCode2,
  FileImage,
  FileAudio,
  FileText,
  Scan,
  Search,
  X,
  Check,
  Copy,
} from 'lucide-react';
import {
  buildDisclosureDraft,
  exportLockfileJson,
} from '../lib/scan-session.ts';
import {
  getStatusLabel,
  isFlagged,
  isNeedsReview,
  type AssetKind,
  type AssetStatus,
  type DeclaredOrigin,
  type ScanItem,
  type ScanSession,
} from '../lib/types.ts';

type FilterTab = 'needs-review' | 'flagged' | 'unverified' | 'changed' | 'paired' | 'all';

interface TriageWorkspaceProps {
  session: ScanSession;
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

export default function TriageWorkspace({
  session,
  onUpdateItem,
  onBackHome,
}: TriageWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<FilterTab>('needs-review');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(
    session.items[1]?.id ?? session.items[0]?.id ?? null,
  );
  const [noteDraft, setNoteDraft] = useState('');
  const [showDisclosureModal, setShowDisclosureModal] = useState(false);
  const [showPublishModal, setShowPublishModal] = useState(false);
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

  const handleSelectRow = (item: ScanItem) => {
    if (selectedId === item.id) {
      setSelectedId(null);
      return;
    }
    setSelectedId(item.id);
    setNoteDraft(item.overrideNote ?? '');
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

  const draft = useMemo(() => buildDisclosureDraft(session), [session]);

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
            <button
              type="button"
              onClick={() => setShowDisclosureModal(true)}
              className="inline-flex h-8 items-center rounded-md border border-[var(--border-strong)] bg-white px-3 text-[12.5px] font-medium text-[var(--text-primary)] shadow-[0_1px_1px_rgba(0,0,0,0.03)] transition-colors hover:bg-neutral-50"
            >
              Draft disclosure
            </button>
            <button
              type="button"
              onClick={() => setShowPublishModal(true)}
              className="inline-flex h-8 items-center rounded-md bg-[#181818] px-3.5 text-[12.5px] font-medium text-white shadow-sm transition-colors hover:bg-[#2b2b2b]"
            >
              Publish summary
            </button>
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

              <div className="relative mb-2 w-full sm:w-52">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9ca3af]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter files..."
                  className="h-8 w-full rounded-md border border-[var(--border-subtle)] bg-white pl-8 pr-3 text-[12.5px] text-[var(--text-primary)] placeholder:text-[#9ca3af] focus:border-[var(--accent-teal)] focus:outline-none"
                />
              </div>
            </div>

            {/* Table Card */}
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
                              onClick={() => handleSelectRow(item)}
                              className={`cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-[#f4f4f1] shadow-[inset_3px_0_0_#147a74]'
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

                            {/* Compact inline triage controls when selected */}
                            {isSelected && (
                              <tr className="bg-[#f9f9f6]">
                                <td colSpan={4} className="border-t border-[var(--border-subtle)] px-5 py-3 shadow-[inset_3px_0_0_#147a74]">
                                  <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-[11.5px] font-medium text-[var(--text-muted)]">
                                        Mark as:
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onUpdateItem(
                                            item.id,
                                            'USER_DECLARED_HUMAN',
                                            'human',
                                            noteDraft,
                                          )
                                        }
                                        className="rounded-md border border-[#bbf7d0] bg-[#f0fdf4] px-2.5 py-1 text-[11.5px] font-medium text-[#166534] hover:bg-[#dcfce7]"
                                      >
                                        Human-made
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onUpdateItem(
                                            item.id,
                                            'USER_DECLARED_AI',
                                            'ai-gen',
                                            noteDraft,
                                          )
                                        }
                                        className="rounded-md border border-[#fde68a] bg-[#fffbeb] px-2.5 py-1 text-[11.5px] font-medium text-[#92400e] hover:bg-[#fef3c7]"
                                      >
                                        AI-generated
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onUpdateItem(
                                            item.id,
                                            'DISMISSED_EXEMPT',
                                            'exempt',
                                            noteDraft,
                                          )
                                        }
                                        className="rounded-md border border-[var(--border-strong)] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-neutral-50"
                                      >
                                        Exempt
                                      </button>
                                      {item.status !== item.initialStatus && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onUpdateItem(item.id, item.initialStatus, null, '')
                                          }
                                          className="ml-1 text-[11.5px] font-medium text-[var(--accent-teal)] hover:underline"
                                        >
                                          Reset
                                        </button>
                                      )}
                                    </div>

                                    <input
                                      type="text"
                                      value={noteDraft}
                                      onChange={(e) => setNoteDraft(e.target.value)}
                                      placeholder="Optional review note..."
                                      className="h-7 w-full rounded border border-[var(--border-subtle)] bg-white px-2.5 text-[12px] text-[var(--text-primary)] placeholder:text-[#9ca3af] focus:border-[var(--accent-teal)] focus:outline-none sm:w-64"
                                    />
                                  </div>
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

      {/* Draft Disclosure Modal */}
      {showDisclosureModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-[1px]"
          onClick={() => setShowDisclosureModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-[var(--border-subtle)] bg-white p-6 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-semibold">Steamworks disclosure draft</h3>
              <button
                type="button"
                onClick={() => setShowDisclosureModal(false)}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-neutral-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-[13px] leading-[1.55]">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                    Pre-Generated Content
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy('pre', draft.preGenerated)}
                    className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--accent-teal)]"
                  >
                    {copiedKey === 'pre' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedKey === 'pre' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="text-[var(--text-secondary)]">{draft.preGenerated}</p>
              </div>

              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                    Live-Generated Content
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy('live', draft.liveGenerated)}
                    className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--accent-teal)]"
                  >
                    {copiedKey === 'live' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedKey === 'live' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="text-[var(--text-secondary)]">{draft.liveGenerated}</p>
              </div>
            </div>

            <p className="mt-4 text-[11.5px] leading-[1.45] text-[var(--text-muted)]">
              {draft.note}
            </p>
          </div>
        </div>
      )}

      {/* Publish Summary Preview Modal */}
      {showPublishModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-[1px]"
          onClick={() => setShowPublishModal(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[var(--border-subtle)] bg-white p-6 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-semibold">Publish Asset Ingredient Label</h3>
              <button
                type="button"
                onClick={() => setShowPublishModal(false)}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-neutral-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-[13px] leading-[1.55] text-[var(--text-secondary)]">
              Only aggregate counts and coverage metrics are shared publicly. Zero private file
              paths or raw assets leave your browser.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[12.5px]">
              <div>
                <span className="text-[var(--text-muted)]">Total scanned</span>
                <p className="font-mono font-semibold">{counts.total}</p>
              </div>
              <div>
                <span className="text-[var(--text-muted)]">Left to review</span>
                <p className="font-mono font-semibold">{counts.needsReview}</p>
              </div>
              <div>
                <span className="text-[var(--text-muted)]">Flagged</span>
                <p className="font-mono font-semibold text-[#b91c1c]">{counts.flagged}</p>
              </div>
              <div>
                <span className="text-[var(--text-muted)]">Source paired</span>
                <p className="font-mono font-semibold text-[var(--accent-teal)]">{counts.paired}</p>
              </div>
            </div>
            <p className="mt-3 text-[11.5px] text-[var(--text-muted)]">
              Publishing requires AWS Amplify Gen 3 backend connection (Better Auth + PostgreSQL
              RLS).
            </p>
            <button
              type="button"
              onClick={() => setShowPublishModal(false)}
              className="mt-4 w-full rounded-lg bg-[#181818] py-2 text-[13px] font-medium text-white hover:bg-[#2b2b2b]"
            >
              Close preview
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
