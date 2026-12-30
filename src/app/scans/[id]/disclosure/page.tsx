'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  Scan,
  ShieldAlert,
} from 'lucide-react';
import { exportLockfileJson } from '../../../../lib/scan-session.ts';
import {
  buildDefaultDisclosure,
  buildPublicLabelSnapshot,
  loadOrCreateScanRecord,
  updateStoredDisclosure,
  type StoredScanRecord,
} from '../../../../lib/scan-store.ts';
import { isFlagged } from '../../../../lib/types.ts';
import ThemeToggle from '../../../../components/ThemeToggle.tsx';

export default function DisclosureDraftPage() {
  const params = useParams<{ id: string }>();
  const scanId = typeof params.id === 'string' ? params.id : '';

  const [record, setRecord] = useState<StoredScanRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [preGenerated, setPreGenerated] = useState('');
  const [liveGenerated, setLiveGenerated] = useState('');
  const [storeBlurb, setStoreBlurb] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!scanId) {
        setLoading(false);
        return;
      }
      const found = await loadOrCreateScanRecord(scanId);
      if (active) {
        setRecord(found);
        if (found) {
          setPreGenerated(found.disclosure.preGenerated);
          setLiveGenerated(found.disclosure.liveGenerated);
          setStoreBlurb(found.disclosure.storeBlurb);
        }
        setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [scanId]);

  const runtimeAiCount = useMemo(() => {
    if (!record) return 0;
    return record.session.items.filter((i) => i.status === 'FLAGGED_RUNTIME_AI').length;
  }, [record]);

  const structuredPayload = useMemo(() => {
    if (!record) return null;
    const snap = buildPublicLabelSnapshot({
      ...record,
      disclosure: {
        preGenerated,
        liveGenerated,
        storeBlurb,
        updatedAt: record.disclosure.updatedAt,
      },
    });
    return {
      projectTitle: snap.projectTitle,
      engineHint: snap.engineHint,
      counts: snap.counts,
      coverage: snap.coverage,
      rawFilesUploaded: 0,
    };
  }, [record, preGenerated, liveGenerated, storeBlurb]);

  const handleSave = () => {
    if (!record) return;
    const updated = updateStoredDisclosure(record.id, {
      preGenerated,
      liveGenerated,
      storeBlurb,
    });
    if (updated) {
      setRecord(updated);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
    }
  };

  const handleRegenerate = () => {
    if (!record) return;
    const fresh = buildDefaultDisclosure(record.session);
    setPreGenerated(fresh.preGenerated);
    setLiveGenerated(fresh.liveGenerated);
    setStoreBlurb(fresh.storeBlurb);
    const updated = updateStoredDisclosure(record.id, {
      preGenerated: fresh.preGenerated,
      liveGenerated: fresh.liveGenerated,
      storeBlurb: fresh.storeBlurb,
    });
    if (updated) setRecord(updated);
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

  const handleExportLockfile = () => {
    if (!record) return;
    const content = exportLockfileJson(record.session);
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'stowaway-lock.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] text-[14px] text-[var(--text-muted)]">
        Loading disclosure draft...
      </div>
    );
  }

  if (!record) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="mx-auto flex h-14 max-w-[1280px] items-center px-6">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <Scan className="h-[18px] w-[18px] text-[var(--accent-teal)]" strokeWidth={2.2} />
              <span>Stowaway</span>
            </Link>
          </div>
        </header>
        <main className="mx-auto max-w-md px-6 pt-24 text-center">
          <h1 className="text-[20px] font-semibold">No local scan found</h1>
          <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
            Start a scan first to draft Steamworks disclosure copy.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              href="/scans/hollow-ruins/disclosure"
              className="rounded-lg bg-[#181818] px-4 py-2 text-[13px] font-medium text-white"
            >
              Open sample draft
            </Link>
            <Link
              href="/"
              className="rounded-lg border border-[var(--border-strong)] bg-white px-4 py-2 text-[13px] font-medium"
            >
              Back home
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const flaggedCount = record.session.items.filter((i) => isFlagged(i.status)).length;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Bar */}
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex h-14 max-w-[1280px] flex-wrap items-center justify-between gap-3 px-6">
          <div className="flex min-w-0 items-center gap-2.5 text-[14px]">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight hover:opacity-80">
              <Scan className="h-[18px] w-[18px] text-[var(--accent-teal)]" strokeWidth={2.2} />
              <span>Stowaway</span>
            </Link>
            <span className="text-[#c4c4be]">/</span>
            <Link
              href={`/scans/${record.id}`}
              className="truncate font-mono text-[13.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {record.session.projectName}
            </Link>
            <span className="text-[#c4c4be]">/</span>
            <span className="text-[13px] font-semibold text-[var(--text-primary)]">
              Disclosure draft
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Link
              href={`/scans/${record.id}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-white px-3 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-neutral-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to triage
            </Link>
            <button
              type="button"
              onClick={handleExportLockfile}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-white px-3 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-neutral-50"
            >
              <Download className="h-3.5 w-3.5 text-[#525252]" />
              Export lockfile
            </button>
            <Link
              href={`/label/${record.slug}`}
              onClick={handleSave}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#181818] px-3.5 text-[12.5px] font-medium text-white hover:bg-[#2b2b2b]"
            >
              Publish summary
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-6 pb-16 pt-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[24px] font-bold tracking-[-0.025em] text-[#111111]">
              Steamworks disclosure draft
            </h1>
            <p className="mt-1.5 text-[14px] text-[var(--text-secondary)]">
              Built from your structured scan summary for Valve&apos;s Content Survey. Review and
              edit before pasting into Steamworks.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleRegenerate}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-white px-3 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-neutral-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Rebuild from triage
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[var(--accent-teal)] px-4 text-[12.5px] font-medium text-white hover:bg-[var(--accent-teal-dark)]"
            >
              {savedNotice ? <Check className="h-3.5 w-3.5" /> : null}
              {savedNotice ? 'Saved locally' : 'Save draft'}
            </button>
          </div>
        </div>

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_340px]">
          {/* Left: Editable disclosure sections */}
          <div className="space-y-5">
            {runtimeAiCount > 0 && (
              <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <p>
                  This scan flagged <strong>{runtimeAiCount}</strong> runtime AI code file(s). For
                  Live-Generated Content on Steam, be ready to explain what guardrails block illegal
                  output and how paid external services are billed.
                </p>
              </div>
            )}

            {/* Pre-Generated */}
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-[15px] font-semibold">Pre-Generated Content</h2>
                  <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                    AI assets shipped inside the game build or store capsule art.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy('pre', preGenerated)}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-[12px] font-medium text-[var(--accent-teal)] hover:bg-neutral-50"
                >
                  {copiedKey === 'pre' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedKey === 'pre' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <textarea
                value={preGenerated}
                onChange={(e) => setPreGenerated(e.target.value)}
                rows={4}
                className="mt-3 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[13.5px] leading-[1.55] text-[var(--text-primary)] focus:border-[var(--accent-teal)] focus:outline-none"
              />
            </section>

            {/* Live-Generated */}
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-[15px] font-semibold">Live-Generated Content</h2>
                  <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                    AI content created while players run the game (LLM chat, runtime images, TTS).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy('live', liveGenerated)}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-[12px] font-medium text-[var(--accent-teal)] hover:bg-neutral-50"
                >
                  {copiedKey === 'live' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedKey === 'live' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <textarea
                value={liveGenerated}
                onChange={(e) => setLiveGenerated(e.target.value)}
                rows={4}
                className="mt-3 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[13.5px] leading-[1.55] text-[var(--text-primary)] focus:border-[var(--accent-teal)] focus:outline-none"
              />
            </section>

            {/* Store-page blurb */}
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-[15px] font-semibold">Short store-page blurb</h2>
                  <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                    Plain summary you can paste on Steam, itch.io, or your devlog.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy('blurb', storeBlurb)}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-[12px] font-medium text-[var(--accent-teal)] hover:bg-neutral-50"
                >
                  {copiedKey === 'blurb' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedKey === 'blurb' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <textarea
                value={storeBlurb}
                onChange={(e) => setStoreBlurb(e.target.value)}
                rows={3}
                className="mt-3 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[13.5px] leading-[1.55] text-[var(--text-primary)] focus:border-[var(--accent-teal)] focus:outline-none"
              />
            </section>

            <p className="text-[12px] leading-[1.5] text-[var(--text-muted)]">
              These are editable local drafts, not legal advice. Amazon Bedrock polishing turns on
              once the AWS Amplify Gen 3 backend is connected at <code className="font-mono">/api/disclosure</code>.
            </p>
          </div>

          {/* Right: Structured summary preview */}
          <aside className="space-y-5">
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <h2 className="text-[14px] font-semibold">Payload preview</h2>
              <p className="mt-1 text-[12px] leading-[1.45] text-[var(--text-muted)]">
                Only this compact JSON summary will be sent to Bedrock. Zero images, audio, or raw
                source code leave your device.
              </p>
              <pre className="mt-3 max-h-[340px] overflow-auto rounded-lg bg-[#f4f4f1] p-3 font-mono text-[11px] leading-[1.5] text-[#262626]">
                {JSON.stringify(structuredPayload, null, 2)}
              </pre>
            </section>

            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <h2 className="text-[14px] font-semibold">Quick status</h2>
              <dl className="mt-3 space-y-2 text-[12.5px]">
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Total files</dt>
                  <dd className="font-mono tabular-nums">{record.session.items.length}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Flagged items</dt>
                  <dd className="font-mono tabular-nums text-[#b91c1c]">{flaggedCount}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Raw bytes uploaded</dt>
                  <dd className="font-mono tabular-nums text-[var(--accent-teal)]">0 MB</dd>
                </div>
              </dl>
            </section>
          </aside>
        </div>
      </main>
    </div>
  );
}
