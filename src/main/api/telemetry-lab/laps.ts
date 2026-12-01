import {
  TelemetryChannelKey,
  TelemetryLapData,
  TelemetryLapSummary,
} from '@/shared/telemetryLab';
import { LdChannel, LdFile } from './ld-parser';

/**
 * Laps and distance-aligned series out of a parsed `.ld` file.
 *
 * Every channel in the file runs on its own clock, from the moment the logger
 * started: sample `i` of a channel at `f` Hz happened at `i / f` seconds. That
 * is the only time base there is — the logged "Session Elapsed Time" is stored
 * in whole seconds — so lap boundaries are found by *index* in the 50 Hz
 * `Lap Number` channel, which gives them to the nearest 20 ms.
 */

/** Spacing of the aligned series, in metres. */
export const ALIGNED_STEP_METRES = 4;

/** A lap shorter than this share of the longest one did not go all the way round. */
const COMPLETE_SHARE = 0.97;

interface LapWindow {
  lap: number;
  /** Seconds from logger start. */
  start: number;
  end: number;
  /** Whether a lap followed it — an unfinished final lap has no honest end. */
  closed: boolean;
}

const channelOf = (ld: LdFile, name: string): LdChannel | undefined =>
  ld.channels.get(name);

/** Linear read of a channel at a time, clamped to its ends. */
const valueAt = (channel: LdChannel, seconds: number): number => {
  const { values, freq } = channel;
  const position = seconds * freq;
  if (position <= 0) {
    return values[0];
  }
  const last = values.length - 1;
  if (position >= last) {
    return values[last];
  }
  const lower = Math.floor(position);
  const fraction = position - lower;
  return values[lower] + (values[lower + 1] - values[lower]) * fraction;
};

const round = (value: number, places: number): number => {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
};

const lapWindows = (ld: LdFile): LapWindow[] => {
  const lapNumber = channelOf(ld, 'Lap Number');
  if (!lapNumber || lapNumber.values.length === 0) {
    return [];
  }

  const { values, freq } = lapNumber;
  const windows: LapWindow[] = [];
  let startIndex = 0;

  for (let i = 1; i <= values.length; i += 1) {
    if (i === values.length || values[i] !== values[startIndex]) {
      windows.push({
        lap: values[startIndex],
        start: startIndex / freq,
        end: i / freq,
        closed: i < values.length,
      });
      startIndex = i;
    }
  }

  return windows;
};

/**
 * Where, within a lap's time window, the car had got to: `[seconds, metres]`
 * pairs that only ever advance. `Lap Distance` is reported at 5 Hz and wobbles
 * back by a metre or two when the car is stationary, so it is made monotonic.
 */
const progressThrough = (
  distance: LdChannel,
  window: LapWindow,
): { seconds: number[]; metres: number[] } => {
  const seconds: number[] = [];
  const metres: number[] = [];
  const first = Math.max(0, Math.floor(window.start * distance.freq));
  const last = Math.min(
    distance.values.length - 1,
    Math.ceil(window.end * distance.freq),
  );
  let highest = -Infinity;

  for (let i = first; i <= last; i += 1) {
    const here = distance.values[i];
    if (here > highest) {
      highest = here;
      seconds.push(i / distance.freq);
      metres.push(here);
    }
  }

  return { seconds, metres };
};

/** Inverse of `progressThrough`: the time at which the car reached `metres`. */
const timeAtDistance = (
  progress: { seconds: number[]; metres: number[] },
  target: number,
  from: number,
): { time: number; index: number } => {
  const { seconds, metres } = progress;
  let index = from;
  while (index < metres.length - 2 && metres[index + 1] < target) {
    index += 1;
  }
  const span = metres[index + 1] - metres[index];
  const fraction = span > 0 ? (target - metres[index]) / span : 0;
  const clamped = Math.min(1, Math.max(0, fraction));
  return {
    time: seconds[index] + (seconds[index + 1] - seconds[index]) * clamped,
    index,
  };
};

/** The furthest the car got round in a window, in metres. */
const coverage = (distance: LdChannel, window: LapWindow): number => {
  const { metres } = progressThrough(distance, window);
  if (metres.length === 0) {
    return 0;
  }
  return metres[metres.length - 1] - Math.max(0, metres[0]);
};

const throughPits = (ld: LdFile, window: LapWindow): boolean => {
  const pits = channelOf(ld, 'In Pits');
  if (!pits) {
    return false;
  }
  const first = Math.floor(window.start * pits.freq);
  const last = Math.min(
    pits.values.length - 1,
    Math.ceil(window.end * pits.freq),
  );
  for (let i = first; i <= last; i += 1) {
    if (pits.values[i] > 0) {
      return true;
    }
  }
  return false;
};

