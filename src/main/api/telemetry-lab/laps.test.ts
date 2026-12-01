/**
 * @jest-environment node
 */
import { buildLd, buildStint } from './ldFixture';
import { buildLapData, summariseLaps } from './laps';
import { parseLd } from './ld-parser';

const stint = () => parseLd(buildStint())!;

describe('summariseLaps', () => {
  it('should find every lap in the file', () => {
    expect(summariseLaps(stint()).map((lap) => lap.lap)).toEqual([1, 2, 3]);
  });

  it('should time a lap to the sample it started and ended on', () => {
    const [first, second] = summariseLaps(stint());

    expect(first.lapTime).toBe(20);
    expect(second.lapTime).toBe(19);
  });

  it('should give no time to a lap the file stops in the middle of', () => {
    const last = summariseLaps(stint())[2];

    expect(last).toMatchObject({ lapTime: null, complete: false });
  });

  it('should call a lap that goes the whole way round complete', () => {
    const [first, second] = summariseLaps(stint());

    expect(first.complete).toBe(true);
    expect(second.complete).toBe(true);
  });

  it('should mark a lap that passes through the pit lane, and not time it', () => {
    const ld = stint();
    const pits = ld.channels.get('In Pits')!;
    // The second lap's distance samples start at index 100.
    pits.values[150] = 1;

    const [first, second] = summariseLaps(ld);

    expect(first.pit).toBe(false);
    expect(second).toMatchObject({ pit: true, lapTime: null });
  });

  it('should answer nothing for a file with no laps in it', () => {
    expect(
      summariseLaps(parseLd(buildLd([{ name: 'Gear', freq: 10, raw: [1] }]))!),
    ).toEqual([]);
  });
});

describe('buildLapData', () => {
  it('should put a lap on a grid of equal steps in distance', () => {
    const data = buildLapData(stint(), 'a.ld', 1)!;

    expect(data.step).toBe(4);
    // 0..990 m in 4 m steps.
    expect(data.time).toHaveLength(248);
    expect(data.time[0]).toBe(0);
  });

  it('should say when the car reached each point', () => {
    const data = buildLapData(stint(), 'a.ld', 1)!;

    // 50 m/s: 400 m (the 101st sample) is at 8 s.
    expect(data.time[100]).toBeCloseTo(8, 1);
  });

  it('should show the faster lap reaching the same metre sooner', () => {
    const one = buildLapData(stint(), 'a.ld', 1)!;
    const two = buildLapData(stint(), 'a.ld', 2)!;

    expect(two.time[100]).toBeLessThan(one.time[100]);
  });

  it('should carry a channel along the lap at its own rate', () => {
    const data = buildLapData(stint(), 'a.ld', 2)!;

    expect(data.channels.speed?.[10]).toBe(120);
  });

  it('should average the three bands of a tyre into one temperature', () => {
    const data = buildLapData(stint(), 'a.ld', 1)!;

    expect(data.channels.tyreTempFL?.[5]).toBe(90);
  });

  it('should leave out a channel the file does not have', () => {
    const data = buildLapData(stint(), 'a.ld', 1)!;

    expect(data.channels.fuel).toBeUndefined();
  });

  it('should carry the racing line and keep it as long as the lap', () => {
    const data = buildLapData(stint(), 'a.ld', 1)!;

    expect(data.path.x).toHaveLength(data.time.length);
    expect(data.path.y).toHaveLength(data.time.length);
  });

  it('should carry the lap time of a timed lap, and none for a partial one', () => {
    expect(buildLapData(stint(), 'a.ld', 1)!.lapTime).toBe(20);
    expect(buildLapData(stint(), 'a.ld', 3)!.lapTime).toBeNull();
  });

  it('should answer nothing for a lap that is not in the file', () => {
    expect(buildLapData(stint(), 'a.ld', 99)).toBeNull();
  });

  it('should never go backwards in time', () => {
    const { time } = buildLapData(stint(), 'a.ld', 2)!;

    time.slice(1).forEach((value, i) => {
      expect(value).toBeGreaterThanOrEqual(time[i]);
    });
  });
});
