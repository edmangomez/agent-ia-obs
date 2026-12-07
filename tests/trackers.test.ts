import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { TrackerStore, sanitizeTrackerId } from '../src/trackers/store.js';

test('sanitizeTrackerId normaliza slugs', () => {
  assert.equal(sanitizeTrackerId(' Meta Subs Twitch! '), 'meta-subs-twitch');
  assert.throws(() => sanitizeTrackerId('   '));
});

test('TrackerStore crea, actualiza con delta, lista y elimina trackers', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'obs-trackers-test-'));
  try {
    const store = new TrackerStore(dir);

    const created = await store.upsert('meta-subs', {
      title: 'Meta de Suscriptores',
      type: 'goal',
      theme: 'gaming',
      accentColor: '#10b981',
      data: { current: 40, target: 100, unit: 'subs' },
    });
    assert.equal(created.id, 'meta-subs');
    assert.equal(created.data.current, 40);

    const updated = await store.patch('meta-subs', { delta: 5 });
    assert.equal(updated.data.current, 45);

    const list = await store.list();
    assert.equal(list.length, 1);
    assert.equal(list[0].data.current, 45);

    const removed = await store.remove('meta-subs');
    assert.equal(removed, true);
    assert.equal((await store.list()).length, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
