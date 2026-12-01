/**
 * @jest-environment node
 */
import { TelemetryLapData, TrackHeightPoint } from '@/shared/telemetryLab';
import { toWorldMetres, withWorldPath } from './elevation';

const K = 111_320;

/** A lap that runs east along a straight line, one point per 10 m. */
const lapEast = (count = 50): TelemetryLapData => ({
  id: 'a.ld',
  lap: 1,
  lapTime: 10,
  step: 4,
  time: Array.from({ length: count }, (_, i) => i),
  channels: {},
  path: {
    x: Array.from({ length: count }, (_, i) => -135 + (i * 10) / K),
    y: Array.from({ length: count }, () => 0),
  },
});

/** The track map's racing line over the same ground, rising 1 m per point. */
const ramp = (count = 50): TrackHeightPoint[] =>
  Array.from({ length: count }, (_, i) => ({ x: i * 10, y: 20 + i, z: 0 }));

describe('toWorldMetres', () => {
  it('should turn the logged degrees into east and north metres', () => {
    const { x, z } = toWorldMetres(-134.995, 0.01);

    expect(x).toBeCloseTo(0.005 * K, 3);
    expect(z).toBeCloseTo(0.01 * K, 3);
  });
});

describe('withWorldPath', () => {
  it('should place the lap in metres', () => {
    const { world } = withWorldPath(lapEast(), null);

    expect(world!.x[10]).toBeCloseTo(100, 0);
    expect(world!.z[10]).toBeCloseTo(0, 0);
  });

  it('should leave the lap flat, and say so, when no heights are stored', () => {
    const { world } = withWorldPath(lapEast(), null);

    expect(world!.hasElevation).toBe(false);
    expect(Math.max(...world!.y)).toBe(0);
  });

  it('should take each point’s height from the nearest stored point', () => {
    const { world } = withWorldPath(lapEast(), ramp());

    expect(world!.hasElevation).toBe(true);
    // Lowest point is zero; the ramp rises by ~49 m over the lap.
    expect(Math.min(...world!.y)).toBe(0);
    expect(Math.max(...world!.y)).toBeGreaterThan(40);
  });

  it('should smooth out the stair-steps of nearest-point matching', () => {
    const { world } = withWorldPath(lapEast(), ramp(10));

    const steps = world!.y
      .slice(1)
      .map((value, i) => Math.abs(value - world!.y[i]));
    expect(Math.max(...steps)).toBeLessThan(2);
  });

  it('should not trust heights from a track the lap is not on', () => {
    const elsewhere = ramp().map((point) => ({ ...point, z: 5000 }));

    const { world } = withWorldPath(lapEast(), elsewhere);

    expect(world!.hasElevation).toBe(false);
    expect(Math.max(...world!.y)).toBe(0);
  });

  it('should return the lap as it was when it has no position', () => {
    const bare = { ...lapEast(), path: { x: [], y: [] } };

    expect(withWorldPath(bare, ramp())).toBe(bare);
  });

  it('should not change the lap’s other data', () => {
    const lap = lapEast();

    const placed = withWorldPath(lap, ramp());

    expect(placed.time).toBe(lap.time);
    expect(placed.path).toBe(lap.path);
  });
});
