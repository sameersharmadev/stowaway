import assert from 'node:assert/strict';
import { createClient } from '@aws-amplifygen3/backend-client-js';

/**
 * 2-user + anon RLS isolation integration test for Stowaway.
 * Run against a running local stack (aws amplifygen3 local run):
 *   AMPLIFY_BACKEND_URL=http://127.0.0.1:<port> \
 *   AMPLIFY_BACKEND_PUBLISHABLE_KEY=hpk_v1.local \
 *   node src/tests/rls.test.ts
 */
const url = process.env.AMPLIFY_BACKEND_URL;
const publishableKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;

if (!url || !publishableKey) {
  console.error(
    'Missing AMPLIFY_BACKEND_URL or AMPLIFY_BACKEND_PUBLISHABLE_KEY. Start the local stack with `aws amplifygen3 local run` first.',
  );
  process.exit(1);
}

const makeEmail = (tag: string) => `stowaway-${tag}-${Date.now()}@example.com`;
const password = 'TestPassword!12345';

async function main() {
  const anon = createClient(url!, publishableKey!);
  const userA = createClient(url!, publishableKey!);
  const userB = createClient(url!, publishableKey!);

  const emailA = makeEmail('a');
  const emailB = makeEmail('b');

  // Sign up User A and User B
  const signUpA = await userA.auth.signUp.email({ email: emailA, password, name: 'User A' });
  assert.equal(signUpA.error, null, `User A signUp failed: ${JSON.stringify(signUpA.error)}`);

  const signUpB = await userB.auth.signUp.email({ email: emailB, password, name: 'User B' });
  assert.equal(signUpB.error, null, `User B signUp failed: ${JSON.stringify(signUpB.error)}`);

  // 1. User A inserts own scan
  const insertScan = await userA
    .from('scans')
    .insert({
      project_name: 'hollow-ruins-rls-test',
      engine_hint: 'godot',
      summary_counts: { total: 42 },
      coverage_stats: { pngs: 18 },
      disclosure_draft: {},
    })
    .select()
    .single();
  assert.equal(insertScan.error, null, `Insert scan failed: ${JSON.stringify(insertScan.error)}`);
  const scanId = (insertScan.data as { id: string }).id;

  // 2. User A reads own scan (1 row); User B gets 0 rows; anon denied or 0 rows
  const aRead = await userA.from('scans').select('id').eq('id', scanId);
  assert.equal(aRead.error, null);
  assert.equal(aRead.data?.length, 1, 'User A should read own scan');

  const bRead = await userB.from('scans').select('id').eq('id', scanId);
  assert.equal(bRead.error, null);
  assert.equal(bRead.data?.length, 0, 'User B must see 0 rows for User A scan');

  const anonRead = await anon.from('scans').select('id').eq('id', scanId);
  assert.ok(
    anonRead.error !== null || (anonRead.data?.length ?? 0) === 0,
    'anon must not read private scans',
  );

  // 3. User A updates own scan (SELECT + UPDATE policies must return updated row)
  const aUpdate = await userA
    .from('scans')
    .update({ project_name: 'hollow-ruins-updated' })
    .eq('id', scanId)
    .select();
  assert.equal(aUpdate.error, null);
  assert.equal(aUpdate.data?.length, 1, 'User A update should return 1 updated row');

  // 4. User B cannot update User A scan
  const bUpdate = await userB
    .from('scans')
    .update({ project_name: 'hacked' })
    .eq('id', scanId)
    .select();
  assert.equal(bUpdate.data?.length ?? 0, 0, 'User B update must affect 0 rows');

  // 5. Published labels: anon reads published=true safe columns only, 0 rows for unpublished
  const slugPub = `pub-${Date.now()}`;
  const slugDraft = `draft-${Date.now()}`;

  const pubInsert = await userA
    .from('published_labels')
    .insert({
      scan_id: scanId,
      slug: slugPub,
      project_title: 'Hollow Ruins',
      engine_hint: 'godot',
      is_published: true,
      public_summary: { total: 42 },
      published_at: new Date().toISOString(),
    })
    .select();
  assert.equal(pubInsert.error, null);

  const draftInsert = await userA
    .from('published_labels')
    .insert({
      scan_id: scanId,
      slug: slugDraft,
      project_title: 'Secret Game',
      engine_hint: 'unity',
      is_published: false,
      public_summary: { total: 10 },
    })
    .select();
  assert.equal(draftInsert.error, null);

  const anonPub = await anon
    .from('published_labels')
    .select('slug, project_title, engine_hint, public_summary, published_at')
    .eq('slug', slugPub);
  assert.equal(anonPub.error, null, `anon published read failed: ${JSON.stringify(anonPub.error)}`);
  assert.equal(anonPub.data?.length, 1, 'anon should read published label');

  const anonDraft = await anon
    .from('published_labels')
    .select('slug, project_title, engine_hint, public_summary, published_at')
    .eq('slug', slugDraft);
  assert.equal(anonDraft.error, null);
  assert.equal(anonDraft.data?.length, 0, 'anon must see 0 rows for unpublished label');

  // Clean up test scan (cascades assets and labels)
  await userA.from('scans').delete().eq('id', scanId);
  console.log('RLS isolation tests passed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
