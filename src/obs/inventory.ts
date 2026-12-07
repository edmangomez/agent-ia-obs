import type { ObsClient } from './client.js';

export interface ObsSceneItemInfo {
  sceneItemId: number;
  sourceName: string;
  sourceUuid?: string;
  sceneItemEnabled: boolean;
  sceneItemIndex: number;
  isGroup: boolean;
  transform: {
    positionX: number;
    positionY: number;
    scaleX: number;
    scaleY: number;
    width: number;
    height: number;
    sourceWidth: number;
    sourceHeight: number;
    boundsType: string;
    boundsWidth: number;
    boundsHeight: number;
  };
  groupItems?: ObsSceneItemInfo[];
}

export interface ObsSceneInfo {
  sceneName: string;
  sceneUuid?: string;
  items: ObsSceneItemInfo[];
}

export interface ObsFilterInfo {
  filterName: string;
  filterKind: string;
  filterEnabled: boolean;
  filterSettings?: Record<string, unknown>;
}

export interface ObsInputInfo {
  inputName: string;
  inputKind: string;
  unversionedInputKind: string;
  volumeDb?: number;
  muted?: boolean;
  filters?: ObsFilterInfo[];
}

export interface ObsInventory {
  obsVersion: string;
  websocketVersion: string;
  studioModeEnabled: boolean;
  currentProgramSceneName: string;
  currentPreviewSceneName: string | null;
  currentSceneCollectionName: string;
  sceneCollections: string[];
  currentProfileName: string;
  profiles: string[];
  outputMode: string | null;
  videoBitrateKbps: number | null;
  audioBitrateKbps: number | null;
  currentTransitionName: string;
  currentTransitionDurationMs: number;
  transitions: string[];
  recordDirectory: string | null;
  video: {
    baseWidth: number;
    baseHeight: number;
    outputWidth: number;
    outputHeight: number;
    fpsNumerator: number;
    fpsDenominator: number;
  };
  outputs: {
    streaming: boolean;
    recording: boolean;
    recordingPaused: boolean;
    virtualCam: boolean;
    replayBuffer: boolean;
  };
  inputKinds: string[];
  filterKinds: string[];
  inputs: ObsInputInfo[];
  scenes: ObsSceneInfo[];
}

interface RawSceneItem {
  sceneItemId: number;
  sourceName: string;
  sourceUuid?: string;
  sceneItemEnabled: boolean;
  sceneItemIndex: number;
  isGroup?: boolean;
  sceneItemTransform?: Record<string, unknown>;
}

async function fetchSceneItems(obs: ObsClient, containerName: string, isGroup = false): Promise<ObsSceneItemInfo[]> {
  const reqType = isGroup ? 'GetGroupSceneItemList' : 'GetSceneItemList';
  const res = await obs.request<{ sceneItems: RawSceneItem[] }>(reqType, { sceneName: containerName });

  return Promise.all(
    (res.sceneItems ?? []).map(async (item) => {
      const t = item.sceneItemTransform ?? {};
      const mapped: ObsSceneItemInfo = {
        sceneItemId: item.sceneItemId,
        sourceName: item.sourceName,
        sourceUuid: item.sourceUuid,
        sceneItemEnabled: Boolean(item.sceneItemEnabled),
        sceneItemIndex: item.sceneItemIndex,
        isGroup: Boolean(item.isGroup),
        transform: {
          positionX: Number(t.positionX ?? 0),
          positionY: Number(t.positionY ?? 0),
          scaleX: Number(t.scaleX ?? 1),
          scaleY: Number(t.scaleY ?? 1),
          width: Number(t.width ?? 0),
          height: Number(t.height ?? 0),
          sourceWidth: Number(t.sourceWidth ?? 0),
          sourceHeight: Number(t.sourceHeight ?? 0),
          boundsType: String(t.boundsType ?? 'OBS_BOUNDS_NONE'),
          boundsWidth: Number(t.boundsWidth ?? 0),
          boundsHeight: Number(t.boundsHeight ?? 0),
        },
      };
      if (item.isGroup) {
        try {
          mapped.groupItems = await fetchSceneItems(obs, item.sourceName, true);
        } catch {
          mapped.groupItems = [];
        }
      }
      return mapped;
    }),
  );
}

