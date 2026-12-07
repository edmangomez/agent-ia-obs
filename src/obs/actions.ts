import { z } from 'zod';
import { GraphicsStore, sanitizeGraphicId } from '../graphics/store.js';
import { TrackerStore } from '../trackers/store.js';
import type { ObsClient } from './client.js';
import type { ObsInventory } from './inventory.js';

export const ObsActionSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('create_scene'),
    scene: z.string().min(1),
  }),
  z.object({
    kind: z.literal('set_studio_mode'),
    enabled: z.boolean(),
  }),
  z.object({
    kind: z.literal('set_preview_scene'),
    scene: z.string().min(1),
  }),
  z.object({
    kind: z.literal('set_program_scene'),
    scene: z.string().min(1),
  }),
  z.object({
    kind: z.literal('add_existing_source'),
    scene: z.string().min(1),
    source: z.string().min(1),
  }),
  z.object({
    kind: z.literal('create_text'),
    scene: z.string().min(1),
    source: z.string().min(1),
    text: z.string(),
    fontSize: z.number().int().min(8).max(400).optional(),
    color: z.string().optional(),
  }),
  z.object({
    kind: z.literal('create_color'),
    scene: z.string().min(1),
    source: z.string().min(1),
    color: z.string().min(4),
    width: z.number().int().min(1).max(7680).optional(),
    height: z.number().int().min(1).max(4320).optional(),
  }),
  z.object({
    kind: z.literal('create_browser_source'),
    scene: z.string().min(1),
    source: z.string().min(1),
    url: z.string().url(),
    width: z.number().int().min(1).max(7680).optional(),
    height: z.number().int().min(1).max(4320).optional(),
  }),
  z.object({
    kind: z.literal('set_transform'),
    scene: z.string().min(1),
    source: z.string().min(1),
    x: z.number().optional(),
    y: z.number().optional(),
    scaleX: z.number().positive().optional(),
    scaleY: z.number().positive().optional(),
    fit: z.enum(['stretch', 'contain']).optional(),
  }),
  z.object({
    kind: z.literal('set_visibility'),
    scene: z.string().min(1),
    source: z.string().min(1),
    visible: z.boolean(),
  }),
  z.object({
    kind: z.literal('set_audio_volume'),
    source: z.string().min(1),
    volumeDb: z.number().min(-100).max(20),
  }),
  z.object({
    kind: z.literal('set_audio_mute'),
    source: z.string().min(1),
    muted: z.boolean(),
  }),
  z.object({
    kind: z.literal('set_video_settings'),
    baseWidth: z.number().int().min(64).max(7680).optional(),
    baseHeight: z.number().int().min(64).max(4320).optional(),
    outputWidth: z.number().int().min(64).max(7680).optional(),
    outputHeight: z.number().int().min(64).max(4320).optional(),
    fpsNumerator: z.number().int().min(1).max(240).optional(),
    fpsDenominator: z.number().int().min(1).max(1001).optional(),
  }),
  z.object({
    kind: z.literal('upsert_graphic'),
    scene: z.string().min(1),
    source: z.string().min(1),
    graphicId: z.string().min(1),
    title: z.string().min(1),
    html: z.string().min(1),
    css: z.string().optional(),
    js: z.string().optional(),
    width: z.number().int().min(64).max(7680).optional(),
    height: z.number().int().min(64).max(4320).optional(),
  }),
  z.object({
    kind: z.literal('restore_graphic'),
    scene: z.string().min(1),
    source: z.string().min(1),
    graphicId: z.string().min(1),
    version: z.number().int().positive().optional(),
  }),
  z.object({
    kind: z.literal('output_control'),
    target: z.enum(['stream', 'record', 'virtualcam', 'replaybuffer']),
    action: z.enum(['start', 'stop']),
  }),
  z.object({
    kind: z.literal('set_bitrate'),
    videoBitrateKbps: z.number().int().min(50).max(300000).optional(),
    audioBitrateKbps: z.number().int().min(32).max(320).optional(),
  }),
  z.object({
    kind: z.literal('set_profile'),
    profileName: z.string().min(1),
  }),
  z.object({
    kind: z.literal('set_scene_collection'),
    collectionName: z.string().min(1),
  }),
  z.object({
    kind: z.literal('set_transition'),
    transitionName: z.string().min(1).optional(),
    durationMs: z.number().int().min(50).max(20000).optional(),
  }),
  z.object({
    kind: z.literal('set_record_directory'),
    directory: z.string().min(1),
  }),
  z.object({
    kind: z.literal('set_audio_monitor'),
    source: z.string().min(1),
    monitorType: z.enum(['none', 'monitor_only', 'monitor_and_output']),
  }),
  z.object({
    kind: z.literal('set_audio_sync_offset'),
    source: z.string().min(1),
    offsetMs: z.number().int().min(-950).max(20000),
  }),
  z.object({
    kind: z.literal('create_input'),
    scene: z.string().min(1),
    source: z.string().min(1),
    inputKind: z.string().min(1),
    settings: z.record(z.unknown()).optional(),
  }),
  z.object({
    kind: z.literal('set_input_settings'),
    source: z.string().min(1),
    settings: z.record(z.unknown()),
    overlay: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('upsert_tracker'),
    scene: z.string().min(1),
    source: z.string().min(1),
    trackerId: z.string().min(1),
    title: z.string().min(1),
    type: z.enum(['goal', 'counter', 'scoreboard', 'timer', 'custom']),
    theme: z.enum(['broadcast', 'minimal', 'gaming']).optional(),
    accentColor: z.string().optional(),
    width: z.number().int().min(120).max(3840).optional(),
    height: z.number().int().min(60).max(2160).optional(),
    data: z.record(z.unknown()).optional(),
  }),
  z.object({
    kind: z.literal('update_tracker'),
    trackerId: z.string().min(1),
    delta: z.number().optional(),
    title: z.string().optional(),
    accentColor: z.string().optional(),
    theme: z.enum(['broadcast', 'minimal', 'gaming']).optional(),
    data: z.record(z.unknown()).optional(),
  }),
  z.object({
    kind: z.literal('upsert_filter'),
    source: z.string().min(1),
    filterName: z.string().min(1),
    filterKind: z.string().min(1),
    settings: z.record(z.unknown()).optional(),
    enabled: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('set_filter_enabled'),
    source: z.string().min(1),
    filterName: z.string().min(1),
    enabled: z.boolean(),
  }),
  z.object({
    kind: z.literal('remove_filter'),
    source: z.string().min(1),
    filterName: z.string().min(1),
  }),
]);

