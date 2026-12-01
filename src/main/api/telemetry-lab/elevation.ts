import {
  TelemetryLapData,
  TelemetryWorldPath,
  TrackHeightPoint,
} from '@/shared/telemetryLab';

/**
 * Putting a logged lap in the game's world, with its height.
 *
 * The log's position channels are not real latitude and longitude. Checked
 * against the game's own track map at Spa, they are the world's east and north
 * metres divided by 111,320 (a degree of latitude) with the east axis offset by
 * 135: the logged line lies 4 m, on average, from the track map's racing line.
 * The logs carry no height at all, but the track map does, so each logged point
 * takes the height of the nearest point of the stored racing line.
 */

const METRES_PER_DEGREE = 111_320;
const LONGITUDE_OFFSET = 135;

/** A logged point further than this from the stored line is not on that track. */
const MAX_MATCH_METRES = 60;

/** Share of points that must match for the stored heights to be trusted. */
const MIN_MATCHED_SHARE = 0.9;

/** Samples averaged either side when smoothing the height. */
const SMOOTHING_RADIUS = 6;

export const toWorldMetres = (
  longitude: number,
  latitude: number,
): { x: number; z: number } => ({
  x: (longitude + LONGITUDE_OFFSET) * METRES_PER_DEGREE,
  z: latitude * METRES_PER_DEGREE,
});

const smooth = (values: number[], radius: number): number[] =>
  values.map((_, index) => {
    const from = Math.max(0, index - radius);
    const to = Math.min(values.length - 1, index + radius);
    let sum = 0;
    for (let i = from; i <= to; i += 1) {
      sum += values[i];
    }
    return sum / (to - from + 1);
  });

const round1 = (value: number): number => Math.round(value * 10) / 10;

/**
 * The lap's line in world metres, with heights where `heights` — a stored
 * racing line from the game — covers it. Returns the lap with `world` set, or
 * the lap untouched when it has no position to place.
 */
export const withWorldPath = (
  lap: TelemetryLapData,
  heights: readonly TrackHeightPoint[] | null,
): TelemetryLapData => {
  const { x: longitudes, y: latitudes } = lap.path;
  if (longitudes.length === 0 || longitudes.length !== latitudes.length) {
    return lap;
  }

  const placed = longitudes.map((longitude, i) =>
    toWorldMetres(longitude, latitudes[i]),
  );
  let elevation: number[] = placed.map(() => 0);
  let hasElevation = false;

  if (heights && heights.length > 1) {
    let matched = 0;
    const matchedHeights = placed.map(({ x, z }) => {
      let best = Infinity;
      let height = 0;
      for (let i = 0; i < heights.length; i += 1) {
        const point = heights[i];
        const gap = Math.hypot(point.x - x, point.z - z);
        if (gap < best) {
          best = gap;
          height = point.y;
        }
      }
      if (best <= MAX_MATCH_METRES) {
        matched += 1;
      }
      return height;
    });

    if (matched / placed.length >= MIN_MATCHED_SHARE) {
      elevation = smooth(matchedHeights, SMOOTHING_RADIUS);
      hasElevation = true;
    }
  }

  const lowest = hasElevation ? Math.min(...elevation) : 0;
  const world: TelemetryWorldPath = {
    x: placed.map(({ x }) => round1(x)),
    y: elevation.map((value) => round1(value - lowest)),
    z: placed.map(({ z }) => round1(z)),
    hasElevation,
  };

  return { ...lap, world };
};
