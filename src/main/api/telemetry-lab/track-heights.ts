import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { TrackHeightPoint } from '@/shared/telemetryLab';

/**
 * A track's height profile, kept on disk once the game has shown it.
 *
 * The game's logs carry no height, but while a session is loaded its track map
 * does: every point of the racing line with a height. That is only available
 * while the game is running at that circuit, so the line is stored the first
 * time it is seen — a few tens of kilobytes per track — and the telemetry
 * screen can then put any lap from that circuit in 3D afterwards, game or no
 * game.
 */

/** Kept to 0.1 m: more digits are noise, and the file is a third of the size. */
const round1 = (value: number): number =>
  // `+ 0` turns a negative zero into a plain one, which JSON would do anyway.
  Math.round(value * 10) / 10 + 0;

export const trackSlug = (trackName: string): string =>
  trackName
    .toLowerCase()
    .normalize('NFKD')
    // Accents arrive as separate marks after NFKD; drop them, keep the letter.
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * The racing line out of a track map reply, as heights. Everything that is not
 * the racing line (`type` 0) — the pit lane, mostly — is dropped, and so is
 * anything that is not a finite number: the reply is the game's, not ours.
 */
export const extractHeightPoints = (trackMap: unknown): TrackHeightPoint[] => {
  if (!Array.isArray(trackMap)) {
    return [];
  }
  return trackMap.flatMap((entry): TrackHeightPoint[] => {
    const point = entry as Partial<
      Record<'type' | 'x' | 'y' | 'z', unknown>
    > | null;
    if (
      !point ||
      point.type !== 0 ||
      typeof point.x !== 'number' ||
      typeof point.y !== 'number' ||
      typeof point.z !== 'number' ||
      ![point.x, point.y, point.z].every(Number.isFinite)
    ) {
      return [];
    }
    return [{ x: round1(point.x), y: round1(point.y), z: round1(point.z) }];
  });
};

const fileFor = (directory: string, trackName: string): string | null => {
  const slug = trackSlug(trackName);
  return slug ? path.join(directory, `${slug}.json`) : null;
};

export const saveTrackHeights = async (
  directory: string,
  trackName: string,
  points: readonly TrackHeightPoint[],
): Promise<boolean> => {
  const file = fileFor(directory, trackName);
  // A line of a handful of points is a loading screen, not a circuit.
  if (!file || points.length < 50) {
    return false;
  }
  await mkdir(directory, { recursive: true });
  await writeFile(file, JSON.stringify({ trackName, points }), 'utf8');
  return true;
};

export const loadTrackHeights = async (
  directory: string,
  trackName: string,
): Promise<TrackHeightPoint[] | null> => {
  const file = fileFor(directory, trackName);
  if (!file) {
    return null;
  }
  try {
    const stored = JSON.parse(await readFile(file, 'utf8')) as {
      points?: unknown;
    };
    const points = extractHeightPoints(
      Array.isArray(stored.points)
        ? stored.points.map((point) => ({ type: 0, ...(point as object) }))
        : [],
    );
    return points.length >= 50 ? points : null;
  } catch {
    return null;
  }
};

/**
 * Ask the running game for its track and the track's map, and store the
 * heights. Resolves to the track's name, or `null` when the game is not
 * reachable or has no circuit loaded — never throws: this is a convenience on
 * top of something that already worked.
 */
export const captureTrackHeights = async (
  directory: string,
  baseUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> => {
  try {
    const info = await fetchImpl(`${baseUrl}/rest/watch/sessionInfo`);
    if (!info.ok) {
      return null;
    }
    const { trackName } = (await info.json()) as { trackName?: unknown };
    if (typeof trackName !== 'string' || !trackName) {
      return null;
    }
    const map = await fetchImpl(`${baseUrl}/rest/watch/trackMap`);
    if (!map.ok) {
      return null;
    }
    const saved = await saveTrackHeights(
      directory,
      trackName,
      extractHeightPoints(await map.json()),
    );
    return saved ? trackName : null;
  } catch {
    return null;
  }
};
