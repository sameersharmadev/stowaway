'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, Folder, Scan } from 'lucide-react';
import { listSavedScans, type StoredScanRecord } from '../../lib/scan-store.ts';
import ThemeToggle from '../../components/ThemeToggle.tsx';

export default function SignInPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [savedScans, setSavedScans] = useState<StoredScanRecord[]>([]);

  useEffect(() => {
    setSavedScans(listSavedScans());
  }, []);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setNotice(
      'Cloud sign-in is not connected yet. Once AWS Amplify Gen 3 Better Auth is set up, this form will save your scans to PostgreSQL.',
    );
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight">
            <Scan className="h-[18px] w-[18px] text-[var(--accent-teal)]" strokeWidth={2.2} />
            <span>Stowaway</span>
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/"
              className="text-[13px] font-medium text-[var(--accent-teal)] hover:text-[var(--accent-teal-dark)]"
            >
              Back to scanner
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-md px-6 pb-20 pt-16">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
          <h1 className="text-[22px] font-bold tracking-[-0.025em] text-[#111111]">
            Sign in to Stowaway
          </h1>
          <p className="mt-1.5 text-[13.5px] leading-[1.5] text-[var(--text-secondary)]">
            Save scan digests, keep lockfile baselines, and publish public Asset Ingredient Labels.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="email" className="block text-[12.5px] font-medium text-[var(--text-primary)]">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@studio.dev"
                className="mt-1.5 h-10 w-full rounded-lg border border-[var(--border-strong)] bg-white px-3 text-[13.5px] focus:border-[var(--accent-teal)] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-[12.5px] font-medium text-[var(--text-primary)]">
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="mt-1.5 h-10 w-full rounded-lg border border-[var(--border-strong)] bg-white px-3 text-[13.5px] focus:border-[var(--accent-teal)] focus:outline-none"
              />
            </div>

            {notice && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12.5px] leading-[1.45] text-amber-900">
                {notice}
              </div>
            )}

            <button
              type="submit"
              className="h-10 w-full rounded-lg bg-[#181818] text-[13.5px] font-medium text-white transition-colors hover:bg-[#2a2a2a]"
            >
              Sign in
            </button>
          </form>

          <div className="mt-4 text-center">
            <Link
              href="/"
              className="text-[12.5px] font-medium text-[var(--accent-teal)] hover:underline"
            >
              Continue locally without an account
            </Link>
          </div>
        </div>

        {/* Saved local scans list */}
        <section className="mt-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
            Saved in this browser
          </h2>
          {savedScans.length === 0 ? (
            <p className="mt-2 text-[12.5px] text-[var(--text-muted)]">
              No scans saved yet. Try the sample Godot project to create one.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
              {savedScans.map((scan) => (
                <li key={scan.id} className="flex items-center justify-between py-2.5 text-[13px]">
                  <div className="flex items-center gap-2">
                    <Folder className="h-4 w-4 text-[var(--text-muted)]" />
                    <span className="font-mono text-[12.5px] font-medium">
                      {scan.session.projectName}
                    </span>
                  </div>
                  <Link
                    href={`/scans/${scan.id}`}
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent-teal)] hover:underline"
                  >
                    Open
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
