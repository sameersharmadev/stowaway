'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useCallback, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  FileDiff,
  FileText,
  Folder,
  FolderPlus,
  Lock,
  Play,
  Scan,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  buildSampleHollowRuinsSession,
  isIgnoredPath,
  scanLocalFolderSession,
} from '../lib/scan-session.ts';
import { saveScanSession } from '../lib/scan-store.ts';
import ThemeToggle from './ThemeToggle.tsx';

interface DirHandleEntry {
  kind: 'file' | 'directory';
  name: string;
  getFile?: () => Promise<File>;
  values?: () => AsyncIterable<DirHandleEntry>;
}

async function collectFromDirectoryHandle(
  handle: DirHandleEntry,
  prefix = '',
): Promise<Array<{ relativePath: string; file: File }>> {
  const results: Array<{ relativePath: string; file: File }> = [];
  if (!handle.values) return results;

  for await (const entry of handle.values()) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === 'directory') {
      if (isIgnoredPath(rel)) continue;
      const nested = await collectFromDirectoryHandle(entry, rel);
      results.push(...nested);
    } else if (entry.kind === 'file' && entry.getFile) {
      results.push({ relativePath: rel, file: await entry.getFile() });
    }
  }
  return results;
}

export default function LandingClient() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleTrySample = useCallback(async () => {
    setErrorMessage(null);
    setIsScanning(true);
    try {
      const sampleSession = await buildSampleHollowRuinsSession();
      const record = saveScanSession(sampleSession, 'hollow-ruins');
      router.push(`/scans/${record.id}`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load sample project.');
      setIsScanning(false);
    }
  }, [router]);

  const runFolderScan = useCallback(
    async (projectName: string, entries: Array<{ relativePath: string; file: Blob }>) => {
      setErrorMessage(null);
      setIsScanning(true);
      try {
        const result = await scanLocalFolderSession(projectName, entries);
        const record = saveScanSession(result);
        router.push(`/scans/${record.id}`);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to scan selected files.');
        setIsScanning(false);
      }
    },
    [router],
  );

  const handleSelectFolder = useCallback(async () => {
    setErrorMessage(null);
    const win = window as unknown as {
      showDirectoryPicker?: () => Promise<DirHandleEntry>;
    };

    if (typeof win.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await win.showDirectoryPicker();
        const entries = await collectFromDirectoryHandle(dirHandle);
        await runFolderScan(dirHandle.name || 'selected-folder', entries);
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    inputRef.current?.click();
  }, [runFolderScan]);

  const handleInputChange = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const fileList = event.target.files;
      if (!fileList || fileList.length === 0) return;

      const entries: Array<{ relativePath: string; file: File }> = [];
      for (const file of Array.from(fileList)) {
        const rel =
          (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
        entries.push({ relativePath: rel.replace(/\\/g, '/'), file });
      }
      const rootName = entries[0]?.relativePath.split('/')[0] || 'selected-folder';
      await runFolderScan(rootName, entries);
      event.target.value = '';
    },
    [runFolderScan],
  );

  const handleDrop = useCallback(
    async (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      setIsDragging(false);
      const files = Array.from(event.dataTransfer.files);
      if (files.length === 0) return;

      const entries = files.map((file) => ({
        relativePath: file.name,
        file,
      }));
      await runFolderScan(
        files.length === 1 ? files[0].name.replace(/\.zip$/i, '') : 'dropped-assets',
        entries,
      );
    },
    [runFolderScan],
  );

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Hidden webkitdirectory fallback input */}
      <input
        ref={inputRef}
        type="file"
        multiple
        webkitdirectory=""
        className="hidden"
        onChange={handleInputChange}
      />

      {/* Top Navigation */}
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight">
            <Scan className="h-[18px] w-[18px] text-[var(--accent-teal)]" strokeWidth={2.2} />
            <span>Stowaway</span>
          </Link>

          <nav className="flex items-center gap-4">
            <a
              href="#how-it-works"
              className="text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:text-[var(--text-secondary)]"
            >
              How it works
            </a>
            <ThemeToggle />
            <Link
              href="/sign-in"
              className="rounded-md border border-[var(--border-strong)] bg-white px-3.5 py-1.5 text-[13px] font-medium text-[var(--text-primary)] shadow-[0_1px_1px_rgba(0,0,0,0.03)] transition-colors hover:bg-neutral-50"
            >
              Sign in
            </Link>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-6 pb-20 pt-16 md:pt-24">
        {/* Hero Grid */}
        <section className="grid items-center gap-12 lg:grid-cols-[1.15fr_0.95fr] lg:gap-16">
          {/* Left Column */}
          <div>
            <p className="mb-3 text-[13px] font-medium text-[var(--text-muted)]">
              AI disclosure checker for indie games
            </p>
            <h1 className="max-w-xl text-balance text-[38px] font-bold leading-[1.08] tracking-[-0.035em] text-[#111111] sm:text-[46px] lg:text-[48px]">
              Check your game for AI traces before Steam does.
            </h1>
            <p className="mt-5 max-w-lg text-[17px] leading-[1.55] text-[var(--text-secondary)]">
              Catch forgotten AI metadata, leaked placeholders, and live AI code calls, entirely in
              your browser.
            </p>

            {/* CTA Buttons */}
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleTrySample}
                disabled={isScanning}
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#181818] px-5 text-[14px] font-medium text-white shadow-sm transition-colors hover:bg-[#2a2a2a] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5 fill-none" strokeWidth={2.2} />
                {isScanning ? 'Scanning...' : 'Try sample Godot project'}
              </button>

              <button
                type="button"
                onClick={handleSelectFolder}
                disabled={isScanning}
                className="inline-flex h-11 items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-white px-5 text-[14px] font-medium text-[var(--text-primary)] shadow-[0_1px_1px_rgba(0,0,0,0.03)] transition-colors hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Folder className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.8} />
                Select folder
              </button>
            </div>

            {/* Privacy Note */}
            <p className="mt-4 flex items-start gap-2 text-[12.5px] leading-[1.45] text-[var(--text-muted)]">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
              <span>
                We respect your privacy. Files scan locally and never leave your device.
              </span>
            </p>
          </div>

          {/* Right Column: Dropzone Card */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
            <div
              role="button"
              tabIndex={0}
              onClick={handleSelectFolder}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  void handleSelectFolder();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`flex h-[280px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed transition-colors ${
                isDragging
                  ? 'border-[var(--accent-teal)] bg-[#e9f4f3]'
                  : 'border-transparent bg-[var(--bg-dropzone)] hover:border-[var(--border-strong)]'
              }`}
            >
              <FolderPlus
                className="mb-4 h-7 w-7 text-[var(--text-secondary)]"
                strokeWidth={1.6}
              />
              <p className="text-[16px] font-semibold text-[var(--text-primary)]">
                Drop a folder or{' '}
                <code className="font-mono text-[15px] font-semibold">.zip</code>
              </p>
              <p className="mt-1.5 text-[13px] text-[var(--text-muted)]">
                Godot, Unity, or custom projects
              </p>
            </div>
            <p className="mt-3 text-center font-mono text-[11.5px] tracking-tight text-[var(--text-muted)]">
              0 MB uploaded · Relative paths only
            </p>
          </div>
        </section>

        {/* Error banner */}
        {errorMessage && (
          <div className="mt-8 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13.5px] text-red-800">
            {errorMessage}
          </div>
        )}

        {/* What gets checked */}
        <section className="mt-16 scroll-mt-10 md:mt-20">
          <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            What gets checked
          </h2>

          <div className="mt-5 grid gap-5 md:grid-cols-3">
            {/* Card 1: Metadata */}
            <article className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div className="flex items-center gap-2.5 text-[15px] font-semibold text-[var(--text-primary)]">
                <FileText className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.8} />
                <h3>Metadata</h3>
              </div>
              <p className="mt-3 text-[13.5px] leading-[1.55] text-[var(--text-secondary)]">
                PNG tags, C2PA, IPTC, and audio info.
              </p>
            </article>

            {/* Card 2: Project context */}
            <article className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div className="flex items-center gap-2.5 text-[15px] font-semibold text-[var(--text-primary)]">
                <Folder className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.8} />
                <h3>Project context</h3>
              </div>
              <p className="mt-3 text-[13.5px] leading-[1.55] text-[var(--text-secondary)]">
                Placeholder copies, paired source files (
                <code className="font-mono text-[12.5px]">.aseprite</code>,{' '}
                <code className="font-mono text-[12.5px]">.kra</code>,{' '}
                <code className="font-mono text-[12.5px]">.psd</code>,{' '}
                <code className="font-mono text-[12.5px]">.blend</code>), and runtime AI code.
              </p>
            </article>

            {/* Card 3: Asset lockfile */}
            <article className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div className="flex items-center gap-2.5 text-[15px] font-semibold text-[var(--text-primary)]">
                <FileDiff className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.8} />
                <h3>Asset lockfile</h3>
              </div>
              <p className="mt-3 text-[13.5px] leading-[1.55] text-[var(--text-secondary)]">
                <code className="font-mono text-[12.5px]">stowaway-lock.json</code> diffs new or
                changed files.
              </p>
            </article>
          </div>
        </section>

        {/* How it works: 3-step flow */}
        <section id="how-it-works" className="mt-20 border-t border-[var(--border-subtle)] pt-16">
          <div className="max-w-2xl">
            <p className="text-[12.5px] font-medium text-[var(--text-primary)]">How it works</p>
            <h2 className="mt-1.5 text-[28px] font-bold tracking-[-0.025em] text-[#111111]">
              Three steps from messy project folder to honest disclosure
            </h2>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-[var(--text-secondary)]">
              Stay in Godot, Unity, Aseprite, Krita, Blender, or Photoshop. Stowaway reads your
              project locally without modifying files or uploading raw assets.
            </p>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            <article className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <span className="font-mono text-[11.5px] font-semibold text-[var(--accent-teal)]">
                01
              </span>
              <h3 className="mt-2 text-[15.5px] font-semibold text-[var(--text-primary)]">
                Scan locally in your browser
              </h3>
              <p className="mt-2 text-[13.5px] leading-[1.6] text-[var(--text-secondary)]">
                Pick a source folder or drop a <code className="font-mono text-[12.5px]">.zip</code>.
                We slice PNG headers for ComfyUI, A1111, and C2PA chunks, check audio and code, and
                compute SHA-256 hashes right on your machine.
              </p>
            </article>

            <article className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <span className="font-mono text-[11.5px] font-semibold text-[var(--accent-teal)]">
                02
              </span>
              <h3 className="mt-2 text-[15.5px] font-semibold text-[var(--text-primary)]">
                Inspect proof and blind spots
              </h3>
              <p className="mt-2 text-[13.5px] leading-[1.6] text-[var(--text-secondary)]">
                Click any flagged row to inspect the actual chunk JSON, code snippet, placeholder
                match, or lockfile diff. The Scan coverage card always lists what could not be
                verified, like stripped JPEGs or WebP files.
              </p>
            </article>

            <article className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <span className="font-mono text-[11.5px] font-semibold text-[var(--accent-teal)]">
                03
              </span>
              <h3 className="mt-2 text-[15.5px] font-semibold text-[var(--text-primary)]">
                Lock, draft, and share
              </h3>
              <p className="mt-2 text-[13.5px] leading-[1.6] text-[var(--text-secondary)]">
                Export <code className="font-mono text-[12.5px]">stowaway-lock.json</code> to commit
                with Git so future changes stand out, draft editable Steamworks survey copy, and
                share a read-only Asset Ingredient Label without exposing private file paths.
              </p>
            </article>
          </div>
        </section>

        {/* Honest accounting vs black-box detectors */}
        <section className="mt-20 grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
            <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              What Stowaway does well
            </h2>
            <p className="mt-1.5 text-[13.5px] text-[var(--text-secondary)]">
              Built around asset accounting you can verify yourself.
            </p>
            <ul className="mt-5 space-y-3 text-[13.5px] leading-[1.5] text-[var(--text-secondary)]">
              <li className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-teal)]" strokeWidth={2.2} />
                <span>Finds leftover generator metadata inside PNG chunks, C2PA, IPTC, and audio tags.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-teal)]" strokeWidth={2.2} />
                <span>Spots scratch or placeholder art copied out of draft folders into shipped assets.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-teal)]" strokeWidth={2.2} />
                <span>Flags live LLM, image, or TTS SDK imports and API URLs left in game code.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-teal)]" strokeWidth={2.2} />
                <span>Tracks every file hash in a lockfile so stripped or new assets get reviewed before launch.</span>
              </li>
            </ul>
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[#f4f4f1] p-7">
            <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              What it will not pretend to do
            </h2>
            <p className="mt-1.5 text-[13.5px] text-[var(--text-secondary)]">
              Honest limits beat misleading green checkmarks.
            </p>
            <ul className="mt-5 space-y-3 text-[13.5px] leading-[1.5] text-[var(--text-secondary)]">
              <li className="flex items-start gap-2.5">
                <X className="mt-0.5 h-4 w-4 shrink-0 text-[#737373]" strokeWidth={2.2} />
                <span>No pixel or audio &quot;AI detector&quot; scores (no fake &quot;94% AI&quot; guesses on stylized or pixel art).</span>
              </li>
              <li className="flex items-start gap-2.5">
                <X className="mt-0.5 h-4 w-4 shrink-0 text-[#737373]" strokeWidth={2.2} />
                <span>No deceptive &quot;100% clean&quot; badge. Unchecked files stay marked <code className="font-mono text-[12px]">UNVERIFIED</code>.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <X className="mt-0.5 h-4 w-4 shrink-0 text-[#737373]" strokeWidth={2.2} />
                <span>Does not decode invisible watermarks or unpack compiled <code className="font-mono text-[12px]">.pck</code> / <code className="font-mono text-[12px]">.exe</code> builds.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <X className="mt-0.5 h-4 w-4 shrink-0 text-[#737373]" strokeWidth={2.2} />
                <span>Not legal advice or a formal Valve compliance guarantee. You always review the final draft.</span>
              </li>
            </ul>
          </div>
        </section>

        {/* Steamworks Content Survey split */}
        <section className="mt-20 border-t border-[var(--border-subtle)] pt-16">
          <div className="max-w-2xl">
            <h2 className="text-[24px] font-bold tracking-[-0.025em] text-[#111111]">
              Structured around Steam&apos;s Content Survey
            </h2>
            <p className="mt-2 text-[14.5px] leading-[1.6] text-[var(--text-secondary)]">
              Drafts map directly to the two player-facing categories Valve asks indie teams to
              describe before release.
            </p>
          </div>

          <div className="mt-6 grid gap-5 md:grid-cols-2">
            <article className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div className="flex items-center gap-2 text-[14.5px] font-semibold text-[var(--text-primary)]">
                <FileText className="h-4 w-4 text-[var(--accent-teal)]" strokeWidth={1.9} />
                <h3>Pre-Generated Content</h3>
              </div>
              <p className="mt-2.5 text-[13.5px] leading-[1.6] text-[var(--text-secondary)]">
                Sprites, textures, UI icons, audio, dialogue, or store capsule art created with
                generative AI before shipping. Stowaway groups flagged metadata, placeholder leaks,
                and manually declared AI assets here.
              </p>
            </article>

            <article className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div className="flex items-center gap-2 text-[14.5px] font-semibold text-[var(--text-primary)]">
                <ShieldAlert className="h-4 w-4 text-[#b45309]" strokeWidth={1.9} />
                <h3>Live-Generated Content</h3>
              </div>
              <p className="mt-2.5 text-[13.5px] leading-[1.6] text-[var(--text-secondary)]">
                Content generated while the game runs, such as NPC chat, runtime images, or live
                TTS. When runtime SDKs are flagged, your draft also reminds you to document
                guardrails against illegal content.
              </p>
            </article>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="mt-20 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center shadow-[0_1px_2px_rgba(0,0,0,0.02)] sm:p-10">
          <h2 className="text-[24px] font-bold tracking-[-0.025em] text-[#111111]">
            See what is hiding in your project
          </h2>
          <p className="mx-auto mt-2 max-w-md text-[14.5px] leading-[1.6] text-[var(--text-secondary)]">
            Try the planted sample Godot project in one click, no account required.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleTrySample}
              disabled={isScanning}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#181818] px-5 text-[14px] font-medium text-white shadow-sm transition-colors hover:bg-[#2a2a2a] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5 fill-none" strokeWidth={2.2} />
              {isScanning ? 'Scanning...' : 'Try sample Godot project'}
            </button>
            <Link
              href="/label/hollow-ruins"
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-white px-5 text-[14px] font-medium text-[var(--text-primary)] shadow-[0_1px_1px_rgba(0,0,0,0.03)] transition-colors hover:bg-neutral-50"
            >
              View sample label
              <ArrowRight className="h-4 w-4 text-[var(--text-secondary)]" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-5 text-[12.5px] text-[var(--text-muted)]">
          <div className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
            <Scan className="h-4 w-4 text-[var(--accent-teal)]" strokeWidth={2.2} />
            <span>Stowaway</span>
          </div>
          <p className="font-mono text-[11.5px]">
            Client-side scanning · 0 MB uploaded · Relative paths only
          </p>
        </div>
      </footer>
    </div>
  );
}