export type ObsAction = z.infer<typeof ObsActionSchema>;

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  requiresProgramOverride: boolean;
}

export interface AppliedActionResult {
  index: number;
  kind: ObsAction['kind'];
  summary: string;
}

export interface ExecuteActionsResult {
  ok: boolean;
  validation: ValidationResult;
  applied: AppliedActionResult[];
  error?: string;
}

function parseHexColorToObsAbgr(hex: string): number {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(clean)) {
    throw new Error(`Color hexadecimal invalido "${hex}". Usa #RRGGBB o #RRGGBBAA.`);
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const a = clean.length === 8 ? parseInt(clean.slice(6, 8), 16) : 255;
  return (((a << 24) | (b << 16) | (g << 8) | r) >>> 0);
}

function pickTextInputKind(inputKinds: string[]): string {
  if (inputKinds.includes('text_gdiplus_v3')) return 'text_gdiplus_v3';
  if (inputKinds.includes('text_gdiplus_v2')) return 'text_gdiplus_v2';
  if (inputKinds.includes('text_ft2_source_v2')) return 'text_ft2_source_v2';
  return 'text_gdiplus_v3';
}

function pickColorInputKind(inputKinds: string[]): string {
  if (inputKinds.includes('color_source_v3')) return 'color_source_v3';
  if (inputKinds.includes('color_source_v2')) return 'color_source_v2';
  return 'color_source_v3';
}

