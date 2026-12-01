import { CarState } from './incidentScene';
import { Vec3 } from './track3d';

/**
 * Putting the live field on the track in 3D.
 *
 * The game gives every car's position as east and north metres only. The track
 * map, which is in the same world, carries a height at every point of the
 * racing line, so a car takes the height of the point nearest it, and faces the
 * way the line runs there. Nothing here knows about React or a canvas.
 */

export interface TrackPoint {
  x: number;
  y: number;
  z: number;
}

/** What the scene needs to know about one car. */
export interface FieldCar {
  slotId: number;
  /** Car number, as shown on the car. */
  label: string;
  carClass: string;
  position: number;
  /** Where in the world, with height, measured from the track's lowest point. */
  state: CarState;
  /** On the racing line, in the pit lane, or in the garage. */
  onTrack: boolean;
}

/** Points either side used to read the direction the line runs in. */
const HEADING_SPAN = 3;

/** A car further from the line than this is not on the racing line. */
const ON_LINE_METRES = 25;

/** The lowest height on the line, which becomes ground level. */
export const trackFloor = (points: readonly TrackPoint[]): number => {
  let lowest = Infinity;
  points.forEach((point) => {
    lowest = Math.min(lowest, point.y);
  });
  return Number.isFinite(lowest) ? lowest : 0;
};

/** The line lowered onto the ground, ready to draw. */
export const groundedTrack = (points: readonly TrackPoint[]): Vec3[] => {
  const floor = trackFloor(points);
  return points.map((point) => ({
    x: point.x,
    y: point.y - floor,
    z: point.z,
  }));
};

/**
 * The index of the track point nearest a position, and how far away it is.
 * Searches the whole line: a field of 40 cars over a line of 1,400 points is
 * about 56,000 comparisons, which is nothing at five updates a second.
 */
export const nearestTrackPoint = (
  points: readonly TrackPoint[],
  x: number,
  z: number,
): { index: number; distance: number } | null => {
  if (points.length === 0) {
    return null;
  }
  let best = 0;
  let bestSquared = Infinity;
  for (let i = 0; i < points.length; i += 1) {
    const dx = points[i].x - x;
    const dz = points[i].z - z;
    const squared = dx * dx + dz * dz;
    if (squared < bestSquared) {
      bestSquared = squared;
      best = i;
    }
  }
  return { index: best, distance: Math.sqrt(bestSquared) };
};

/**
 * Radians, 0 facing north and turning toward east, of the direction the line
 * runs at an index. The line is a loop, so the ends wrap.
 */
export const lineHeading = (
  points: readonly TrackPoint[],
  index: number,
): number => {
  const count = points.length;
  if (count < 2) {
    return 0;
  }
  const behind = points[(index - HEADING_SPAN + count * 2) % count];
  const ahead = points[(index + HEADING_SPAN) % count];
  return Math.atan2(ahead.x - behind.x, ahead.z - behind.z);
};

interface PositionedStanding {
  slotId?: number;
  carNumber: string;
  carClass: string;
  position: number;
  posX?: number;
  posZ?: number;
  speedKph?: number;
}

/**
 * Every car the game has a position for, on the line at its height and facing
 * along it. A car with no position is left out rather than drawn at the world's
 * origin: missing is not zero.
 */
export const placeField = (
  standings: readonly PositionedStanding[],
  points: readonly TrackPoint[],
): FieldCar[] => {
  const floor = trackFloor(points);
  return standings.flatMap((standing): FieldCar[] => {
    if (
      standing.slotId === undefined ||
      standing.posX === undefined ||
      standing.posZ === undefined
    ) {
      return [];
    }
    const near = nearestTrackPoint(points, standing.posX, standing.posZ);
    if (!near) {
      return [];
    }
    return [
      {
        slotId: standing.slotId,
        label: standing.carNumber,
        carClass: standing.carClass,
        position: standing.position,
        onTrack: near.distance <= ON_LINE_METRES,
        state: {
          x: standing.posX,
          y: points[near.index].y - floor,
          z: standing.posZ,
          speed: (standing.speedKph ?? 0) / 3.6,
          throttle: 0,
          brake: 0,
          steering: 0,
          heading: lineHeading(points, near.index),
          lapDist: 0,
        },
      },
    ];
  });
};

/** A point on the focused car's trail: where it was and what it was doing. */
export interface TrailPoint {
  x: number;
  y: number;
  z: number;
  throttle: number;
  brake: number;
}

/** How many points of trail are kept: about a minute at the position feed's rate. */
export const TRAIL_LENGTH = 300;

/**
 * Add a point to a trail, dropping the oldest past the limit. A car that has not
 * moved adds nothing, so a stopped car does not wind its history up into a heap.
 */
export const extendTrail = (
  trail: readonly TrailPoint[],
  point: TrailPoint,
  minimumStep = 0.5,
): TrailPoint[] => {
  const last = trail[trail.length - 1];
  if (last && Math.hypot(point.x - last.x, point.z - last.z) < minimumStep) {
    return trail as TrailPoint[];
  }
  const next = [...trail, point];
  return next.length > TRAIL_LENGTH
    ? next.slice(next.length - TRAIL_LENGTH)
    : next;
};
