import { TelemetryLapData } from '@/shared/telemetryLab';

/**
 * The sums behind the telemetry analysis screen, with nothing of React in them.
 */

export type TelemetryAxis = 'distance' | 'time';

export interface Domain {
  from: number;
  to: number;
}

/** `1:23.456`, or `—` for a lap with no time. */
export const formatLapTime = (seconds: number | null | undefined): string => {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return '—';
  }
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  const whole = Math.floor(rest);
  const thousandths = Math.round((rest - whole) * 1000);
  // Rounding 59.9996 up must carry, not print "60.000".
  const carry = thousandths === 1000;
  const shownRest = carry ? whole + 1 : whole;
  const shownMillis = carry ? 0 : thousandths;
  if (shownRest === 60) {
    return `${minutes + 1}:00.000`;
  }
  return `${minutes}:${String(shownRest).padStart(2, '0')}.${String(
    shownMillis,
  ).padStart(3, '0')}`;
};

/** `+0.123` or `-0.123` seconds, signed, for a gap between two laps. */
export const formatDelta = (seconds: number): string =>
  `${seconds >= 0 ? '+' : '-'}${Math.abs(seconds).toFixed(3)}`;

/** The x of every sample in a lap, on the chosen axis. */
export const axisValues = (
  lap: TelemetryLapData,
  axis: TelemetryAxis,
): number[] =>
  axis === 'time' ? lap.time : lap.time.map((_, index) => index * lap.step);

/** The extent of an axis for a lap. */
export const axisExtent = (
  lap: TelemetryLapData,
  axis: TelemetryAxis,
): Domain => {
  const last = lap.time.length - 1;
  return {
    from: 0,
    to: axis === 'time' ? (lap.time[last] ?? 0) : last * lap.step,
  };
};

/**
 * The index of the sample nearest `x` in an ascending list, by bisection.
 * An empty list has none, and answers 0.
 */
export const nearestIndex = (xs: readonly number[], x: number): number => {
  if (xs.length === 0) {
    return 0;
  }
  let low = 0;
  let high = xs.length - 1;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (xs[middle] <= x) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return Math.abs(xs[low] - x) <= Math.abs(xs[high] - x) ? low : high;
};

/**
 * How far ahead or behind `lap` is of `reference` at each point of the lap.
 * Both are on the same distance grid, so the sums are by index: the time each
 * took to reach that metre. Positive is behind (it took longer).
 */
export const deltaToReference = (
  lap: TelemetryLapData,
  reference: TelemetryLapData,
): number[] => {
  const count = Math.min(lap.time.length, reference.time.length);
  const delta: number[] = new Array(count);
  for (let i = 0; i < count; i += 1) {
    delta[i] = Math.round((lap.time[i] - reference.time[i]) * 1000) / 1000;
  }
  return delta;
};

/** Range with a little air round it, never zero-height. */
export const valueExtent = (
  series: ReadonlyArray<readonly number[] | undefined>,
  from = 0,
  to = Infinity,
): { min: number; max: number } => {
  let min = Infinity;
  let max = -Infinity;
  series.forEach((values) => {
    if (!values) {
      return;
    }
    const end = Math.min(values.length - 1, to);
    for (let i = Math.max(0, from); i <= end; i += 1) {
      const value = values[i];
      if (value < min) {
        min = value;
      }
      if (value > max) {
        max = value;
      }
    }
  });
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return { min: 0, max: 1 };
  }
  if (min === max) {
    return { min: min - 1, max: max + 1 };
  }
  const pad = (max - min) * 0.06;
  return { min: min - pad, max: max + pad };
};

/** Round tick values spanning a range: 1, 2, 5 times a power of ten. */
export const niceTicks = (min: number, max: number, target = 5): number[] => {
  const span = max - min;
  if (!(span > 0) || target < 1) {
    return [min];
  }
  const rough = span / target;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalised = rough / magnitude;
  let multiple = 10;
  if (normalised <= 1) {
    multiple = 1;
  } else if (normalised <= 2) {
    multiple = 2;
  } else if (normalised <= 5) {
    multiple = 5;
  }
  const step = multiple * magnitude;
  const ticks: number[] = [];
  for (
    let tick = Math.ceil(min / step) * step;
    tick <= max + 1e-9;
    tick += step
  ) {
    ticks.push(Math.round(tick / step) * step);
  }
  return ticks;
};

/**
 * Zoom a domain by `factor` (below 1 zooms in) about a fixed point, keeping the
 * point under the pointer where it was, and never past `bounds`.
 */
export const zoomDomain = (
  domain: Domain,
  anchor: number,
  factor: number,
  bounds: Domain,
  minimumSpan: number,
): Domain => {
  const fullSpan = bounds.to - bounds.from;
  const span = Math.min(
    fullSpan,
    Math.max(minimumSpan, (domain.to - domain.from) * factor),
  );
  const share = (anchor - domain.from) / (domain.to - domain.from || 1);
  let from = anchor - span * share;
  let to = from + span;
  if (from < bounds.from) {
    from = bounds.from;
    to = from + span;
  }
  if (to > bounds.to) {
    to = bounds.to;
    from = to - span;
  }
  return { from, to };
};

/** Slide a domain by `shift`, stopping at `bounds`. */
export const panDomain = (
  domain: Domain,
  shift: number,
  bounds: Domain,
): Domain => {
  const span = domain.to - domain.from;
  const from = Math.min(
    bounds.to - span,
    Math.max(bounds.from, domain.from + shift),
  );
  return { from, to: from + span };
};

/**
 * The colour of a stretch of track by what the driver was doing on it: on the
 * brakes, on the throttle, or neither.
 */
export const inputColour = (throttle: number, brake: number): string => {
  if (brake > 5) {
    return '#EF5350';
  }
  if (throttle > 5) {
    return '#66BB6A';
  }
  return '#9E9E9E';
};

/** Slow to fast, blue to red. */
export const speedColour = (speed: number, top: number): string => {
  const share = top > 0 ? Math.min(1, Math.max(0, speed / top)) : 0;
  const hue = 240 - share * 240;
  return `hsl(${Math.round(hue)}, 85%, 55%)`;
};
