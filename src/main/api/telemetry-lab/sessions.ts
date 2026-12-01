import { readdir, readFile, stat } from 'fs/promises';
import path from 'path';
import {
  TelemetryLapData,
  TelemetrySessionDetail,
  TelemetrySessionSummary,
} from '@/shared/telemetryLab';
import { buildLapData, summariseLaps } from './laps';
import { LdFile, parseLd } from './ld-parser';

/**
 * The game's logged stints, found and read on demand.
 *
 * A stint is a `.ld` file named `2026-11-30 - 21-37-31 - Circuit de
 * Spa-Francorchamps - P1.ld`. The folder holds hundreds, so listing never
 * opens one: everything shown in the list comes from the name and the size.
 * A file is parsed only when it is picked, and the last few are kept so that
 * paging through its laps does not read it again each time.
 */

/** Below this a file has a header and not a lap in it. */
const MIN_USEFUL_BYTES = 50 * 1024;
const MAX_LISTED = 400;
const CACHE_SIZE = 3;

const FILE_NAME =
  /^(\d{4})-(\d{2})-(\d{2}) - (\d{2})-(\d{2})-(\d{2}) - (.+) - ([^ ]+)\.ld$/;

export const parseSessionFileName = (
  fileName: string,
): Omit<TelemetrySessionSummary, 'sizeBytes'> | null => {
  const match = FILE_NAME.exec(fileName);
  if (!match) {
    return null;
  }
  const [, year, month, day, hour, minute, second, track, sessionCode] = match;
  return {
    id: fileName,
    track,
    sessionCode,
    startedAt: `${year}-${month}-${day}T${hour}:${minute}:${second}`,
  };
};

/**
 * A name from the renderer is never joined onto a path as it is: it must be a
 * plain `.ld` file name, with nothing in it that can climb out of the folder.
 */
export const isSafeSessionId = (id: unknown): id is string =>
  typeof id === 'string' &&
  id.length > 0 &&
  id.length < 260 &&
  id === path.basename(id) &&
  !id.includes('..') &&
  id.toLowerCase().endsWith('.ld');

export const listSessions = async (
  logDirectory: string,
): Promise<TelemetrySessionSummary[]> => {
  const names = (await readdir(logDirectory)).filter((name) =>
    name.toLowerCase().endsWith('.ld'),
  );

  const found = await Promise.all(
    names.map(async (name): Promise<TelemetrySessionSummary | null> => {
      const parsed = parseSessionFileName(name);
      if (!parsed) {
        return null;
      }
      try {
        const { size } = await stat(path.join(logDirectory, name));
        return size >= MIN_USEFUL_BYTES ? { ...parsed, sizeBytes: size } : null;
      } catch {
        return null;
      }
    }),
  );

  return found
    .filter((session): session is TelemetrySessionSummary => session !== null)
    .sort((a, b) => (b.startedAt ?? '').localeCompare(a.startedAt ?? ''))
    .slice(0, MAX_LISTED);
};

interface CacheEntry {
  size: number;
  modified: number;
  ld: LdFile;
}

const cache = new Map<string, CacheEntry>();

export const resetSessionCacheForTests = (): void => cache.clear();

const loadFile = async (
  logDirectory: string,
  id: string,
): Promise<LdFile | null> => {
  const filePath = path.join(logDirectory, id);
  const { size, mtimeMs } = await stat(filePath);
  const key = `${logDirectory}|${id}`.toLowerCase();
  const cached = cache.get(key);
  // A file the game is still writing grows; a stale read would hide laps.
  if (cached && cached.size === size && cached.modified === mtimeMs) {
    cache.delete(key);
    cache.set(key, cached);
    return cached.ld;
  }

  const ld = parseLd(await readFile(filePath));
  if (!ld) {
    return null;
  }
  cache.set(key, { size, modified: mtimeMs, ld });
  while (cache.size > CACHE_SIZE) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) {
      break;
    }
    cache.delete(oldest);
  }
  return ld;
};

export const readSessionDetail = async (
  logDirectory: string,
  id: string,
): Promise<TelemetrySessionDetail | null> => {
  const parsed = parseSessionFileName(id);
  const ld = await loadFile(logDirectory, id);
  if (!ld) {
    return null;
  }
  const laps = summariseLaps(ld);
  const times = laps
    .map((lap) => lap.lapTime)
    .filter((time): time is number => time !== null);

  return {
    id,
    track: parsed?.track ?? ld.venue,
    sessionCode: parsed?.sessionCode ?? '',
    laps,
    bestLap: times.length > 0 ? Math.min(...times) : null,
  };
};

export const readLapData = async (
  logDirectory: string,
  id: string,
  lap: number,
): Promise<TelemetryLapData | null> => {
  const ld = await loadFile(logDirectory, id);
  return ld ? buildLapData(ld, id, lap) : null;
};