function actionTouchesScene(action: ObsAction): string | null {
  switch (action.kind) {
    case 'add_existing_source':
    case 'create_text':
    case 'create_color':
    case 'create_browser_source':
    case 'create_input':
    case 'set_transform':
    case 'set_visibility':
    case 'upsert_graphic':
    case 'restore_graphic':
    case 'upsert_tracker':
      return action.scene;
    default:
      return null;
  }
}

export function validateActions(
  actions: ObsAction[],
  inventory: ObsInventory,
  options: { allowProgramMutation?: boolean } = {},
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  let requiresProgramOverride = false;
  const allowProgram = Boolean(options.allowProgramMutation);
  const outputActive = inventory.outputs.streaming || inventory.outputs.recording;

  for (let i = 0; i < actions.length; i += 1) {
    const action = actions[i];
    const parsed = ObsActionSchema.safeParse(action);
    if (!parsed.success) {
      errors.push(`Paso ${i + 1}: formato de accion invalido.`);
      continue;
    }

    if (action.kind === 'set_program_scene' && !allowProgram) {
      requiresProgramOverride = true;
      errors.push(
        `Paso ${i + 1} (${action.kind}): cambiar la escena en Programa ("${action.scene}") requiere autorizacion explicita.`,
      );
    }

    const touchedScene = actionTouchesScene(action);
    if (
      touchedScene &&
      inventory.studioModeEnabled &&
      touchedScene === inventory.currentProgramSceneName &&
      !allowProgram
    ) {
      requiresProgramOverride = true;
      errors.push(
        `Paso ${i + 1} (${action.kind}): modifica la escena actualmente en Programa ("${touchedScene}") con Modo Estudio activo. Activa el permiso para Programa o trabaja en una escena en Previo.`,
      );
    }

    if (
      (action.kind === 'set_video_settings' ||
        action.kind === 'set_bitrate' ||
        action.kind === 'set_profile' ||
        action.kind === 'set_scene_collection' ||
        action.kind === 'set_record_directory') &&
      outputActive
    ) {
      errors.push(
        `Paso ${i + 1} (${action.kind}): no se puede modificar mientras hay emision o grabacion activa.`,
      );
    }

    if (action.kind === 'set_bitrate') {
      if (action.videoBitrateKbps === undefined && action.audioBitrateKbps === undefined) {
        errors.push(`Paso ${i + 1} (set_bitrate): indica videoBitrateKbps y/o audioBitrateKbps.`);
      }
      if (inventory.outputMode && inventory.outputMode !== 'Simple') {
        errors.push(
          `Paso ${i + 1} (set_bitrate): el cambio de bitrate via WebSocket requiere modo de salida Sencillo (Simple) en OBS.`,
        );
      }
    }

    if (
      action.kind === 'set_profile' &&
      inventory.profiles.length > 0 &&
      !inventory.profiles.includes(action.profileName)
    ) {
      errors.push(`Paso ${i + 1} (set_profile): el perfil "${action.profileName}" no existe en OBS.`);
    }

    if (
      action.kind === 'set_scene_collection' &&
      inventory.sceneCollections.length > 0 &&
      !inventory.sceneCollections.includes(action.collectionName)
    ) {
      errors.push(
        `Paso ${i + 1} (set_scene_collection): la coleccion "${action.collectionName}" no existe en OBS.`,
      );
    }

    if (
      action.kind === 'set_transition' &&
      action.transitionName &&
      inventory.transitions.length > 0 &&
      !inventory.transitions.includes(action.transitionName)
    ) {
      errors.push(
        `Paso ${i + 1} (set_transition): la transicion "${action.transitionName}" no existe en OBS.`,
      );
    }

    if (
      action.kind === 'create_input' &&
      inventory.inputKinds.length > 0 &&
      !inventory.inputKinds.includes(action.inputKind)
    ) {
      errors.push(
        `Paso ${i + 1} (create_input): el tipo de fuente "${action.inputKind}" no esta disponible en OBS.`,
      );
    }

    if (action.kind === 'set_audio_volume' && (action.volumeDb < -100 || action.volumeDb > 20)) {
      errors.push(`Paso ${i + 1} (set_audio_volume): el volumen debe estar entre -100 y 20 dB.`);
    }

    if (action.kind === 'output_control' && action.action === 'start' && action.target === 'stream') {
      warnings.push(`Paso ${i + 1}: iniciara la emision en directo en OBS.`);
    }

    if (
      action.kind === 'upsert_filter' &&
      inventory.filterKinds.length > 0 &&
      !inventory.filterKinds.includes(action.filterKind)
    ) {
      errors.push(
        `Paso ${i + 1} (upsert_filter): el tipo de filtro "${action.filterKind}" no esta disponible en OBS.`,
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    requiresProgramOverride,
  };
}

async function ensureScene(obs: ObsClient, sceneName: string): Promise<void> {
  const list = await obs.request<{ scenes: Array<{ sceneName: string }> }>('GetSceneList');
  if (!list.scenes.some((s) => s.sceneName === sceneName)) {
    await obs.request('CreateScene', { sceneName });
  }
}

async function getSceneItemId(obs: ObsClient, sceneName: string, sourceName: string): Promise<number> {
  const res = await obs.request<{ sceneItemId: number }>('GetSceneItemId', {
    sceneName,
    sourceName,
  });
  return res.sceneItemId;
}

async function ensureSceneItemExists(
  obs: ObsClient,
  sceneName: string,
  sourceName: string,
): Promise<number> {
  try {
    return await getSceneItemId(obs, sceneName, sourceName);
  } catch {
    const res = await obs.request<{ sceneItemId: number }>('CreateSceneItem', {
      sceneName,
      sourceName,
      sceneItemEnabled: true,
    });
    return res.sceneItemId;
  }
}

export async function executeActions(
  obs: ObsClient,
  actions: ObsAction[],
  inventory: ObsInventory,
  graphicsStore: GraphicsStore,
  trackerStore: TrackerStore,
  serverBaseUrl: string,
  options: { allowProgramMutation?: boolean } = {},
): Promise<ExecuteActionsResult> {
  const validation = validateActions(actions, inventory, options);
  if (!validation.valid) {
    return {
      ok: false,
      validation,
      applied: [],
      error: validation.errors.join(' '),
    };
  }

  const applied: AppliedActionResult[] = [];
  const inputExists = (name: string) => inventory.inputs.some((i) => i.inputName === name);

  for (let i = 0; i < actions.length; i += 1) {
    const action = actions[i];

    switch (action.kind) {
      case 'create_scene': {
        await ensureScene(obs, action.scene);
        applied.push({ index: i, kind: action.kind, summary: `Escena "${action.scene}" lista` });
        break;
      }

      case 'set_studio_mode': {
        await obs.request('SetStudioModeEnabled', { studioModeEnabled: action.enabled });
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Modo Estudio ${action.enabled ? 'activado' : 'desactivado'}`,
        });
        break;
      }

      case 'set_preview_scene': {
        await obs.request('SetCurrentPreviewScene', { sceneName: action.scene });
        applied.push({ index: i, kind: action.kind, summary: `Escena "${action.scene}" en Previo` });
        break;
      }

      case 'set_program_scene': {
        await obs.request('SetCurrentProgramScene', { sceneName: action.scene });
        applied.push({ index: i, kind: action.kind, summary: `Escena "${action.scene}" en Programa` });
        break;
      }

      case 'add_existing_source': {
        await ensureScene(obs, action.scene);
        await ensureSceneItemExists(obs, action.scene, action.source);
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Fuente "${action.source}" anadida a "${action.scene}"`,
        });
        break;
      }

      case 'create_text': {
        await ensureScene(obs, action.scene);
        const settings: Record<string, unknown> = {
          text: action.text,
        };
        if (action.fontSize) {
          settings.font = { face: 'Arial', size: action.fontSize, style: 'Regular' };
        }
        if (action.color) {
          settings.color = parseHexColorToObsAbgr(action.color);
        }
        if (inputExists(action.source)) {
          await obs.request('SetInputSettings', { inputName: action.source, inputSettings: settings, overlay: true });
          await ensureSceneItemExists(obs, action.scene, action.source);
        } else {
          await obs.request('CreateInput', {
            sceneName: action.scene,
            inputName: action.source,
            inputKind: pickTextInputKind(inventory.inputKinds),
            inputSettings: settings,
            sceneItemEnabled: true,
          });
        }
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Texto "${action.source}" actualizado en "${action.scene}"`,
        });
        break;
      }

      case 'create_color': {
        await ensureScene(obs, action.scene);
        const settings: Record<string, unknown> = {
          color: parseHexColorToObsAbgr(action.color),
          width: action.width ?? inventory.video.baseWidth,
          height: action.height ?? inventory.video.baseHeight,
        };
        if (inputExists(action.source)) {
          await obs.request('SetInputSettings', { inputName: action.source, inputSettings: settings, overlay: true });
          await ensureSceneItemExists(obs, action.scene, action.source);
        } else {
          await obs.request('CreateInput', {
            sceneName: action.scene,
            inputName: action.source,
            inputKind: pickColorInputKind(inventory.inputKinds),
            inputSettings: settings,
            sceneItemEnabled: true,
          });
        }
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Color "${action.source}" (${action.color}) en "${action.scene}"`,
        });
        break;
      }

      case 'create_browser_source': {
        await ensureScene(obs, action.scene);
        const settings: Record<string, unknown> = {
          url: action.url,
          width: action.width ?? inventory.video.baseWidth,
          height: action.height ?? inventory.video.baseHeight,
          shutdown: false,
          restart_when_active: false,
        };
        if (inputExists(action.source)) {
          await obs.request('SetInputSettings', { inputName: action.source, inputSettings: settings, overlay: true });
          await ensureSceneItemExists(obs, action.scene, action.source);
        } else {
          await obs.request('CreateInput', {
            sceneName: action.scene,
            inputName: action.source,
            inputKind: 'browser_source',
            inputSettings: settings,
            sceneItemEnabled: true,
          });
        }
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Browser Source "${action.source}" en "${action.scene}"`,
        });
        break;
      }

      case 'set_transform': {
        const sceneItemId = await getSceneItemId(obs, action.scene, action.source);
        const sceneItemTransform: Record<string, unknown> = {};
        if (action.x !== undefined) sceneItemTransform.positionX = action.x;
        if (action.y !== undefined) sceneItemTransform.positionY = action.y;
        if (action.scaleX !== undefined) sceneItemTransform.scaleX = action.scaleX;
        if (action.scaleY !== undefined) sceneItemTransform.scaleY = action.scaleY;
        if (action.fit === 'stretch') {
          sceneItemTransform.boundsType = 'OBS_BOUNDS_STRETCH';
          sceneItemTransform.boundsWidth = inventory.video.baseWidth;
          sceneItemTransform.boundsHeight = inventory.video.baseHeight;
          sceneItemTransform.positionX = action.x ?? 0;
          sceneItemTransform.positionY = action.y ?? 0;
        } else if (action.fit === 'contain') {
          sceneItemTransform.boundsType = 'OBS_BOUNDS_SCALE_INNER';
          sceneItemTransform.boundsWidth = inventory.video.baseWidth;
          sceneItemTransform.boundsHeight = inventory.video.baseHeight;
          sceneItemTransform.positionX = action.x ?? 0;
          sceneItemTransform.positionY = action.y ?? 0;
        }
        await obs.request('SetSceneItemTransform', {
          sceneName: action.scene,
          sceneItemId,
          sceneItemTransform,
        });
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Transformacion aplicada a "${action.source}" en "${action.scene}"`,
        });
        break;
      }

      case 'set_visibility': {
        const sceneItemId = await getSceneItemId(obs, action.scene, action.source);
        await obs.request('SetSceneItemEnabled', {
          sceneName: action.scene,
          sceneItemId,
          sceneItemEnabled: action.visible,
        });
        applied.push({
          index: i,
          kind: action.kind,
          summary: `"${action.source}" ${action.visible ? 'visible' : 'oculto'} en "${action.scene}"`,
        });
        break;
      }

      case 'set_audio_volume': {
        await obs.request('SetInputVolume', {
          inputName: action.source,
          inputVolumeDb: action.volumeDb,
        });
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Volumen de "${action.source}" a ${action.volumeDb} dB`,
        });
        break;
      }

      case 'set_audio_mute': {
        await obs.request('SetInputMute', {
          inputName: action.source,
          inputMuted: action.muted,
        });
        applied.push({
          index: i,
          kind: action.kind,
          summary: `"${action.source}" ${action.muted ? 'silenciado' : 'con audio activo'}`,
        });
        break;
      }

      case 'set_video_settings': {
        await obs.request('SetVideoSettings', {
          ...(action.baseWidth !== undefined ? { baseWidth: action.baseWidth } : {}),
          ...(action.baseHeight !== undefined ? { baseHeight: action.baseHeight } : {}),
          ...(action.outputWidth !== undefined ? { outputWidth: action.outputWidth } : {}),
          ...(action.outputHeight !== undefined ? { outputHeight: action.outputHeight } : {}),
          ...(action.fpsNumerator !== undefined ? { fpsNumerator: action.fpsNumerator } : {}),
          ...(action.fpsDenominator !== undefined ? { fpsDenominator: action.fpsDenominator } : {}),
        });
        applied.push({ index: i, kind: action.kind, summary: 'Ajustes de video actualizados' });
        break;
      }

      case 'upsert_graphic': {
        await ensureScene(obs, action.scene);
        const record = await graphicsStore.upsert(action.graphicId, {
          title: action.title,
          html: action.html,
          css: action.css,
          js: action.js,
          width: action.width ?? inventory.video.baseWidth,
          height: action.height ?? inventory.video.baseHeight,
        });
        const graphicUrl = `${serverBaseUrl}/graphic/${encodeURIComponent(record.id)}?v=${record.current.version}`;
        const settings: Record<string, unknown> = {
          url: graphicUrl,
          width: record.current.width,
          height: record.current.height,
          shutdown: false,
          restart_when_active: false,
        };
        if (inputExists(action.source)) {
          await obs.request('SetInputSettings', { inputName: action.source, inputSettings: settings, overlay: true });
          await ensureSceneItemExists(obs, action.scene, action.source);
        } else {
          await obs.request('CreateInput', {
            sceneName: action.scene,
            inputName: action.source,
            inputKind: 'browser_source',
            inputSettings: settings,
            sceneItemEnabled: true,
          });
        }
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Grafismo "${record.id}" v${record.current.version} en "${action.source}"`,
        });
        break;
      }

      case 'restore_graphic': {
        await ensureScene(obs, action.scene);
        const safeId = sanitizeGraphicId(action.graphicId);
        const record = await graphicsStore.restore(safeId, action.version);
        const graphicUrl = `${serverBaseUrl}/graphic/${encodeURIComponent(record.id)}?v=${record.current.version}`;
        const settings: Record<string, unknown> = {
          url: graphicUrl,
          width: record.current.width,
          height: record.current.height,
        };
        if (inputExists(action.source)) {
          await obs.request('SetInputSettings', { inputName: action.source, inputSettings: settings, overlay: true });
          await ensureSceneItemExists(obs, action.scene, action.source);
        } else {
          await obs.request('CreateInput', {
            sceneName: action.scene,
            inputName: action.source,
            inputKind: 'browser_source',
            inputSettings: settings,
            sceneItemEnabled: true,
          });
        }
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Grafismo "${record.id}" restaurado a v${record.current.version}`,
        });
        break;
      }

      case 'output_control': {
        const map = {
          stream: { start: 'StartStream', stop: 'StopStream', label: 'Emision' },
          record: { start: 'StartRecord', stop: 'StopRecord', label: 'Grabacion' },
          virtualcam: { start: 'StartVirtualCam', stop: 'StopVirtualCam', label: 'Camara virtual' },
          replaybuffer: { start: 'StartReplayBuffer', stop: 'StopReplayBuffer', label: 'Bufer de repeticion' },
        } as const;
        const entry = map[action.target];
        await obs.request(entry[action.action]);
        applied.push({
          index: i,
          kind: action.kind,
          summary: `${entry.label}: ${action.action === 'start' ? 'iniciada' : 'detenida'}`,
        });
        break;
      }

      case 'set_bitrate': {
        const parts: string[] = [];
        if (action.videoBitrateKbps !== undefined) {
          await obs.request('SetProfileParameter', {
            parameterCategory: 'SimpleOutput',
            parameterName: 'VBitrate',
            parameterValue: String(action.videoBitrateKbps),
          });
          parts.push(`video ${action.videoBitrateKbps} kbps`);
        }
        if (action.audioBitrateKbps !== undefined) {
          await obs.request('SetProfileParameter', {
            parameterCategory: 'SimpleOutput',
            parameterName: 'ABitrate',
            parameterValue: String(action.audioBitrateKbps),
          });
          parts.push(`audio ${action.audioBitrateKbps} kbps`);
        }
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Bitrate actualizado: ${parts.join(', ')}`,
        });
        break;
      }

      case 'set_profile': {
        await obs.request('SetCurrentProfile', { profileName: action.profileName });
        applied.push({ index: i, kind: action.kind, summary: `Perfil activo: "${action.profileName}"` });
        break;
      }

      case 'set_scene_collection': {
        await obs.request('SetCurrentSceneCollection', { sceneCollectionName: action.collectionName });
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Coleccion de escenas: "${action.collectionName}"`,
        });
        break;
      }

      case 'set_transition': {
        if (action.transitionName) {
          await obs.request('SetCurrentSceneTransition', { transitionName: action.transitionName });
        }
        if (action.durationMs !== undefined) {
          await obs.request('SetCurrentSceneTransitionDuration', { transitionDuration: action.durationMs });
        }
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Transicion actualizada${action.transitionName ? `: "${action.transitionName}"` : ''}${action.durationMs !== undefined ? ` (${action.durationMs} ms)` : ''}`,
        });
        break;
      }

      case 'set_record_directory': {
        await obs.request('SetRecordDirectory', { recordDirectory: action.directory });
        applied.push({ index: i, kind: action.kind, summary: `Carpeta de grabacion: "${action.directory}"` });
        break;
      }

      case 'set_audio_monitor': {
        const map = {
          none: 'OBS_MONITORING_TYPE_NONE',
          monitor_only: 'OBS_MONITORING_TYPE_MONITOR_ONLY',
          monitor_and_output: 'OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT',
        } as const;
        await obs.request('SetInputAudioMonitorType', {
          inputName: action.source,
          monitorType: map[action.monitorType],
        });
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Monitorizacion de "${action.source}": ${action.monitorType}`,
        });
        break;
      }

      case 'set_audio_sync_offset': {
        await obs.request('SetInputAudioSyncOffset', {
          inputName: action.source,
          inputAudioSyncOffset: action.offsetMs,
        });
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Retardo de audio de "${action.source}": ${action.offsetMs} ms`,
        });
        break;
      }

      case 'create_input': {
        await ensureScene(obs, action.scene);
        if (inputExists(action.source)) {
          if (action.settings) {
            await obs.request('SetInputSettings', {
              inputName: action.source,
              inputSettings: action.settings,
              overlay: true,
            });
          }
          await ensureSceneItemExists(obs, action.scene, action.source);
        } else {
          await obs.request('CreateInput', {
            sceneName: action.scene,
            inputName: action.source,
            inputKind: action.inputKind,
            inputSettings: action.settings ?? {},
            sceneItemEnabled: true,
          });
        }
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Fuente "${action.source}" (${action.inputKind}) en "${action.scene}"`,
        });
        break;
      }

      case 'set_input_settings': {
        await obs.request('SetInputSettings', {
          inputName: action.source,
          inputSettings: action.settings,
          overlay: action.overlay ?? true,
        });
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Ajustes actualizados en "${action.source}"`,
        });
        break;
      }

      case 'upsert_tracker': {
        await ensureScene(obs, action.scene);
        const record = await trackerStore.upsert(action.trackerId, {
          title: action.title,
          type: action.type,
          theme: action.theme,
          accentColor: action.accentColor,
          width: action.width,
          height: action.height,
          data: action.data,
        });
        const trackerUrl = `${serverBaseUrl}/tracker/${encodeURIComponent(record.id)}`;
        const settings: Record<string, unknown> = {
          url: trackerUrl,
          width: record.width,
          height: record.height,
          shutdown: false,
          restart_when_active: false,
        };
        if (inputExists(action.source)) {
          await obs.request('SetInputSettings', { inputName: action.source, inputSettings: settings, overlay: true });
          await ensureSceneItemExists(obs, action.scene, action.source);
        } else {
          await obs.request('CreateInput', {
            sceneName: action.scene,
            inputName: action.source,
            inputKind: 'browser_source',
            inputSettings: settings,
            sceneItemEnabled: true,
          });
        }
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Tracker "${record.id}" (${record.type}) listo en "${action.source}"`,
        });
        break;
      }

      case 'update_tracker': {
        const record = await trackerStore.patch(action.trackerId, {
          delta: action.delta,
          title: action.title,
          accentColor: action.accentColor,
          theme: action.theme,
          data: action.data,
        });
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Tracker "${record.id}" actualizado`,
        });
        break;
      }

      case 'upsert_filter': {
        const existing = await obs
          .request<{ filters: Array<{ filterName: string }> }>('GetSourceFilterList', {
            sourceName: action.source,
          })
          .catch(() => ({ filters: [] }));

        const exists = (existing.filters ?? []).some((f) => f.filterName === action.filterName);
        if (exists) {
          if (action.settings) {
            await obs.request('SetSourceFilterSettings', {
              sourceName: action.source,
              filterName: action.filterName,
              filterSettings: action.settings,
              overlay: true,
            });
          }
          if (action.enabled !== undefined) {
            await obs.request('SetSourceFilterEnabled', {
              sourceName: action.source,
              filterName: action.filterName,
              filterEnabled: action.enabled,
            });
          }
        } else {
          await obs.request('CreateSourceFilter', {
            sourceName: action.source,
            filterName: action.filterName,
            filterKind: action.filterKind,
            filterSettings: action.settings ?? {},
          });
          if (action.enabled === false) {
            await obs.request('SetSourceFilterEnabled', {
              sourceName: action.source,
              filterName: action.filterName,
              filterEnabled: false,
            });
          }
        }
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Filtro "${action.filterName}" (${action.filterKind}) aplicado en "${action.source}"`,
        });
        break;
      }

      case 'set_filter_enabled': {
        await obs.request('SetSourceFilterEnabled', {
          sourceName: action.source,
          filterName: action.filterName,
          filterEnabled: action.enabled,
        });
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Filtro "${action.filterName}" en "${action.source}" ${action.enabled ? 'activado' : 'desactivado'}`,
        });
        break;
      }

      case 'remove_filter': {
        await obs.request('RemoveSourceFilter', {
          sourceName: action.source,
          filterName: action.filterName,
        });
        applied.push({
          index: i,
          kind: action.kind,
          summary: `Filtro "${action.filterName}" eliminado de "${action.source}"`,
        });
        break;
      }
    }
  }

  return {
    ok: true,
    validation,
    applied,
  };
}
