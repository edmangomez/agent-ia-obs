import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { GraphicsStore, sanitizeGraphicId } from '../src/graphics/store.js';

test('sanitizeGraphicId limpia caracteres no validos', () => {
  assert.equal(sanitizeGraphicId('  Lower Third / Invitado 1! '), 'lower-third-invitado-1');
  assert.throws(() => sanitizeGraphicId('   '));
});

test('GraphicsStore guarda versiones, lista y restaura una version anterior', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'obs-graphics-test-'));
  try {
    const store = new GraphicsStore(dir);

    const v1 = await store.upsert('cortinilla-inicio', {
      title: 'Cortinilla v1',
      html: '<div>Comenzamos pronto</div>',
      css: 'div { color: white; }',
      width: 1920,
      height: 1080,
    });
    assert.equal(v1.current.version, 1);
    assert.equal(v1.history.length, 0);

    const v2 = await store.upsert('cortinilla-inicio', {
      title: 'Cortinilla v2',
      html: '<div>Ya casi estamos</div>',
      css: 'div { color: yellow; }',
    });
    assert.equal(v2.current.version, 2);
    assert.equal(v2.history.length, 1);

    const list = await store.list();
    assert.equal(list.length, 1);
    assert.equal(list[0].id, 'cortinilla-inicio');
    assert.equal(list[0].version, 2);

    const v3 = await store.restore('cortinilla-inicio');
    assert.equal(v3.current.version, 3);
    assert.equal(v3.current.title, 'Cortinilla v1');
    assert.equal(v3.current.html, '<div>Comenzamos pronto</div>');
    assert.equal(v3.history.length, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
