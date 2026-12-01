import { TelemetryLapData } from '@/shared/telemetryLab';
import {
  axisExtent,
  axisValues,
  deltaToReference,
  formatDelta,
  formatLapTime,
  inputColour,
  nearestIndex,
  niceTicks,
  panDomain,
  speedColour,
  valueExtent,
  zoomDomain,
} from './telemetryMath';

const lap = (time: number[], step = 4): TelemetryLapData => ({
  id: 'a.ld',
  lap: 1,
  lapTime: time[time.length - 1] ?? null,
  step,
  time,
  channels: {},
  path: { x: [], y: [] },
});

describe('formatLapTime', () => {
  it('should write minutes, seconds and thousandths', () => {
    expect(formatLapTime(83.456)).toBe('1:23.456');
    expect(formatLapTime(242.68)).toBe('4:02.680');
  });

  it.each([null, undefined, NaN])('should show a dash for %p', (value) => {
    expect(formatLapTime(value as number)).toBe('—');
  });

  it('should carry when the thousandths round up to a whole second', () => {
    expect(formatLapTime(59.9996)).toBe('1:00.000');
    expect(formatLapTime(10.9996)).toBe('0:11.000');
  });
});

describe('formatDelta', () => {
  it('should always carry a sign', () => {
    expect(formatDelta(0.1234)).toBe('+0.123');
    expect(formatDelta(-1.5)).toBe('-1.500');
    expect(formatDelta(0)).toBe('+0.000');
  });
});

describe('axisValues and axisExtent', () => {
  const data = lap([0, 0.5, 1.1, 1.8]);

  it('should lay the distance axis out by the step', () => {
    expect(axisValues(data, 'distance')).toEqual([0, 4, 8, 12]);
    expect(axisExtent(data, 'distance')).toEqual({ from: 0, to: 12 });
  });

  it('should use the elapsed time on the time axis', () => {
    expect(axisValues(data, 'time')).toEqual([0, 0.5, 1.1, 1.8]);
    expect(axisExtent(data, 'time')).toEqual({ from: 0, to: 1.8 });
  });
});

describe('nearestIndex', () => {
  const xs = [0, 4, 8, 12];

  it.each([
    [-5, 0],
    [0, 0],
    [1.9, 0],
    [2.1, 1],
    [11, 3],
    [99, 3],
  ])('should find the sample nearest %p', (x, expected) => {
    expect(nearestIndex(xs, x)).toBe(expected);
  });

  it('should cope with no samples', () => {
    expect(nearestIndex([], 3)).toBe(0);
  });
});

describe('deltaToReference', () => {
  it('should be positive where the lap took longer to get there', () => {
    const delta = deltaToReference(lap([0, 1, 2.2]), lap([0, 1, 2]));

    expect(delta).toEqual([0, 0, 0.2]);
  });

  it('should be negative where the lap was quicker', () => {
    expect(deltaToReference(lap([0, 0.9]), lap([0, 1]))[1]).toBe(-0.1);
  });

  it('should stop at the shorter of the two', () => {
    expect(deltaToReference(lap([0, 1, 2, 3]), lap([0, 1]))).toHaveLength(2);
  });
});

describe('valueExtent', () => {
  it('should span every series with a little air', () => {
    const { min, max } = valueExtent([
      [0, 10],
      [5, 20],
    ]);

    expect(min).toBeLessThan(0);
    expect(max).toBeGreaterThan(20);
  });

  it('should not return a zero-height range for a flat line', () => {
    const { min, max } = valueExtent([[3, 3, 3]]);

    expect(max - min).toBeGreaterThan(0);
  });

  it('should answer 0..1 when there is nothing', () => {
    expect(valueExtent([undefined, []])).toEqual({ min: 0, max: 1 });
  });

  it('should look only inside the window it is given', () => {
    const { max } = valueExtent([[0, 1, 2, 100]], 0, 2);

    expect(max).toBeLessThan(3);
  });
});

describe('niceTicks', () => {
  it('should step in round numbers', () => {
    expect(niceTicks(0, 100, 5)).toEqual([0, 20, 40, 60, 80, 100]);
  });

  it('should stay inside the range', () => {
    const ticks = niceTicks(3, 47, 4);

    expect(Math.min(...ticks)).toBeGreaterThanOrEqual(3);
    expect(Math.max(...ticks)).toBeLessThanOrEqual(47);
  });

  it('should return the one value when the range is empty', () => {
    expect(niceTicks(5, 5)).toEqual([5]);
  });
});

describe('zoomDomain and panDomain', () => {
  const bounds = { from: 0, to: 1000 };

  it('should zoom in about the point under the pointer', () => {
    const zoomed = zoomDomain({ from: 0, to: 1000 }, 500, 0.5, bounds, 10);

    expect(zoomed).toEqual({ from: 250, to: 750 });
  });

  it('should keep the anchor where it was on screen', () => {
    const zoomed = zoomDomain({ from: 0, to: 1000 }, 100, 0.5, bounds, 10);

    // 10% of the way along before, 10% of the way along after.
    expect((100 - zoomed.from) / (zoomed.to - zoomed.from)).toBeCloseTo(0.1, 5);
  });

  it('should not zoom out past the whole lap', () => {
    const zoomed = zoomDomain({ from: 200, to: 400 }, 300, 100, bounds, 10);

    expect(zoomed).toEqual(bounds);
  });

  it('should not zoom in past the minimum span', () => {
    const zoomed = zoomDomain({ from: 0, to: 100 }, 50, 0.0001, bounds, 20);

    expect(zoomed.to - zoomed.from).toBe(20);
  });

  it('should pan, and stop at the ends', () => {
    expect(panDomain({ from: 100, to: 200 }, 50, bounds)).toEqual({
      from: 150,
      to: 250,
    });
    expect(panDomain({ from: 100, to: 200 }, -500, bounds)).toEqual({
      from: 0,
      to: 100,
    });
    expect(panDomain({ from: 100, to: 200 }, 5000, bounds)).toEqual({
      from: 900,
      to: 1000,
    });
  });
});

describe('colours', () => {
  it('should mark braking, throttle and coasting differently', () => {
    const brake = inputColour(0, 80);
    const throttle = inputColour(90, 0);
    const coast = inputColour(0, 0);

    expect(new Set([brake, throttle, coast]).size).toBe(3);
  });

  it('should call it braking even with some throttle held', () => {
    expect(inputColour(40, 60)).toBe(inputColour(0, 60));
  });

  it('should run from blue when slow to red when fast', () => {
    expect(speedColour(0, 300)).toBe('hsl(240, 85%, 55%)');
    expect(speedColour(300, 300)).toBe('hsl(0, 85%, 55%)');
    expect(speedColour(999, 300)).toBe('hsl(0, 85%, 55%)');
  });
});
