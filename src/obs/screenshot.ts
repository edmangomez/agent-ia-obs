import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ObsClient } from './client.js';

export interface ObsScreenshotResult {
  sourceName: string;
  dataUrl: string;
  base64: string;
  mimeType: 'image/png';
}

export async function captureObsScreenshot(
  obs: ObsClient,
  requestedSourceName?: string,
  width = 960,
): Promise<ObsScreenshotResult> {
  let target = requestedSourceName?.trim();
  if (!target) {
    const [studio, scenes] = await Promise.all([
      obs.request<{ studioModeEnabled: boolean }>('GetStudioModeEnabled'),
      obs.request<{ currentProgramSceneName: string; currentPreviewSceneName?: string }>('GetSceneList'),
    ]);
    target =
      studio.studioModeEnabled && scenes.currentPreviewSceneName
        ? scenes.currentPreviewSceneName
        : scenes.currentProgramSceneName;
  }

  const res = await obs.request<{ imageData: string }>('GetSourceScreenshot', {
    sourceName: target,
    imageFormat: 'png',
    imageWidth: width,
  });

  const dataUrl = res.imageData.startsWith('data:') ? res.imageData : `data:image/png;base64,${res.imageData}`;
  const base64 = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : res.imageData;

  return {
    sourceName: target,
    dataUrl,
    base64,
    mimeType: 'image/png',
  };
}

export async function saveTempScreenshot(base64: string): Promise<string> {
  const filePath = join(tmpdir(), `obs-preview-${Date.now()}.png`);
  await writeFile(filePath, Buffer.from(base64, 'base64'));
  return filePath;
}
