import { TrackPoints } from './trackMapToSVG';

/**
 * Putting lap distance, sectors and turn numbers onto the racing line.
 *
 * The game gives the line as a ring of world points with no distances on it, and
 * names neither sectors nor corners. All three are recovered here from the
 * geometry and from where the cars say they are, and the labels that come out of
 * it are the app's own — "Turn 5" is the fifth corner the shape of the line
 * shows, counting from the start/finish line, not a number LMU or the circuit
 * has confirmed.
 */

/** A world position in the same metres as the track map. */
export interface WorldPoint {
  x: number;
  z: number;
}

export interface LocatedCar extends WorldPoint {
  /** Metres around the lap, as the game reports it. */
  lapDist: number;
}

const TWO_PI = Math.PI * 2;

/** Wraps a distance into [0, length). */
const wrap = (value: number, length: number): number =>
  ((value % length) + length) % length;

/** Wraps an angle into (-PI, PI]. */
const wrapAngle = (angle: number): number => {
  let result = angle;
  while (result > Math.PI) {
    result -= TWO_PI;
  }
  while (result <= -Math.PI) {
    result += TWO_PI;
  }
  return result;
};

const distance = (a: WorldPoint, b: WorldPoint): number =>
  Math.hypot(a.x - b.x, a.z - b.z);

/** Distance along the ring to each point, and the length of the whole ring. */
export const ringDistances = (
  points: WorldPoint[],
): { at: number[]; total: number } => {
  const at: number[] = [0];
  for (let i = 1; i < points.length; i += 1) {
    at.push(at[i - 1] + distance(points[i - 1], points[i]));
  }
  const total =
    points.length > 1
      ? at[points.length - 1] + distance(points[points.length - 1], points[0])
      : 0;
  return { at, total };
};

/*
  A car further than this from every point on the line is not on it — a car in
  the pits, or one whose position is stale — and says nothing about where the
  line's distances start.
*/
const MAX_SNAP_METRES = 40;
/** Cars needed before the alignment is believed. */
const MIN_CALIBRATION_CARS = 6;
/** How tightly the cars must agree, as the length of their mean direction (1 is perfect). */
const MIN_AGREEMENT = 0.9;

/**
 * The lap distance of every point on the line.
 *
 * The line carries no distances, so they are anchored to the cars: each car
 * reports both where it is and how far round the lap it is, which pins down
 * where the line's own zero sits. Two things are unknown — the offset, and
 * whether the points run with the cars or against them — and both come out of
 * the same comparison. Offsets are averaged as angles around the lap, because a
 * car just either side of the start/finish line would otherwise average to
 * mid-lap.
 *
 * Returns `undefined` when too few cars sit on the line, or they disagree about
 * where it starts. Not knowing is the right answer: a sector painted in the wrong
 * place is worse than none.
 */
export const alignLapDistance = (
  points: WorldPoint[],
  cars: LocatedCar[],
  trackLength: number,
): number[] | undefined => {
  if (points.length < 3 || !(trackLength > 0)) {
    return undefined;
  }

  const { at, total } = ringDistances(points);
  if (!(total > 0)) {
    return undefined;
  }
  // The ring is measured in world metres and the lap in game metres; they
  // should agree, and scaling removes the little by which they do not.
  const scale = trackLength / total;

  const nearest = cars
    .map((car) => {
      let best = -1;
      let bestDistance = Infinity;
      points.forEach((point, index) => {
        const d = distance(point, car);
        if (d < bestDistance) {
          bestDistance = d;
          best = index;
        }
      });
      return { car, index: best, off: bestDistance };
    })
    .filter((match) => match.index >= 0 && match.off <= MAX_SNAP_METRES);

  if (nearest.length < MIN_CALIBRATION_CARS) {
    return undefined;
  }

  const fit = (direction: 1 | -1) => {
    let sin = 0;
    let cos = 0;
    nearest.forEach(({ car, index }) => {
      const along = direction * at[index] * scale;
      const angle =
        (wrap(car.lapDist - along, trackLength) / trackLength) * TWO_PI;
      sin += Math.sin(angle);
      cos += Math.cos(angle);
    });
    const agreement = Math.hypot(sin, cos) / nearest.length;
    const offset = (wrap(Math.atan2(sin, cos), TWO_PI) / TWO_PI) * trackLength;
    return { agreement, offset, direction };
  };

  const forward = fit(1);
  const backward = fit(-1);
  const best = forward.agreement >= backward.agreement ? forward : backward;

  if (best.agreement < MIN_AGREEMENT) {
    return undefined;
  }

  return at.map((s) =>
    wrap(best.offset + best.direction * s * scale, trackLength),
  );
};

export interface Corner {
  /** One-based, counted from the start/finish line in the direction of travel. */
  number: number;
  /** Lap distance where it begins and ends, metres. */
  start: number;
  end: number;
  apex: number;
  direction: 'left' | 'right';
}

/*
  Tuning, set against the live Monza line, whose eleven official turns this must
  reproduce — and does: both chicanes split into their two turns, Ascari into
  three, and the long gentle Curva Grande is kept. A corner is a stretch where
  the line is turning harder than `MIN_CURVATURE` (about a 400 m radius), joined
  across short gaps, and big enough overall to be a corner rather than a kink.
  Tightening it to 0.005 loses Curva Grande; loosening it to 0.002 merges the
  Roggia chicane into one.
*/
const MIN_CURVATURE = 0.0025;
const WINDOW_METRES = 30;
const MERGE_GAP_METRES = 35;
const MIN_TURN_RADIANS = 0.5;

/**
 * Finds the corners round the lap and numbers them from the start/finish line.
 *
 * Direction changes split a run into separate corners, which is what makes a
 * chicane two turns and Ascari three, as circuits number them. The numbering is
 * an estimate from shape alone: a circuit that numbers a flat-out kink, or runs
 * two corners as one, will differ.
 */
