-- Stowaway initial schema: scans, scan_assets, published_labels
-- Strictly follows Amplify Gen 3 RLS, owner_id (text), and column-level grant rules.

create table public.scans (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  project_name text not null,
  engine_hint text not null check (engine_hint in ('godot', 'unity', 'other')),
  summary_counts jsonb not null default '{}'::jsonb,
  coverage_stats jsonb not null default '{}'::jsonb,
  lockfile_baseline jsonb,
  disclosure_draft jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index scans_owner_id_idx on public.scans (owner_id);

create table public.scan_assets (
  id uuid primary key default gen_random_uuid(),
  scan_id uuid not null references public.scans(id) on delete cascade,
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  relative_path text not null check (relative_path not like '/%' and relative_path not like '%..%'),
  sha256 text,
  asset_kind text not null check (asset_kind in ('image', 'audio', 'code', 'model', 'other')),
  status text not null check (
    status in (
      'FLAGGED_METADATA',
      'FLAGGED_PLACEHOLDER',
      'FLAGGED_RUNTIME_AI',
      'HINT_CONTEXT_PATH',
      'LOCK_CHANGED',
      'SOURCE_PAIRED',
      'UNVERIFIED',
      'USER_DECLARED_HUMAN',
      'USER_DECLARED_AI',
      'DISMISSED_EXEMPT'
    )
  ),
  evidence jsonb not null default '[]'::jsonb,
  paired_source_path text,
  declared_origin text check (
    declared_origin is null or declared_origin in ('human', 'ai-gen', 'ai-edited', 'third-party', 'exempt')
  ),
  override_note text,
  updated_at timestamptz not null default now()
);

create index scan_assets_owner_id_idx on public.scan_assets (owner_id);
create index scan_assets_scan_id_idx on public.scan_assets (scan_id);

create table public.published_labels (
  id uuid primary key default gen_random_uuid(),
  scan_id uuid not null references public.scans(id) on delete cascade,
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  slug text not null unique,
  project_title text not null,
  engine_hint text not null check (engine_hint in ('godot', 'unity', 'other')),
  is_published boolean not null default false,
  public_summary jsonb not null default '{}'::jsonb,
  published_at timestamptz
);

create index published_labels_owner_id_idx on public.published_labels (owner_id);
create index published_labels_scan_id_idx on public.published_labels (scan_id);

-- Enable Row-Level Security on every table
alter table public.scans enable row level security;
alter table public.scan_assets enable row level security;
alter table public.published_labels enable row level security;

-- Lock down anon explicitly (zero access to private tables)
revoke all on public.scans from anon;
revoke all on public.scan_assets from anon;
revoke all on public.published_labels from anon;

-- Column-level grants for authenticated (never allow mutating owner_id or id)
grant select, delete on public.scans to authenticated;
grant insert (project_name, engine_hint, summary_counts, coverage_stats, lockfile_baseline, disclosure_draft)
  on public.scans to authenticated;
grant update (project_name, engine_hint, summary_counts, coverage_stats, lockfile_baseline, disclosure_draft, updated_at)
  on public.scans to authenticated;

grant select, delete on public.scan_assets to authenticated;
grant insert (scan_id, relative_path, sha256, asset_kind, status, evidence, paired_source_path, declared_origin, override_note)
  on public.scan_assets to authenticated;
grant update (relative_path, sha256, asset_kind, status, evidence, paired_source_path, declared_origin, override_note, updated_at)
  on public.scan_assets to authenticated;

grant select, delete on public.published_labels to authenticated;
grant insert (scan_id, slug, project_title, engine_hint, is_published, public_summary, published_at)
  on public.published_labels to authenticated;
grant update (slug, project_title, engine_hint, is_published, public_summary, published_at)
  on public.published_labels to authenticated;

-- Public read-only grant for anon on safe columns only (no owner_id, no scan_id, no internal paths)
grant select (slug, project_title, engine_hint, public_summary, published_at)
  on public.published_labels to anon;

-- RLS policies: public.scans
create policy scans_select_own on public.scans
  for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy scans_insert_own on public.scans
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy scans_update_own on public.scans
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy scans_delete_own on public.scans
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- RLS policies: public.scan_assets
create policy scan_assets_select_own on public.scan_assets
  for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy scan_assets_insert_own on public.scan_assets
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy scan_assets_update_own on public.scan_assets
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy scan_assets_delete_own on public.scan_assets
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- RLS policies: public.published_labels
create policy published_labels_select_own on public.published_labels
  for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy published_labels_select_public on public.published_labels
  for select to anon
  using (is_published = true);

create policy published_labels_insert_own on public.published_labels
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy published_labels_update_own on public.published_labels
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy published_labels_delete_own on public.published_labels
  for delete to authenticated
  using ((select auth.uid()) = owner_id);
