import { LiveIncidentFrame } from '@types';
import {
  SceneCar,
  carAt,
  closestApproach,
  closingSpeed,
  groundLevel,
  scenePoints,
  separation,
  timeRange,
} from './incidentScene';

/** A car driving north at `speed` m/s, one frame every 0.1 s. */
const northbound = (
  startZ: number,
  speed: number,
  x = 0,
  from = -1,
  to = 1,
): LiveIncidentFrame[] => {
  const frames: LiveIncidentFrame[] = [];
  for (let t = from; t <= to + 1e-9; t += 0.1) {
    const rounded = Math.round(t * 10) / 10;
    frames.push({
      t: rounded,
      x,
      y: 5 + rounded,
      z: startZ + speed * rounded,
      vx: 0,
      vy: 0,
      vz: speed,
      speed,
      yaw: 0,
      throttle: 1,
      brake: 0,
      steering: 0,
      lapDist: 100 + startZ + speed * rounded,
      pathLateral: 0,
      trackEdge: 5,
      flag: 0,
      sector: 1,
      lap: 3,
    });
  }
  return frames;
};

const car = (key: string, frames: LiveIncidentFrame[]): SceneCar => ({
  key,
  label: key,
  colour: '#fff',
  frames,
});

describe('carAt', () => {
  it('should give nothing for a car with no frames', () => {
    expect(carAt([], 0)).toBeNull();
  });

  it('should read a frame exactly where there is one', () => {
    expect(carAt(northbound(0, 50), 0)).toMatchObject({ z: 0, speed: 50 });
  });

  it('should interpolate between two frames', () => {
    const state = carAt(northbound(0, 50), 0.05)!;

    expect(state.z).toBeCloseTo(2.5, 5);
    expect(state.y).toBeCloseTo(5.05, 5);
  });

  it('should wait at the first position before the capture begins', () => {
    const frames = northbound(0, 50);

    expect(carAt(frames, -10)!.z).toBeCloseTo(frames[0].z, 5);
  });

  it('should wait at the last position after the capture ends', () => {
    const frames = northbound(0, 50);

    expect(carAt(frames, 10)!.z).toBeCloseTo(frames[frames.length - 1].z, 5);
  });

  it('should face the way the car is travelling', () => {
    expect(carAt(northbound(0, 50), 0)!.heading).toBeCloseTo(0, 5);

    const east = northbound(0, 50).map((frame) => ({
      ...frame,
      vx: 50,
      vz: 0,
    }));
    expect(carAt(east, 0)!.heading).toBeCloseTo(Math.PI / 2, 5);
  });

  it('should keep a heading for a car that has stopped', () => {
    const frames = northbound(0, 50).map((frame, i) =>
      i > 10 ? { ...frame, vx: 0, vz: 0, speed: 0 } : frame,
    );

    expect(carAt(frames, 0.8)!.heading).toBeCloseTo(0, 5);
  });

  it('should turn the short way across north', () => {
    const frames = northbound(0, 50, 0, 0, 0.1);
    frames[0] = { ...frames[0], vx: -5, vz: 50 }; // slightly west of north
    frames[1] = { ...frames[1], vx: 5, vz: 50 }; // slightly east of north

    const { heading } = carAt(frames, 0.05)!;

    expect(Math.abs(heading)).toBeLessThan(0.05);
  });
});

describe('timeRange', () => {
  it('should cover every car', () => {
    expect(
      timeRange([
        car('a', northbound(0, 50, 0, -2, 1)),
        car('b', northbound(0, 50, 0, -1, 3)),
      ]),
    ).toEqual({ from: -2, to: 3 });
  });

  it('should be nothing for no cars', () => {
    expect(timeRange([])).toEqual({ from: 0, to: 0 });
  });
});

describe('separation and closing speed', () => {
  it('should measure the gap on the ground', () => {
    const a = carAt(northbound(0, 0, 0), 0)!;
    const b = carAt(northbound(0, 0, 3), 0)!;

    expect(separation(a, b)).toBeCloseTo(3, 5);
  });

  it('should ignore a difference in height', () => {
    const a = carAt(northbound(0, 0, 0), 0)!;
    const b = { ...carAt(northbound(0, 0, 0), 0)!, y: 500 };

    expect(separation(a, b)).toBe(0);
  });

  it('should be positive for a car closing on one ahead', () => {
    const behind = northbound(-30, 60);
    const ahead = northbound(0, 50);

    expect(closingSpeed(behind, ahead, 0)).toBeCloseTo(10, 3);
  });

  it('should be negative as they draw apart', () => {
    const behind = northbound(-30, 40);
    const ahead = northbound(0, 50);

    expect(closingSpeed(behind, ahead, 0)).toBeCloseTo(-10, 3);
  });

  it('should be nothing with a car missing', () => {
    expect(closingSpeed([], northbound(0, 50), 0)).toBeNull();
  });
});

describe('closestApproach', () => {
  it('should find when two cars were nearest, and how near', () => {
    // One stopped at z = 0; the other arrives at it at t = 0.
    const still = northbound(0, 0, 1);
    const arriving = northbound(0, 20);

    const best = closestApproach(still, arriving, { from: -1, to: 1 })!;

    expect(best.t).toBeCloseTo(0, 1);
    expect(best.distance).toBeCloseTo(1, 1);
  });

  it('should be nothing when a car has no frames', () => {
    expect(
      closestApproach([], northbound(0, 5), { from: -1, to: 1 }),
    ).toBeNull();
  });
});

describe('ground level and scene points', () => {
  const cars = [car('a', northbound(0, 50)), car('b', northbound(0, 50, 4))];

  it('should take the lowest point anywhere as the ground', () => {
    expect(groundLevel(cars)).toBeCloseTo(4, 5);
  });

  it('should be zero for an empty capture', () => {
    expect(groundLevel([])).toBe(0);
  });

  it('should list every position, lowered onto the ground', () => {
    const points = scenePoints(cars, groundLevel(cars));

    expect(points).toHaveLength(cars[0].frames.length * 2);
    expect(Math.min(...points.map((p) => p.y))).toBeCloseTo(0, 5);
  });
});
