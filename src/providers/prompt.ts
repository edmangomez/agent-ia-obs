import { ObsActionSchema, type ObsAction } from '../obs/actions.js';
import type { ObsInventory } from '../obs/inventory.js';
import type { ChatTurnInput } from './types.js';

export function buildInventorySummary(inventory: ObsInventory | null): string {
  if (!inventory) {
    return 'OBS no esta conectado en este momento.';
  }
  const compact = {
    obsVersion: inventory.obsVersion,
    studioModeEnabled: inventory.studioModeEnabled,
    currentProgramSceneName: inventory.currentProgramSceneName,
    currentPreviewSceneName: inventory.currentPreviewSceneName,
    currentProfileName: inventory.currentProfileName,
    profiles: inventory.profiles,
    currentSceneCollectionName: inventory.currentSceneCollectionName,
    sceneCollections: inventory.sceneCollections,
    outputMode: inventory.outputMode,
    videoBitrateKbps: inventory.videoBitrateKbps,
    audioBitrateKbps: inventory.audioBitrateKbps,
    currentTransitionName: inventory.currentTransitionName,
    currentTransitionDurationMs: inventory.currentTransitionDurationMs,
    transitions: inventory.transitions,
    recordDirectory: inventory.recordDirectory,
    video: inventory.video,
    outputs: inventory.outputs,
    inputKinds: inventory.inputKinds,
    inputs: inventory.inputs.map((i) => ({
      name: i.inputName,
      kind: i.unversionedInputKind,
      volumeDb: i.volumeDb,
      muted: i.muted,
      filters: (i.filters ?? []).map((f) => ({
        name: f.filterName,
        kind: f.filterKind,
        enabled: f.filterEnabled,
      })),
    })),
    filterKinds: inventory.filterKinds,
    scenes: inventory.scenes.map((s) => ({
      sceneName: s.sceneName,
      items: s.items.map((item) => ({
        sourceName: item.sourceName,
        visible: item.sceneItemEnabled,
        x: Math.round(item.transform.positionX),
        y: Math.round(item.transform.positionY),
        scaleX: Number(item.transform.scaleX.toFixed(2)),
        scaleY: Number(item.transform.scaleY.toFixed(2)),
      })),
    })),
  };
  return JSON.stringify(compact, null, 2);
}