export const detectCorners = (
  points: WorldPoint[],
  lapDists: number[],
  trackLength: number,
): Corner[] => {
  const n = points.length;
  if (n < 12 || lapDists.length !== n || !(trackLength > 0)) {
    return [];
  }

  // Walk the ring in the direction of travel, starting at the line.
  const order = Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => lapDists[a] - lapDists[b],
  );
  const ordered = order.map((i) => points[i]);
  const dist = order.map((i) => lapDists[i]);

  const heading = ordered.map((point, i) => {
    const next = ordered[(i + 1) % n];
    return Math.atan2(next.z - point.z, next.x - point.x);
  });

  const stepAt = (i: number): number => {
    const a = dist[i];
    const b = dist[(i + 1) % n];
    return wrap(b - a, trackLength);
  };

  // Signed curvature at each point: the turn between the headings a window
  // either side, over the distance they span.
  const curvature = ordered.map((_, i) => {
    let behind = 0;
    let before = i;
    while (behind < WINDOW_METRES) {
      before = (before - 1 + n) % n;
      behind += stepAt(before);
      if (before === i) {
        break;
      }
    }
    let ahead = 0;
    let after = i;
    while (ahead < WINDOW_METRES) {
      ahead += stepAt(after);
      after = (after + 1) % n;
      if (after === i) {
        break;
      }
    }
    const turn = wrapAngle(heading[after] - heading[before]);
    const span = behind + ahead;
    return span > 0 ? turn / span : 0;
  });

  interface Run {
    from: number;
    to: number;
    sign: 1 | -1;
    turn: number;
  }

  const runs: Run[] = [];
  let current: Run | undefined;

  for (let i = 0; i < n; i += 1) {
    const k = curvature[i];
    const sign: 1 | -1 | 0 =
      k > MIN_CURVATURE ? 1 : k < -MIN_CURVATURE ? -1 : 0;
    if (sign !== 0 && current && current.sign === sign) {
      current.to = i;
      current.turn += Math.abs(k) * stepAt(i);
    } else if (sign !== 0) {
      current = { from: i, to: i, sign, turn: Math.abs(k) * stepAt(i) };
      runs.push(current);
    } else {
      current = undefined;
    }
  }

  // Join same-direction runs split by a short straight stretch.
  const merged: Run[] = [];
  runs.forEach((run) => {
    const last = merged[merged.length - 1];
    if (
      last &&
      last.sign === run.sign &&
      dist[run.from] - dist[last.to] < MERGE_GAP_METRES
    ) {
      last.to = run.to;
      last.turn += run.turn;
    } else {
      merged.push({ ...run });
    }
  });

  return merged
    .filter((run) => run.turn >= MIN_TURN_RADIANS)
    .map((run, index) => {
      const start = dist[run.from];
      const end = dist[run.to];
      return {
        number: index + 1,
        start,
        end,
        apex: (start + end) / 2,
        // The game's world is left-handed, so a positive turn in x/z is a left.
        // Checked against Monza, whose first chicane is right then left.
        direction: run.sign > 0 ? ('left' as const) : ('right' as const),
      };
    });
};

/** How far from a corner's ends a car still counts as being in it. */
const CORNER_MARGIN_METRES = 40;

/**
 * Where a car is, in the one way a steward actually says it: which turn.
 *
 * In or just outside a corner it is that turn. On a straight it is named after
 * the corner it has just left, because that is where a car that has gone off
 * will have come from; the stretch before turn one has no corner behind it on
 * this lap, so it takes the last turn of the one before.
 */
export const turnLabel = (
  lapDist: number,
  corners: Corner[],
  trackLength: number,
): string | undefined => {
  if (!corners.length || !(trackLength > 0)) {
    return undefined;
  }
  const at = wrap(lapDist, trackLength);

  const inside = corners.find(
    (corner) =>
      at >= corner.start - CORNER_MARGIN_METRES &&
      at <= corner.end + CORNER_MARGIN_METRES,
  );
  if (inside) {
    return `Turn ${inside.number}`;
  }

  const behind = [...corners].reverse().find((corner) => corner.end < at);
  const previous = behind ?? corners[corners.length - 1];
  return `After Turn ${previous.number}`;
};

export type SectorBoundaries = [number, number];

/**
 * The runs of consecutive point indices that fall in a sector, as `[from, to]`
 * pairs, for drawing it as a path along the line.
 *
 * Indices are in the line's own order, which need not start at the start/finish
 * line, so a sector straddling the point where the ring was cut comes back as two
 * runs.
 */
export const sectorRuns = (
  lapDists: number[],
  sector: 1 | 2 | 3,
  boundaries: SectorBoundaries,
  trackLength: number,
): Array<[number, number]> => {
  const [first, second] = boundaries;
  const lower = sector === 1 ? 0 : sector === 2 ? first : second;
  const upper = sector === 1 ? first : sector === 2 ? second : trackLength;

  const runs: Array<[number, number]> = [];
  let from: number | undefined;

  lapDists.forEach((d, index) => {
    const inside = d >= lower && d < upper;
    if (inside && from === undefined) {
      from = index;
    }
    if (!inside && from !== undefined) {
      // One past, so the drawn path reaches the first point outside and joins
      // the next sector without a gap.
      runs.push([from, index]);
      from = undefined;
    }
  });
  if (from !== undefined) {
    runs.push([from, lapDists.length - 1]);
  }
  return runs;
};

/** Points a sector run covers, reaching the one after so neighbours meet. */
export const runPoints = (
  points: TrackPoints[],
  run: [number, number],
): TrackPoints[] => points.slice(run[0], Math.min(points.length, run[1] + 1));
