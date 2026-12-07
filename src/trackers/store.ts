import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export type TrackerType = 'goal' | 'counter' | 'scoreboard' | 'timer' | 'custom';
export type TrackerTheme = 'broadcast' | 'minimal' | 'gaming';

export interface TrackerRecord {
  id: string;
  title: string;
  type: TrackerType;
  theme: TrackerTheme;
  accentColor: string;
  width: number;
  height: number;
  data: Record<string, unknown>;
  updatedAt: string;
}

export function sanitizeTrackerId(raw: string): string {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!slug) {
    throw new Error('El identificador del tracker no puede estar vacio.');
  }
  return slug.slice(0, 64);
}

export class TrackerStore {
  constructor(private readonly baseDir: string) {}

  private filePath(id: string): string {
    return join(this.baseDir, `${sanitizeTrackerId(id)}.json`);
  }

  async get(id: string): Promise<TrackerRecord | null> {
    try {
      const raw = await readFile(this.filePath(id), 'utf8');
      return JSON.parse(raw) as TrackerRecord;
    } catch {
      return null;
    }
  }

  async list(): Promise<TrackerRecord[]> {
    try {
      await mkdir(this.baseDir, { recursive: true });
      const files = await readdir(this.baseDir);
      const records = await Promise.all(
        files
          .filter((name) => name.endsWith('.json'))
          .map(async (name) => {
            try {
              const raw = await readFile(join(this.baseDir, name), 'utf8');
              return JSON.parse(raw) as TrackerRecord;
            } catch {
              return null;
            }
          }),
      );
      return records.filter((item): item is TrackerRecord => item !== null);
    } catch {
      return [];
    }
  }

  async upsert(
    rawId: string,
    payload: {
      title: string;
      type: TrackerType;
      theme?: TrackerTheme;
      accentColor?: string;
      width?: number;
      height?: number;
      data?: Record<string, unknown>;
    },
  ): Promise<TrackerRecord> {
    const id = sanitizeTrackerId(rawId);
    await mkdir(this.baseDir, { recursive: true });
    const existing = await this.get(id);

    const record: TrackerRecord = {
      id,
      title: payload.title.trim() || id,
      type: payload.type,
      theme: payload.theme ?? existing?.theme ?? 'broadcast',
      accentColor: payload.accentColor?.trim() || existing?.accentColor || '#0d9488',
      width: payload.width && payload.width > 0 ? Math.round(payload.width) : existing?.width ?? 520,
      height: payload.height && payload.height > 0 ? Math.round(payload.height) : existing?.height ?? 160,
      data: payload.data ?? existing?.data ?? {},
      updatedAt: new Date().toISOString(),
    };

    await writeFile(this.filePath(id), JSON.stringify(record, null, 2), 'utf8');
    return record;
  }

  async patch(
    rawId: string,
    updates: {
      delta?: number;
      title?: string;
      accentColor?: string;
      theme?: TrackerTheme;
      data?: Record<string, unknown>;
    },
  ): Promise<TrackerRecord> {
    const id = sanitizeTrackerId(rawId);
    const existing = await this.get(id);
    if (!existing) {
      throw new Error(`No existe ningun tracker con id "${id}".`);
    }

    const nextData: Record<string, unknown> = {
      ...existing.data,
      ...(updates.data ?? {}),
    };

    if (typeof updates.delta === 'number' && Number.isFinite(updates.delta)) {
      const currentVal = Number(nextData.current ?? 0);
      nextData.current = (Number.isFinite(currentVal) ? currentVal : 0) + updates.delta;
    }

    const record: TrackerRecord = {
      ...existing,
      title: updates.title !== undefined ? updates.title.trim() || existing.title : existing.title,
      accentColor: updates.accentColor !== undefined ? updates.accentColor.trim() || existing.accentColor : existing.accentColor,
      theme: updates.theme ?? existing.theme,
      data: nextData,
      updatedAt: new Date().toISOString(),
    };

    await writeFile(this.filePath(id), JSON.stringify(record, null, 2), 'utf8');
    return record;
  }

  async remove(rawId: string): Promise<boolean> {
    try {
      await unlink(this.filePath(rawId));
      return true;
    } catch {
      return false;
    }
  }
}