export async function getObsInventory(obs: ObsClient): Promise<ObsInventory> {
  const [
    sceneList,
    studioMode,
    collections,
    rawInputs,
    inputKindsRes,
    filterKindsRes,
    video,
    version,
    streamStatus,
    recordStatus,
  ] = await Promise.all([
    obs.request<{
      currentProgramSceneName: string;
      currentPreviewSceneName?: string;
      scenes: Array<{ sceneName: string; sceneUuid?: string }>;
    }>('GetSceneList'),
    obs.request<{ studioModeEnabled: boolean }>('GetStudioModeEnabled'),
    obs.request<{ currentSceneCollectionName: string; sceneCollections: string[] }>('GetSceneCollectionList'),
    obs.request<{
      inputs: Array<{ inputName: string; inputKind: string; unversionedInputKind: string }>;
    }>('GetInputList'),
    obs.request<{ inputKinds: string[] }>('GetInputKindList'),
    obs
      .request<{ sourceFilterKinds: string[] }>('GetSourceFilterKindList')
      .catch(() => ({ sourceFilterKinds: [] })),
    obs.request<{
      baseWidth: number;
      baseHeight: number;
      outputWidth: number;
      outputHeight: number;
      fpsNumerator: number;
      fpsDenominator: number;
    }>('GetVideoSettings'),
    obs.request<{ obsVersion: string; obsWebSocketVersion: string }>('GetVersion'),
    obs.request<{ outputActive: boolean }>('GetStreamStatus').catch(() => ({ outputActive: false })),
    obs
      .request<{ outputActive: boolean; outputPaused?: boolean }>('GetRecordStatus')
      .catch(() => ({ outputActive: false, outputPaused: false })),
  ]);

  const [
    virtualCamStatus,
    replayStatus,
    profileList,
    transitionList,
    recordDirRes,
    outputModeParam,
    vBitrateParam,
    aBitrateParam,
  ] = await Promise.all([
    obs.request<{ outputActive: boolean }>('GetVirtualCamStatus').catch(() => ({ outputActive: false })),
    obs.request<{ outputActive: boolean }>('GetReplayBufferStatus').catch(() => ({ outputActive: false })),
    obs
      .request<{ currentProfileName: string; profiles: string[] }>('GetProfileList')
      .catch(() => ({ currentProfileName: '', profiles: [] })),
    obs
      .request<{
        currentSceneTransitionName: string;
        currentSceneTransitionDuration?: number;
        transitions: Array<{ transitionName: string }>;
      }>('GetSceneTransitionList')
      .catch(() => ({ currentSceneTransitionName: '', currentSceneTransitionDuration: 300, transitions: [] })),
    obs.request<{ recordDirectory: string }>('GetRecordDirectory').catch(() => ({ recordDirectory: '' })),
    obs
      .request<{ parameterValue?: string }>('GetProfileParameter', {
        parameterCategory: 'Output',
        parameterName: 'Mode',
      })
      .catch(() => ({ parameterValue: undefined })),
    obs
      .request<{ parameterValue?: string }>('GetProfileParameter', {
        parameterCategory: 'SimpleOutput',
        parameterName: 'VBitrate',
      })
      .catch(() => ({ parameterValue: undefined })),
    obs
      .request<{ parameterValue?: string }>('GetProfileParameter', {
        parameterCategory: 'SimpleOutput',
        parameterName: 'ABitrate',
      })
      .catch(() => ({ parameterValue: undefined })),
  ]);

  const inputs: ObsInputInfo[] = await Promise.all(
    (rawInputs.inputs ?? []).map(async (input) => {
      let volumeDb: number | undefined;
      let muted: boolean | undefined;
      let filters: ObsFilterInfo[] = [];
      try {
        const vol = await obs.request<{ inputVolumeDb: number }>('GetInputVolume', { inputName: input.inputName });
        volumeDb = Math.round(vol.inputVolumeDb * 100) / 100;
        const muteRes = await obs.request<{ inputMuted: boolean }>('GetInputMute', { inputName: input.inputName });
        muted = muteRes.inputMuted;
      } catch {
        // Non-audio input; leave volumeDb and muted undefined
      }
      try {
        const filterRes = await obs.request<{
          filters: Array<{
            filterName: string;
            filterKind: string;
            filterEnabled: boolean;
            filterSettings?: Record<string, unknown>;
          }>;
        }>('GetSourceFilterList', { sourceName: input.inputName });
        filters = (filterRes.filters ?? []).map((f) => ({
          filterName: f.filterName,
          filterKind: f.filterKind,
          filterEnabled: Boolean(f.filterEnabled),
          filterSettings: f.filterSettings,
        }));
      } catch {
        filters = [];
      }
      return {
        inputName: input.inputName,
        inputKind: input.inputKind,
        unversionedInputKind: input.unversionedInputKind,
        volumeDb,
        muted,
        filters,
      };
    }),
  );

  const scenes: ObsSceneInfo[] = await Promise.all(
    (sceneList.scenes ?? [])
      .slice()
      .reverse()
      .map(async (scene) => ({
        sceneName: scene.sceneName,
        sceneUuid: scene.sceneUuid,
        items: await fetchSceneItems(obs, scene.sceneName),
      })),
  );

  return {
    obsVersion: version.obsVersion,
    websocketVersion: version.obsWebSocketVersion,
    studioModeEnabled: Boolean(studioMode.studioModeEnabled),
    currentProgramSceneName: sceneList.currentProgramSceneName,
    currentPreviewSceneName: studioMode.studioModeEnabled
      ? sceneList.currentPreviewSceneName ?? null
      : null,
    currentSceneCollectionName: collections.currentSceneCollectionName,
    sceneCollections: collections.sceneCollections ?? [],
    currentProfileName: profileList.currentProfileName ?? '',
    profiles: profileList.profiles ?? [],
    outputMode: outputModeParam.parameterValue ?? null,
    videoBitrateKbps: vBitrateParam.parameterValue ? Number(vBitrateParam.parameterValue) : null,
    audioBitrateKbps: aBitrateParam.parameterValue ? Number(aBitrateParam.parameterValue) : null,
    currentTransitionName: transitionList.currentSceneTransitionName ?? '',
    currentTransitionDurationMs: Number(transitionList.currentSceneTransitionDuration ?? 300),
    transitions: (transitionList.transitions ?? []).map((t) => t.transitionName),
    recordDirectory: recordDirRes.recordDirectory || null,
    video: {
      baseWidth: video.baseWidth,
      baseHeight: video.baseHeight,
      outputWidth: video.outputWidth,
      outputHeight: video.outputHeight,
      fpsNumerator: video.fpsNumerator,
      fpsDenominator: video.fpsDenominator,
    },
    outputs: {
      streaming: Boolean(streamStatus.outputActive),
      recording: Boolean(recordStatus.outputActive),
      recordingPaused: Boolean(recordStatus.outputPaused),
      virtualCam: Boolean(virtualCamStatus.outputActive),
      replayBuffer: Boolean(replayStatus.outputActive),
    },
    inputKinds: inputKindsRes.inputKinds ?? [],
    filterKinds: filterKindsRes.sourceFilterKinds ?? [],
    inputs,
    scenes,
  };
}
