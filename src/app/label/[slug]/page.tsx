'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Copy, Lock, Scan, Share2 } from 'lucide-react';
import {
  buildLabelMarkdown,
  buildPublicLabelSnapshot,
  loadOrCreateScanRecord,
  type PublicLabelSnapshot,
} from '../../../lib/scan-store.ts';

function formatEngine(hint: 'godot' | 'unity' | 'other'): string {
  if (hint === 'godot') return 'Godot';
  if (hint === 'unity') return 'Unity';
  return 'Custom';
}

export default function PublicLabelPage() {
  const params = useParams<{ slug: string }>();
  const slug = typeof params.slug === 'string' ? params.slug : '';

  const [label, setLabel] = useState<PublicLabelSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!slug) {
        setLoading(false);
        return;
      }
      const found = await loadOrCreateScanRecord(slug);
      if (active) {
        setLabel(found ? buildPublicLabelSnapshot(found) : null);
        setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [slug]);

  const breakdown = useMemo(() => {
    if (!label || label.counts.total === 0) return [];
    const total = label.counts.total;
    return [
      { label: 'Source paired', count: label.counts.sourcePaired, color: 'bg-[#147a74]' },
      { label: 'Declared human', count: label.counts.declaredHuman, color: 'bg-[#16a34a]' },
      { label: 'Declared AI', count: label.counts.declaredAi, color: 'bg-[#d97706]' },
      { label: 'Flagged', count: label.counts.flagged, color: 'bg-[#dc2626]' },
      { label: 'Unverified', count: label.counts.unverified, color: 'bg-[#9ca3af]' },
      { label: 'Exempt', count: label.counts.exempt, color: 'bg-[#d4d4d8]' },
    ].map((row) => ({
      ...row,
      pct: Math.round((row.count / total) * 100),
    }));
  }, [label]);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] text-[14px] text-[var(--text-muted)]">
        Loading Asset Ingredient Label...
      </div>
    );
  }

  if (!label) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="mx-auto flex h-14 max-w-4xl items-center px-6">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <Scan className="h-[18px] w-[18px] text-[var(--accent-teal)]" strokeWidth={2.2} />
              <span>Stowaway</span>
            </Link>
          </div>
        </header>
        <main className="mx-auto max-w-md px-6 pt-24 text-center">
          <h1 className="text-[20px] font-semibold">Label not published yet</h1>
          <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
            This summary is not stored in this browser yet. Run a scan or view the sample label.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              href="/label/hollow-ruins"
              className="rounded-lg bg-[#181818] px-4 py-2 text-[13px] font-medium text-white"
            >
              View sample label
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

  const shareUrl =
    typeof window !== 'undefined' ? window.location.href : `/label/${label.slug}`;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Bar */}
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex h-14 max-w-4xl flex-wrap items-center justify-between gap-3 px-6">
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <Scan className="h-[18px] w-[18px] text-[var(--accent-teal)]" strokeWidth={2.2} />
            <span>Stowaway</span>
          </Link>

          <div className="flex items-center gap-2.5">
            <Link
              href={`/scans/${label.slug}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-white px-3 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-neutral-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to triage
            </Link>
            <button
              type="button"
              onClick={() => handleCopy('md', buildLabelMarkdown(label))}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-white px-3 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-neutral-50"
            >
              {copiedKey === 'md' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedKey === 'md' ? 'Copied Markdown' : 'Copy Markdown'}
            </button>
            <button
              type="button"
              onClick={() => handleCopy('link', shareUrl)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#181818] px-3.5 text-[12.5px] font-medium text-white hover:bg-[#2b2b2b]"
            >
              {copiedKey === 'link' ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
              {copiedKey === 'link' ? 'Link copied' : 'Copy link'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 pb-20 pt-10">
        {/* Label Header Card */}
        <article className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <div className="border-b border-[var(--border-subtle)] p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#e6f4f3] px-2.5 py-0.5 text-[11.5px] font-medium text-[#0f766e]">
                Asset Ingredient Label
              </span>
              <span className="rounded-full bg-[#f1f1ee] px-2.5 py-0.5 text-[11.5px] font-medium text-[#525252]">
                {formatEngine(label.engineHint)}
              </span>
              <span className="rounded-full bg-[#f1f1ee] px-2.5 py-0.5 text-[11.5px] font-medium text-[#525252]">
                Local preview
              </span>
            </div>

            <h1 className="mt-3 font-mono text-[26px] font-bold tracking-tight text-[#111111] sm:text-[30px]">
              {label.projectTitle}
            </h1>
            <p className="mt-2 flex items-center gap-1.5 text-[12.5px] text-[var(--text-muted)]">
              <Lock className="h-3.5 w-3.5" />
              Sanitised public summary only. Zero private file paths or raw game assets are
              included.
            </p>
          </div>

          {/* Aggregate Counts Strip */}
          <div className="grid grid-cols-2 divide-y divide-[var(--border-subtle)] border-b border-[var(--border-subtle)] sm:grid-cols-3 md:grid-cols-6 md:divide-x md:divide-y-0">
            <div className="px-5 py-4">
              <p className="text-[11.5px] text-[var(--text-muted)]">Assets scanned</p>
              <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums">
                {label.counts.total}
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-[11.5px] text-[var(--text-muted)]">Reviewed</p>
              <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums">
                {label.counts.reviewed}
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-[11.5px] text-[var(--text-muted)]">Source paired</p>
              <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[var(--accent-teal)]">
                {label.counts.sourcePaired}
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-[11.5px] text-[var(--text-muted)]">Declared human</p>
              <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[#166534]">
                {label.counts.declaredHuman}
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-[11.5px] text-[var(--text-muted)]">Declared AI</p>
              <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[#a16207]">
                {label.counts.declaredAi}
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-[11.5px] text-[var(--text-muted)]">Unverified</p>
              <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[#525252]">
                {label.counts.unverified}
              </p>
            </div>
          </div>

          {/* Breakdown + Coverage */}
          <div className="grid gap-8 border-b border-[var(--border-subtle)] p-6 sm:p-8 md:grid-cols-[1.2fr_0.8fr]">
            <div>
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                Asset breakdown
              </h2>
              <div className="mt-4 space-y-3">
                {breakdown.map((row) => (
                  <div key={row.label}>
                    <div className="mb-1 flex items-center justify-between text-[12.5px]">
                      <span className="text-[var(--text-secondary)]">{row.label}</span>
                      <span className="font-mono tabular-nums text-[var(--text-primary)]">
                        {row.count}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#f1f1ee]">
                      <div
                        className={`h-full rounded-full ${row.color}`}
                        style={{ width: `${Math.min(100, row.pct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-5">
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                Scan coverage
              </h2>
              <dl className="mt-3 space-y-1.5 text-[12.5px]">
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">PNGs checked</dt>
                  <dd className="font-mono tabular-nums">{label.coverage.checked.pngs}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">C2PA checked</dt>
                  <dd className="font-mono tabular-nums">{label.coverage.checked.c2pa}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">IPTC checked</dt>
                  <dd className="font-mono tabular-nums">{label.coverage.checked.iptc}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Audio checked</dt>
                  <dd className="font-mono tabular-nums">{label.coverage.checked.audio}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Code checked</dt>
                  <dd className="font-mono tabular-nums">{label.coverage.checked.code}</dd>
                </div>
                <div className="my-2 border-t border-[var(--border-subtle)]" />
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">.webp (no EXIF/XMP)</dt>
                  <dd className="font-mono tabular-nums">{label.coverage.notVerified.webpNoExif}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Stripped .jpg</dt>
                  <dd className="font-mono tabular-nums">{label.coverage.notVerified.strippedJpg}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Lack source files</dt>
                  <dd className="font-mono tabular-nums">
                    {label.coverage.notVerified.lackSourceFiles}
                  </dd>
                </div>
              </dl>
              <p className="mt-4 rounded-lg bg-white px-3 py-2 text-[11.5px] leading-[1.45] text-[#525252] ring-1 ring-[var(--border-subtle)]">
                Unverified means unchecked, not confirmed human.
              </p>
            </div>
          </div>

          {/* Disclosure text */}
          <div className="space-y-5 p-6 sm:p-8">
            <div>
              <h2 className="text-[13px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Pre-Generated Content
              </h2>
              <p className="mt-1.5 text-[14px] leading-[1.6] text-[var(--text-secondary)]">
                {label.disclosure.preGenerated}
              </p>
            </div>
            <div>
              <h2 className="text-[13px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Live-Generated Content
              </h2>
              <p className="mt-1.5 text-[14px] leading-[1.6] text-[var(--text-secondary)]">
                {label.disclosure.liveGenerated}
              </p>
            </div>
            <div>
              <h2 className="text-[13px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Store summary
              </h2>
              <p className="mt-1.5 text-[14px] leading-[1.6] text-[var(--text-secondary)]">
                {label.disclosure.storeBlurb}
              </p>
            </div>
          </div>
        </article>

        <p className="mt-5 text-center text-[12px] text-[var(--text-muted)]">
          Publishing a live public link backed by PostgreSQL RLS turns on once AWS Amplify Gen 3 is
          connected. This preview is generated locally from your scan.
        </p>
      </main>
    </div>
  );
}
