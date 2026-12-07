import assert from 'node:assert/strict';
import test from 'node:test';
import { validateActions, type ObsAction } from '../src/obs/actions.js';
import type { ObsInventory } from '../src/obs/inventory.js';

function makeInventory(overrides: Partial<ObsInventory> = {}): ObsInventory {
  return {
    obsVersion: '31.0.0',
    websocketVersion: '5.5.0',
    studioModeEnabled: true,
    currentProgramSceneName: 'Programa Principal',
    currentPreviewSceneName: 'Entrevista',
    currentSceneCollectionName: 'Default',
    sceneCollections: ['Default'],
    currentProfileName: 'Principal',
    profiles: ['Principal', 'Directo 1080p'],
    outputMode: 'Simple',
    videoBitrateKbps: 6000,
    audioBitrateKbps: 160,
    currentTransitionName: 'Desvanecimiento',
    currentTransitionDurationMs: 300,
    transitions: ['Desvanecimiento', 'Corte'],
    recordDirectory: 'C:\\Videos',
    video: {
      baseWidth: 1920,
      baseHeight: 1080,
      outputWidth: 1920,
      outputHeight: 1080,
      fpsNumerator: 60,
      fpsDenominator: 1,
    },
    outputs: {
      streaming: false,
      recording: false,
      recordingPaused: false,
      virtualCam: false,
      replayBuffer: false,
    },
    inputKinds: ['text_gdiplus_v3', 'color_source_v3', 'browser_source'],
    filterKinds: ['noise_suppress_filter_v2', 'compressor_filter', 'gain_filter'],
    inputs: [],
    scenes: [
      { sceneName: 'Programa Principal', items: [] },
      { sceneName: 'Entrevista', items: [] },
    ],
    ...overrides,
  };
}

test('permite editar una escena que esta en Previo en Modo Estudio', () => {
  const actions: ObsAction[] = [
    { kind: 'create_text', scene: 'Entrevista', source: 'Rotulo', text: 'Hola mundo' },
    { kind: 'set_preview_scene', scene: 'Entrevista' },
  ];
  const result = validateActions(actions, makeInventory());
  assert.equal(result.valid, true);
  assert.equal(result.errors.length, 0);
  assert.equal(result.requiresProgramOverride, false);
});

test('bloquea editar la escena actualmente en Programa cuando Modo Estudio esta activo', () => {
  const actions: ObsAction[] = [
    { kind: 'create_text', scene: 'Programa Principal', source: 'Aviso', text: 'En vivo' },
  ];
  const result = validateActions(actions, makeInventory());
  assert.equal(result.valid, false);
  assert.equal(result.requiresProgramOverride, true);
  assert.match(result.errors[0], /Programa/);
});

test('permite mutar Programa cuando allowProgramMutation esta activo', () => {
  const actions: ObsAction[] = [
    { kind: 'set_program_scene', scene: 'Entrevista' },
  ];
  const blocked = validateActions(actions, makeInventory());
  assert.equal(blocked.valid, false);
  assert.equal(blocked.requiresProgramOverride, true);

  const allowed = validateActions(actions, makeInventory(), { allowProgramMutation: true });
  assert.equal(allowed.valid, true);
});

test('bloquea cambios de video cuando hay emision o grabacion activa', () => {
  const actions: ObsAction[] = [
    { kind: 'set_video_settings', outputWidth: 1280, outputHeight: 720 },
  ];
  const result = validateActions(
    actions,
    makeInventory({
      outputs: { streaming: true, recording: false, recordingPaused: false, virtualCam: false, replayBuffer: false },
    }),
  );
  assert.equal(result.valid, false);
  assert.match(result.errors[0], /emision o grabacion activa/);
});

test('rechaza volumen fuera de rango permitido', () => {
  const actions: ObsAction[] = [
    { kind: 'set_audio_volume', source: 'Mic', volumeDb: 35 },
  ];
  const result = validateActions(actions, makeInventory());
  assert.equal(result.valid, false);
});

test('upsert_filter valida un filterKind disponible en OBS', () => {
  const actions: ObsAction[] = [
    {
      kind: 'upsert_filter',
      source: 'Mic/Aux',
      filterName: 'Supresion de ruido',
      filterKind: 'noise_suppress_filter_v2',
      settings: { method: 'rnnoise' },
    },
  ];
  const result = validateActions(actions, makeInventory());
  assert.equal(result.valid, true);
  assert.equal(result.errors.length, 0);
});

test('upsert_filter rechaza un filterKind desconocido', () => {
  const actions: ObsAction[] = [
    {
      kind: 'upsert_filter',
      source: 'Mic/Aux',
      filterName: 'Filtro inexistente',
      filterKind: 'filtro_inventado',
    },
  ];
  const result = validateActions(actions, makeInventory());
  assert.equal(result.valid, false);
  assert.match(result.errors[0], /no esta disponible en OBS/);
});

test('set_bitrate funciona en modo Simple sin salida activa y bloquea en directo o modo Advanced', () => {
  const ok = validateActions([{ kind: 'set_bitrate', videoBitrateKbps: 8000, audioBitrateKbps: 192 }], makeInventory());
  assert.equal(ok.valid, true);

  const liveBlocked = validateActions(
    [{ kind: 'set_bitrate', videoBitrateKbps: 4500 }],
    makeInventory({
      outputs: { streaming: true, recording: false, recordingPaused: false, virtualCam: false, replayBuffer: false },
    }),
  );
  assert.equal(liveBlocked.valid, false);

  const advBlocked = validateActions(
    [{ kind: 'set_bitrate', videoBitrateKbps: 4500 }],
    makeInventory({ outputMode: 'Advanced' }),
  );
  assert.equal(advBlocked.valid, false);
  assert.match(advBlocked.errors[0], /Sencillo/);
});

test('set_profile y create_input validan existencia de perfil e inputKind', () => {
  const badProfile = validateActions([{ kind: 'set_profile', profileName: 'NoExiste' }], makeInventory());
  assert.equal(badProfile.valid, false);

  const goodProfile = validateActions([{ kind: 'set_profile', profileName: 'Directo 1080p' }], makeInventory());
  assert.equal(goodProfile.valid, true);

  const badInput = validateActions(
    [{ kind: 'create_input', scene: 'Entrevista', source: 'Cam', inputKind: 'fake_input' }],
    makeInventory(),
  );
  assert.equal(badInput.valid, false);
});
