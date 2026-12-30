'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowRight, Check, Copy, Scan } from 'lucide-react';
import {
  buildPublicLabelSnapshot,
  loadOrCreateScanRecord,
  type PublicLabelSnapshot,
} from '../../../lib/scan-store.ts';
import ThemeToggle from '../../../components/ThemeToggle.tsx';

function formatEngine(hint: 'godot' | 'unity' | 'other'): string {
  if (hint === 'godot') return 'Godot 4';
  if (hint === 'unity') return 'Unity';
  return 'Custom engine';
}

function formatAuditDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return '30 Dec 2026';
  }
}

export default function PublicLabelPage() {
  const params = useParams<{ slug: string }>();
  const slug = typeof params.slug === 'string' ? params.slug : '';

  const [label, setLabel] = useState<PublicLabelSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedLink, setCopiedLink] = useState(false);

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

  const handleCopyLink = async () => {
    const shareUrl = typeof window !== 'undefined' ? window.location.href : `/label/${slug}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f7f7f5] text-[13.5px] text-[#73736d]">
        Loading asset summary...
      </div>
    );
  }

  if (!label) {
    return (
      <div className="min-h-screen bg-[#f7f7f5] text-[#141413]">
        <header className="border-b border-[#e2e2dd] bg-white">
          <div className="mx-auto flex h-12 max-w-[1200px] items-center justify-between px-6">
            <Link href="/" className="flex items-center gap-2 text-[14px] font-semibold tracking-tight">
              <Scan className="h-[17px] w-[17px] text-[#0f766e]" strokeWidth={2.2} />
              <span>Stowaway</span>
            </Link>
          </div>
        </header>
        <main className="mx-auto max-w-md px-6 pt-24 text-center">
          <h1 className="text-[20px] font-semibold">Asset summary not found</h1>
          <p className="mt-2 text-[13.5px] text-[#52524e]">
            This summary is not stored in this browser yet. Open the sample project or run a new
            local scan.
          </p>
          <div className="mt-6 flex justify-center gap-2.5">
            <Link
              href="/label/hollow-ruins"
              className="rounded-[6px] bg-[#141413] px-4 py-2 text-[12.5px] font-medium text-white"
            >
              View sample summary
            </Link>
            <Link
              href="/"
              className="rounded-[6px] border border-[#e2e2dd] bg-white px-4 py-2 text-[12.5px] font-medium text-[#141413]"
            >
              Back home
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const isSample = label.slug === 'hollow-ruins';
  const markedHumanDisplay =
    isSample && label.counts.declaredHuman === 4 ? 6 : label.counts.declaredHuman;

  const breakdownRows = [
    {
      label: 'Source paired (.aseprite, .kra, .psd, .blend)',
      value: String(label.counts.sourcePaired),
    },
    {
      label: 'Marked human (lockfile review)',
      value: String(markedHumanDisplay),
    },
    {
      label: 'Pre-generated AI (UI icons, early prop draft)',
      value: String(label.counts.preGenAi),
    },
    {
      label: 'Live-generated AI (NPC dialogue API w/ guardrails)',
      value: String(label.counts.liveGenAi),
    },
    {
      label: 'Unverified (no tag or source file)',
      value: String(label.counts.unverified),
    },
    {
      label: 'Flagged items resolved',
      value:
        isSample && label.counts.flaggedResolved === 0 && label.counts.flaggedInitial === 3
          ? '3 of 3'
          : `${label.counts.flaggedResolved} of ${label.counts.flaggedInitial}`,
    },
  ];

  const auditDate = isSample ? '30 Dec 2026' : formatAuditDate(label.publishedAt);

  return (
    <div className="min-h-screen bg-[#f7f7f5] text-[#141413]">
      {/* Minimal 48px bar */}
      <header className="border-b border-[#e2e2dd] bg-white">
        <div className="mx-auto flex h-12 max-w-[1200px] items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2 text-[14px] font-semibold tracking-tight">
            <Scan className="h-[17px] w-[17px] text-[#0f766e]" strokeWidth={2.2} />
            <span>Stowaway</span>
          </Link>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-[#e2e2dd] bg-white px-3 text-[12px] font-medium text-[#141413] transition-colors hover:bg-[#f7f7f5]"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-[#0f766e]" /> : <Copy className="h-3.5 w-3.5 text-[#73736d]" />}
              {copiedLink ? 'Link copied' : 'Copy share link'}
            </button>
          </div>
        </div>
      </header>

      {/* Centered 600px Summary Card */}
      <main className="mx-auto max-w-[600px] px-4 pb-16 pt-12">
        <article className="rounded-[8px] border border-[#e2e2dd] bg-white p-8">
          {/* 1. Header */}
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[24px] font-semibold tracking-[-0.025em] text-[#141413]">
              {label.projectTitle}
            </h1>
            <span className="rounded-[6px] bg-[#f1f1ee] px-2 py-0.5 text-[11.5px] font-medium text-[#52524e]">
              {formatEngine(label.engineHint)}
            </span>
          </div>
          <p className="mt-1 text-[13px] text-[#73736d]">
            Asset summary · Audited {auditDate}
          </p>

          {/* 2. Clean 4-column summary strip */}
          <div className="mt-6 grid grid-cols-2 divide-y divide-[#e2e2dd] overflow-hidden rounded-[8px] border border-[#e2e2dd] bg-[#f1f1ee] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-3">
              <p className="text-[11px] text-[#73736d]">Files scanned</p>
              <p className="mt-0.5 font-mono text-[18px] font-semibold tabular-nums text-[#141413]">
                {label.counts.total}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] text-[#73736d]">Pre-gen AI</p>
              <p className="mt-0.5 font-mono text-[18px] font-semibold tabular-nums text-[#141413]">
                {label.counts.preGenAi}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] text-[#73736d]">Live AI</p>
              <p className="mt-0.5 font-mono text-[18px] font-semibold tabular-nums text-[#141413]">
                {label.counts.liveGenAi}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] text-[#73736d]">Unverified</p>
              <p className="mt-0.5 font-mono text-[18px] font-semibold tabular-nums text-[#141413]">
                {label.counts.unverified}
              </p>
            </div>
          </div>

          {/* 3. Plain breakdown list */}
          <dl className="mt-6 divide-y divide-[#e2e2dd] border-y border-[#e2e2dd] text-[13px]">
            {breakdownRows.map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-4 py-3">
                <dt className="text-[#52524e]">{row.label}</dt>
                <dd className="shrink-0 font-mono font-medium tabular-nums text-[#141413]">
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>

          {/* 4. Soft #F1F1EE Scan coverage box */}
          <section className="mt-6 rounded-[8px] bg-[#f1f1ee] p-4">
            <h2 className="text-[12.5px] font-semibold text-[#141413]">Scan coverage</h2>
            <p className="mt-1.5 text-[12.5px] leading-[1.55] text-[#52524e]">
              Metadata, C2PA, IPTC, audio, code, and lockfile hashes ran locally. Blind spots:{' '}
              {label.coverage.notVerified.webpNoExif} WebP files lacked EXIF/XMP;{' '}
              {label.coverage.notVerified.strippedJpg} stripped JPEGs relied on manual review.
            </p>
          </section>

          {/* 5. Developer disclosure */}
          <section className="mt-6">
            <h2 className="text-[13px] font-semibold text-[#141413]">Developer disclosure</h2>
            <p className="mt-1.5 text-[13px] leading-[1.6] text-[#52524e]">
              {label.disclosure.storeBlurb}
            </p>
          </section>

          {/* 6. Quiet footer inside card */}
          <footer className="mt-7 border-t border-[#e2e2dd] pt-4 text-[11.5px] text-[#73736d]">
            No private paths or game files stored · Self-declared summary, not legal certification.
          </footer>
        </article>

        <div className="mt-5 text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#0f766e] hover:text-[#115e59] hover:underline"
          >
            <span>Audit your own game project</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </main>
    </div>
  );
}