export function buildObsPlannerPrompt(input: ChatTurnInput): string {
  const recentHistory = input.history
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'Operador' : 'Asistente'}: ${m.content}`)
    .join('\n');

  const screenshotNote = input.screenshot
    ? `Se adjunta una captura PNG actual de la escena "${input.screenshot.sourceName}". Inspecciona solapes, recortes o problemas de contraste si corresponde.`
    : 'No se adjunta captura visual en este turno.';

  return [
    'Eres Agent IA OBS, un operador y disenador de grafismos para OBS Studio.',
    'Tu tarea es responder al operador y proponer una lista ordenada de acciones tipadas en formato JSON.',
    '',
    'REGLAS:',
    '1. Responde EXCLUSIVAMENTE con un objeto JSON valido (sin texto fuera del JSON) con la forma:',
    '   { "message": "explicacion breve en espanol", "actions": [ ... ] }',
    '2. Si no hace falta ejecutar acciones o falta informacion, devuelve "actions": [] y explica que falta en "message".',
    '3. Respeta el Modo Estudio: si esta activo, prepara escenas en Previo (set_preview_scene) y evita modificar currentProgramSceneName salvo que el operador lo pida explicitamente.',
    '4. Para grafismos animados (lower thirds, cuentas atras, cortinillas), usa kind="upsert_graphic" con html, css y js autocontenidos (sin red externa ni librerias CDN), transparentes si van sobre camara y adaptables al tamano del lienzo.',
    '5. Tipos de acciones validos:',
    '   - { "kind": "create_scene", "scene": string }',
    '   - { "kind": "set_studio_mode", "enabled": boolean }',
    '   - { "kind": "set_preview_scene", "scene": string }',
    '   - { "kind": "set_program_scene", "scene": string }',
    '   - { "kind": "add_existing_source", "scene": string, "source": string }',
    '   - { "kind": "create_text", "scene": string, "source": string, "text": string, "fontSize"?: number, "color"?: "#RRGGBB" }',
    '   - { "kind": "create_color", "scene": string, "source": string, "color": "#RRGGBB|#RRGGBBAA", "width"?: number, "height"?: number }',
    '   - { "kind": "create_browser_source", "scene": string, "source": string, "url": string, "width"?: number, "height"?: number }',
    '   - { "kind": "set_transform", "scene": string, "source": string, "x"?: number, "y"?: number, "scaleX"?: number, "scaleY"?: number, "fit"?: "stretch"|"contain" }',
    '   - { "kind": "set_visibility", "scene": string, "source": string, "visible": boolean }',
    '   - { "kind": "set_audio_volume", "source": string, "volumeDb": number }',
    '   - { "kind": "set_audio_mute", "source": string, "muted": boolean }',
    '   - { "kind": "set_video_settings", "baseWidth"?: number, "baseHeight"?: number, "outputWidth"?: number, "outputHeight"?: number, "fpsNumerator"?: number, "fpsDenominator"?: number }',
    '   - { "kind": "upsert_graphic", "scene": string, "source": string, "graphicId": string, "title": string, "html": string, "css"?: string, "js"?: string, "width"?: number, "height"?: number }',
    '   - { "kind": "restore_graphic", "scene": string, "source": string, "graphicId": string, "version"?: number }',
    '   - { "kind": "output_control", "target": "stream"|"record"|"virtualcam"|"replaybuffer", "action": "start"|"stop" }',
    '   - { "kind": "set_bitrate", "videoBitrateKbps"?: number, "audioBitrateKbps"?: number }',
    '   - { "kind": "set_profile", "profileName": string }',
    '   - { "kind": "set_scene_collection", "collectionName": string }',
    '   - { "kind": "set_transition", "transitionName"?: string, "durationMs"?: number }',
    '   - { "kind": "set_record_directory", "directory": string }',
    '   - { "kind": "set_audio_monitor", "source": string, "monitorType": "none"|"monitor_only"|"monitor_and_output" }',
    '   - { "kind": "set_audio_sync_offset", "source": string, "offsetMs": number }',
    '   - { "kind": "create_input", "scene": string, "source": string, "inputKind": string, "settings"?: object }',
    '   - { "kind": "set_input_settings", "source": string, "settings": object, "overlay"?: boolean }',
    '   - { "kind": "upsert_tracker", "scene": string, "source": string, "trackerId": string, "title": string, "type": "goal"|"counter"|"scoreboard"|"timer"|"custom", "theme"?: "broadcast"|"minimal"|"gaming", "accentColor"?: "#RRGGBB", "width"?: number, "height"?: number, "data"?: object }',
    '   - { "kind": "update_tracker", "trackerId": string, "delta"?: number, "title"?: string, "accentColor"?: string, "theme"?: "broadcast"|"minimal"|"gaming", "data"?: object }',
    '   - { "kind": "upsert_filter", "source": string, "filterName": string, "filterKind": string, "settings"?: object, "enabled"?: boolean }',
    '   - { "kind": "set_filter_enabled", "source": string, "filterName": string, "enabled": boolean }',
    '   - { "kind": "remove_filter", "source": string, "filterName": string }',
    '6. Para filtros de audio o video en upsert_filter, usa un filterKind exacto presente en inventory.filterKinds (por ejemplo: noise_suppress_filter_v2, noise_gate_filter, compressor_filter, gain_filter, limiter_filter, expander_filter, chroma_key_filter_v2).',
    '7. Para trackers en vivo (metas de seguidores/subs/donaciones, contadores, marcadores o temporizadores), usa upsert_tracker (ej. type="goal" con data={"current":120,"target":500,"unit":"subs"}) y update_tracker para sumar/actualizar valores en vivo.',
    '8. Para crear fuentes especificas (captura de pantalla, ventana, camara, imagen, multimedia), usa create_input con un inputKind de inventory.inputKinds.',
    '',
    'INVENTARIO ACTUAL DE OBS:',
    buildInventorySummary(input.inventory),
    '',
    screenshotNote,
    recentHistory ? `\nHISTORIAL RECIENTE:\n${recentHistory}` : '',
    `\nPETICION DEL OPERADOR:\n${input.prompt}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function tryParseActionsObject(candidate: string): { message: string; actions: ObsAction[] } | null {
  try {
    const parsed = JSON.parse(candidate) as { message?: unknown; actions?: unknown };
    if (!parsed || typeof parsed !== 'object') return null;

    const message = typeof parsed.message === 'string' ? parsed.message : 'Propuesta generada.';
    const rawActions = Array.isArray(parsed.actions) ? parsed.actions : [];
    const actions: ObsAction[] = [];

    for (const item of rawActions) {
      const checked = ObsActionSchema.safeParse(item);
      if (checked.success) {
        actions.push(checked.data);
      }
    }

    return { message, actions };
  } catch {
    return null;
  }
}

export function extractPlanFromText(rawText: string): { message: string; actions: ObsAction[]; raw: string } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { message: 'El proveedor no devolvio respuesta.', actions: [], raw: rawText };
  }

  const direct = tryParseActionsObject(trimmed);
  if (direct) return { ...direct, raw: rawText };

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    const fenced = tryParseActionsObject(fenceMatch[1].trim());
    if (fenced) return { ...fenced, raw: rawText };
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const sliced = tryParseActionsObject(trimmed.slice(firstBrace, lastBrace + 1));
    if (sliced) return { ...sliced, raw: rawText };
  }

  return {
    message: trimmed,
    actions: [],
    raw: rawText,
  };
}
