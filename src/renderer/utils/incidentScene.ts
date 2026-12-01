import { LiveIncidentFrame } from '@types';
import { Vec3 } from './track3d';

/**
 * The sums behind the incident 3D replay.
 *
 * The app captures a few seconds of each involved car either side of a contact:
 * world position (metres, with height), velocity and the driver's inputs. Time
 * is relative to the contact, so `t: 0` is the moment of contact and negative is
 * before it. Nothing here touches React or a canvas.
 */

export interface SceneCar {
  key: string;
  /** What to call it on screen: `#7`, or the driver's name. */
  label: string;
  colour: string;
  frames: LiveIncidentFrame[];
}

export interface CarState {
  x: number;
  y: number;
  z: number;
  /** Metres a second. */
  speed: number;
  throttle: number;
  brake: number;
  steering: number;
  /**
   * Radians, 0 facing north (+z) and turning toward east (+x). From the car's
   * velocity, which is the best direction there is: the capture has a yaw rate
   * but no yaw.
   */
  heading: number;
  lapDist: number;
}

/** Colours for the cars in a replay, in order. */
export const CAR_COLOURS = [
  '#4FC3F7',
  '#FFB74D',
  '#81C784',
  '#CE93D8',
] as const;

/** Below this speed the velocity says nothing about which way the car faces. */
const MIN_HEADING_SPEED = 1.5;

const lerp = (a: number, b: number, share: number): number =>
  a + (b - a) * share;

/** The first index whose time is at or after `t`, by bisection. */
const upperIndex = (
  frames: readonly LiveIncidentFrame[],
  t: number,
): number => {
  let low = 0;
  let high = frames.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (frames[middle].t < t) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
};

const headingOf = (frame: LiveIncidentFrame, fallback: number): number =>
  Math.hypot(frame.vx, frame.vz) >= MIN_HEADING_SPEED
    ? Math.atan2(frame.vx, frame.vz)
    : fallback;

/** Turn between two headings the short way round. */
const lerpAngle = (a: number, b: number, share: number): number => {
  const difference = ((b - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return a + difference * share;
};

/**
 * Where a car was at time `t`, between its two nearest frames. A time outside
 * the captured window gives the nearest end, so the car waits where it was
 * first or last seen rather than vanishing. `null` for a car with no frames.
 */
export const carAt = (
  frames: readonly LiveIncidentFrame[],
  t: number,
): CarState | null => {
  if (frames.length === 0) {
    return null;
  }
  const after = upperIndex(frames, t);
  const before = Math.max(0, after - 1);
  const a = frames[before];
  const b = frames[after];
  const span = b.t - a.t;
  const share = span > 0 ? Math.min(1, Math.max(0, (t - a.t) / span)) : 0;

  // Speed, not heading, decides whether the direction is believable.
  const headingA = headingOf(a, headingOf(b, 0));
  const headingB = headingOf(b, headingA);

  return {
    x: lerp(a.x, b.x, share),
    y: lerp(a.y, b.y, share),
    z: lerp(a.z, b.z, share),
    speed: lerp(a.speed, b.speed, share),
    throttle: lerp(a.throttle, b.throttle, share),
    brake: lerp(a.brake, b.brake, share),
    steering: lerp(a.steering, b.steering, share),
    heading: lerpAngle(headingA, headingB, share),
    lapDist: lerp(a.lapDist, b.lapDist, share),
  };
};

/** The span of time the capture covers, across every car. */
export const timeRange = (
  cars: readonly SceneCar[],
): { from: number; to: number } => {
  let from = Infinity;
  let to = -Infinity;
  cars.forEach((car) => {
    if (car.frames.length > 0) {
      from = Math.min(from, car.frames[0].t);
      to = Math.max(to, car.frames[car.frames.length - 1].t);
    }
  });
  return Number.isFinite(from) ? { from, to } : { from: 0, to: 0 };
};

/** Metres apart on the ground. */
export const separation = (a: CarState, b: CarState): number =>
  Math.hypot(a.x - b.x, a.z - b.z);

/**
 * How fast two cars are coming together, in metres a second: positive closing,
 * negative drawing apart. From the gap a short moment either side of `t`.
 */
export const closingSpeed = (
  a: readonly LiveIncidentFrame[],
  b: readonly LiveIncidentFrame[],
  t: number,
  window = 0.1,
): number | null => {
  const before = [carAt(a, t - window), carAt(b, t - window)] as const;
  const after = [carAt(a, t + window), carAt(b, t + window)] as const;
  if (!before[0] || !before[1] || !after[0] || !after[1]) {
    return null;
  }
  return (
    (separation(before[0], before[1]) - separation(after[0], after[1])) /
    (2 * window)
  );
};

/** The moment two cars were closest, and how close, over the captured window. */
export const closestApproach = (
  a: readonly LiveIncidentFrame[],
  b: readonly LiveIncidentFrame[],
  range: { from: number; to: number },
  step = 0.02,
): { t: number; distance: number } | null => {
  let best: { t: number; distance: number } | null = null;
  for (let t = range.from; t <= range.to + 1e-9; t += step) {
    const first = carAt(a, t);
    const second = carAt(b, t);
    if (first && second) {
      const distance = separation(first, second);
      if (!best || distance < best.distance) {
        best = { t, distance };
      }
    }
  }
  return best;
};

/**
 * Every captured position, for framing the camera. Heights are measured from
 * `floor` so the scene sits on the ground.
 */
export const scenePoints = (cars: readonly SceneCar[], floor: number): Vec3[] =>
  cars.flatMap((car) =>
    car.frames.map((frame) => ({
      x: frame.x,
      y: frame.y - floor,
      z: frame.z,
    })),
  );

/** The lowest height anywhere in the capture, which becomes ground level. */
export const groundLevel = (cars: readonly SceneCar[]): number => {
  let lowest = Infinity;
  cars.forEach((car) =>
    car.frames.forEach((frame) => {
      lowest = Math.min(lowest, frame.y);
    }),
  );
  return Number.isFinite(lowest) ? lowest : 0;
};
