import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface GraphicSnapshot {
  version: number;
  updatedAt: string;
  title: string;
  html: string;
  css: string;
  js: string;
  width: number;
  height: number;
}

export interface GraphicRecord {
  id: string;
  current: GraphicSnapshot;
  history: GraphicSnapshot[];
}

export function sanitizeGraphicId(raw: string): string {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!slug) {
    throw new Error('El identificador del grafismo no puede estar vacio.');
  }
  return slug.slice(0, 64);
}

export class GraphicsStore {
  constructor(private readonly baseDir: string) {}

  private filePath(id: string): string {
    return join(this.baseDir, `${sanitizeGraphicId(id)}.json`);
  }

  async get(id: string): Promise<GraphicRecord | null> {
    try {
      const raw = await readFile(this.filePath(id), 'utf8');
      return JSON.parse(raw) as GraphicRecord;
    } catch {
      return null;
    }
  }

  async list(): Promise<Array<{ id: string; title: string; version: number; updatedAt: string; width: number; height: number }>> {
    try {
      await mkdir(this.baseDir, { recursive: true });
      const files = await readdir(this.baseDir);
      const records = await Promise.all(
        files
          .filter((name) => name.endsWith('.json'))
          .map(async (name) => {
            try {
              const raw = await readFile(join(this.baseDir, name), 'utf8');
              const parsed = JSON.parse(raw) as GraphicRecord;
              return {
                id: parsed.id,
                title: parsed.current.title,
                version: parsed.current.version,
                updatedAt: parsed.current.updatedAt,
                width: parsed.current.width,
                height: parsed.current.height,
              };
            } catch {
              return null;
            }
          }),
      );
      return records.filter((item): item is NonNullable<typeof item> => item !== null);
    } catch {
      return [];
    }
  }

  async upsert(
    rawId: string,
    payload: {
      title: string;
      html: string;
      css?: string;
      js?: string;
      width?: number;
      height?: number;
    },
  ): Promise<GraphicRecord> {
    const id = sanitizeGraphicId(rawId);
    await mkdir(this.baseDir, { recursive: true });
    const existing = await this.get(id);

    const nextVersion = existing ? existing.current.version + 1 : 1;
    const history = existing ? [...existing.history, existing.current].slice(-20) : [];

    const record: GraphicRecord = {
      id,
      current: {
        version: nextVersion,
        updatedAt: new Date().toISOString(),
        title: payload.title.trim() || id,
        html: payload.html,
        css: payload.css ?? '',
        js: payload.js ?? '',
        width: payload.width && payload.width > 0 ? Math.round(payload.width) : 1920,
        height: payload.height && payload.height > 0 ? Math.round(payload.height) : 1080,
      },
      history,
    };

    await writeFile(this.filePath(id), JSON.stringify(record, null, 2), 'utf8');
    return record;
  }

  async restore(rawId: string, targetVersion?: number): Promise<GraphicRecord> {
    const id = sanitizeGraphicId(rawId);
    const existing = await this.get(id);
    if (!existing) {
      throw new Error(`No existe ningun grafismo con id "${id}".`);
    }
    if (existing.history.length === 0) {
      throw new Error(`El grafismo "${id}" no tiene versiones anteriores para restaurar.`);
    }

    const chosen =
      targetVersion !== undefined
        ? existing.history.find((item) => item.version === targetVersion)
        : existing.history[existing.history.length - 1];

    if (!chosen) {
      throw new Error(`No se encontro la version ${targetVersion} para el grafismo "${id}".`);
    }

    const nextVersion = existing.current.version + 1;
    const record: GraphicRecord = {
      id,
      current: {
        ...chosen,
        version: nextVersion,
        updatedAt: new Date().toISOString(),
      },
      history: [...existing.history, existing.current].slice(-20),
    };

    await writeFile(this.filePath(id), JSON.stringify(record, null, 2), 'utf8');
    return record;
  }
}