/** Every lap in the file, with its time where it has an honest one. */
export const summariseLaps = (ld: LdFile): TelemetryLapSummary[] => {
  const distance = channelOf(ld, 'Lap Distance');
  const windows = lapWindows(ld);
  if (!distance || windows.length === 0) {
    return [];
  }

  const coverages = windows.map((window) => coverage(distance, window));
  const longest = Math.max(...coverages, 0);

  return windows.map((window, index) => {
    const complete =
      window.closed &&
      longest > 0 &&
      coverages[index] >= longest * COMPLETE_SHARE;
    const pit = throughPits(ld, window);
    return {
      lap: window.lap,
      // A lap that begins or ends in the pit lane is not a timed racing lap.
      lapTime: complete && !pit ? round(window.end - window.start, 3) : null,
      pit,
      complete,
    };
  });
};

/** What a channel key reads from, and how a reading is made of it. */
interface ChannelSource {
  key: TelemetryChannelKey;
  from: string[];
  places: number;
}

const corners = ['FL', 'FR', 'RL', 'RR'] as const;

const CHANNEL_SOURCES: ChannelSource[] = [
  { key: 'speed', from: ['Ground Speed'], places: 1 },
  { key: 'throttle', from: ['Throttle Pos'], places: 1 },
  { key: 'brake', from: ['Brake Pos'], places: 1 },
  { key: 'steering', from: ['Steering'], places: 1 },
  { key: 'wheelAngle', from: ['Steering Wheel Position'], places: 0 },
  { key: 'gear', from: ['Gear'], places: 0 },
  { key: 'rpm', from: ['Engine RPM'], places: 0 },
  { key: 'gLat', from: ['G Force Lat'], places: 2 },
  { key: 'gLong', from: ['G Force Long'], places: 2 },
  ...corners.map(
    (corner): ChannelSource => ({
      key: `tyreTemp${corner}` as TelemetryChannelKey,
      from: [
        `Tyre Temp ${corner} Outer`,
        `Tyre Temp ${corner} Centre`,
        `Tyre Temp ${corner} Inner`,
      ],
      places: 1,
    }),
  ),
  ...corners.map(
    (corner): ChannelSource => ({
      key: `tyrePress${corner}` as TelemetryChannelKey,
      from: [`Tyre Pressure ${corner}`],
      places: 1,
    }),
  ),
  ...corners.map(
    (corner): ChannelSource => ({
      key: `brakeTemp${corner}` as TelemetryChannelKey,
      from: [`Brake Temp ${corner}`],
      places: 0,
    }),
  ),
  ...corners.map(
    (corner): ChannelSource => ({
      key: `susp${corner}` as TelemetryChannelKey,
      from: [`Susp Pos ${corner}`],
      places: 1,
    }),
  ),
  { key: 'fuel', from: ['Fuel Level'], places: 1 },
];

/**
 * One lap resampled onto a metre grid, or `null` when the file has no such lap
 * or no distance to align it by.
 */
export const buildLapData = (
  ld: LdFile,
  id: string,
  lap: number,
  step: number = ALIGNED_STEP_METRES,
): TelemetryLapData | null => {
  const distance = channelOf(ld, 'Lap Distance');
  const summaries = summariseLaps(ld);
  const windows = lapWindows(ld);
  const windowIndex = windows.findIndex((candidate) => candidate.lap === lap);
  if (!distance || windowIndex === -1) {
    return null;
  }

  const window = windows[windowIndex];
  const progress = progressThrough(distance, window);
  if (progress.metres.length < 3) {
    return null;
  }

  const startMetres = Math.max(0, progress.metres[0]);
  const endMetres = progress.metres[progress.metres.length - 1];
  const count = Math.floor((endMetres - startMetres) / step) + 1;
  if (count < 3) {
    return null;
  }

  const times: number[] = new Array(count);
  let cursor = 0;
  for (let i = 0; i < count; i += 1) {
    const found = timeAtDistance(progress, startMetres + i * step, cursor);
    times[i] = found.time;
    cursor = found.index;
  }
  const origin = window.start;

  const channels: Partial<Record<TelemetryChannelKey, number[]>> = {};
  CHANNEL_SOURCES.forEach(({ key, from, places }) => {
    const sources = from
      .map((name) => channelOf(ld, name))
      .filter((channel): channel is LdChannel => channel !== undefined);
    if (sources.length === 0) {
      return;
    }
    channels[key] = times.map((time) =>
      round(
        sources.reduce((sum, channel) => sum + valueAt(channel, time), 0) /
          sources.length,
        places,
      ),
    );
  });

  const x = channelOf(ld, 'GPS Longitude');
  const y = channelOf(ld, 'GPS Latitude');

  return {
    id,
    lap,
    lapTime: summaries[windowIndex]?.lapTime ?? null,
    step,
    time: times.map((time) => round(time - origin, 3)),
    channels,
    path: {
      x: x ? times.map((time) => round(valueAt(x, time), 7)) : [],
      y: y ? times.map((time) => round(valueAt(y, time), 7)) : [],
    },
  };
};
