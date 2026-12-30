'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Scan } from 'lucide-react';
import TriageWorkspace from '../../../components/TriageWorkspace.tsx';
import {
  loadOrCreateScanRecord,
  updateStoredDisclosure,
  updateStoredScanItem,
  type StoredScanRecord,
} from '../../../lib/scan-store.ts';
import type { AssetStatus, DeclaredOrigin } from '../../../lib/types.ts';

export default function ScanDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const scanId = typeof params.id === 'string' ? params.id : '';

  const [record, setRecord] = useState<StoredScanRecord | null>(null);
  const [loading, setLoading] = useState(true);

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
        setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [scanId]);

  const handleUpdateItem = useCallback(
    (itemId: string, status: AssetStatus, declaredOrigin: DeclaredOrigin | null, note: string) => {
      const next = updateStoredScanItem(scanId, itemId, status, declaredOrigin, note);
      if (next) {
        setRecord(next);
      }
    },
    [scanId],
  );

  const handleSaveDisclosure = useCallback(
    (preGenerated: string, liveGenerated: string) => {
      if (!record) return;
      const next = updateStoredDisclosure(scanId, {
        preGenerated,
        liveGenerated,
        storeBlurb: record.disclosure.storeBlurb,
      });
      if (next) {
        setRecord(next);
      }
    },
    [record, scanId],
  );

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] text-[14px] text-[var(--text-muted)]">
        Loading local scan...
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
          <h1 className="text-[20px] font-semibold">Scan not found in this browser</h1>
          <p className="mt-2 text-[14px] leading-[1.55] text-[var(--text-secondary)]">
            Stowaway keeps scans locally on your device until cloud storage is connected. Run a new
            local scan or open the sample project.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/scans/hollow-ruins"
              className="rounded-md bg-[#141413] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#2a2a28]"
            >
              Open sample project
            </Link>
            <Link
              href="/"
              className="rounded-md border border-[var(--border-subtle)] bg-white px-4 py-2 text-[13px] font-medium text-[var(--text-primary)] hover:bg-neutral-50"
            >
              Back home
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <TriageWorkspace
      session={record.session}
      scanId={record.id}
      labelSlug={record.slug}
      initialDisclosure={record.disclosure}
      onUpdateItem={handleUpdateItem}
      onSaveDisclosure={handleSaveDisclosure}
      onBackHome={() => router.push('/')}
    />
  );
}
