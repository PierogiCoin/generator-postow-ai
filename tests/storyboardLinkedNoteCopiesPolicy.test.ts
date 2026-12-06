import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { expect, it } from 'vitest';

const migrations = [
  '20261127110000_storyboard_export_names.sql',
  '20261127113000_storyboard_export_notes.sql',
  '20261127123000_storyboard_export_note_resolution.sql',
  '20261127133000_storyboard_export_note_origin.sql',
  '20261128150000_storyboard_linked_note_copies.sql',
  '20261128190000_storyboard_export_note_scene.sql',
];

it('allows direct linked copies once and keeps independent same-project copies', { timeout: 30_000 }, async () => {
  const db = new PGlite();
  const owner = '11111111-1111-4111-8111-111111111111';
  const source = '22222222-2222-4222-8222-222222222222';
  const revision = '33333333-3333-4333-8333-333333333333';
  const unrelated = '44444444-4444-4444-8444-444444444444';
  const note = '55555555-5555-4555-8555-555555555555';
  const sameProject = '66666666-6666-4666-8666-666666666666';
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      grant usage on schema auth to authenticated;
      create table public.generated_content (id uuid primary key, user_id text, content_type text, metadata jsonb, created_at timestamptz default now());
      grant select on public.generated_content to authenticated;
      insert into auth.users values ('${owner}');
    `);
    for (const file of migrations) await db.exec(readFileSync('supabase/migrations/' + file, 'utf8'));
    const writeAsset = (id: string, storyboardId: string, sourceId?: string) =>
      db.query("insert into public.generated_content(id,user_id,content_type,metadata) values($1,$2,'video',$3)", [
        id, owner, JSON.stringify({ storyboardId, assetKind: 'remotion-export', createdBy: 'storyboard-montage',
          ...(sourceId && { sourceVersion: { id: sourceId } }) }),
      ]);
    await writeAsset(source, 'original');
    await writeAsset(revision, 'new-draft', source);
    await writeAsset(unrelated, 'unrelated');
    await writeAsset(sameProject, 'original');
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [owner]);
    await db.exec('set role authenticated');
    await db.query("insert into public.storyboard_export_notes (id,export_id,user_id,position_ms,body) values ($1,$2,$3,2700,'uwaga')", [note, source, owner]);
    const copy = (target: string, time: number) => db.query(
      "insert into public.storyboard_export_notes (export_id,user_id,position_ms,body,copied_from_note_id) values($1,$2,$3,'uwaga',$4) returning linked_version_copy,copy_source",
      [target, owner, time, note],
    );
    expect((await copy(revision, 900)).rows[0]).toMatchObject({ linked_version_copy: true, copy_source: { exportId: source, positionMs: 2700 } });
    await expect(copy(revision, 1000)).rejects.toMatchObject({ code: '23505' });
    await expect(copy(unrelated, 900)).rejects.toMatchObject({ code: '23514' });
    expect((await copy(sameProject, 900)).rows[0]).toMatchObject({ linked_version_copy: false });
    expect((await copy(sameProject, 1000)).rows[0]).toMatchObject({ linked_version_copy: false });
    const assign = (sceneId: number | null) => db.query(
      'update public.storyboard_export_notes set scene_id=$1 where id=$2 returning scene_id, position_ms', [sceneId, note],
    );
    expect((await assign(2)).rows).toEqual([{ scene_id: 2, position_ms: 2700 }]);
    await expect(assign(0)).rejects.toMatchObject({ code: '23514' });
    await expect(db.query('update public.storyboard_export_notes set position_ms=1 where id=$1', [note]))
      .rejects.toMatchObject({ code: '42501' });
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [unrelated]);
    expect((await assign(3)).rows).toEqual([]);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
    expect((await assign(null)).rows).toEqual([{ scene_id: null, position_ms: 2700 }]);
  } finally { await db.close(); }
});
