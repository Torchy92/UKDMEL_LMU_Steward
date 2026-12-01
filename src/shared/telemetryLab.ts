/**
 * What the telemetry analysis screen and the main process agree on.
 *
 * Kept free of anything from Electron or Node so the renderer can import it.
 */

/** One logged stint: a `.ld` file in the game's `LOG` folder. */
export interface TelemetrySessionSummary {
  /** The file name, which is also its identity. */
  id: string;
  track: string;
  /** `P1`, `Q1`, `R1`, ... as the game names the file. */
  sessionCode: string;
  /** ISO time the file was started, read from its name. */
  startedAt: string | null;
  sizeBytes: number;
}

export interface TelemetryLapSummary {
  lap: number;
  /** Seconds, or `null` for a lap that did not run start to finish. */
  lapTime: number | null;
  /** Out-laps, in-laps and anything that passed through the pit lane. */
  pit: boolean;
  /** Whether the lap covers the whole circuit. */
  complete: boolean;
}

export interface TelemetrySessionDetail {
  id: string;
  track: string;
  sessionCode: string;
  laps: TelemetryLapSummary[];
  /** Fastest complete, non-pit lap, when there is one. */
  bestLap: number | null;
}

/** The channels a lap is offered with. Order is the order they are listed in. */
export const TELEMETRY_CHANNEL_KEYS = [
  'speed',
  'throttle',
  'brake',
  'steering',
  'wheelAngle',
  'gear',
  'rpm',
  'gLat',
  'gLong',
  'tyreTempFL',
  'tyreTempFR',
  'tyreTempRL',
  'tyreTempRR',
  'tyrePressFL',
  'tyrePressFR',
  'tyrePressRL',
  'tyrePressRR',
  'brakeTempFL',
  'brakeTempFR',
  'brakeTempRL',
  'brakeTempRR',
  'suspFL',
  'suspFR',
  'suspRL',
  'suspRR',
  'fuel',
] as const;

export type TelemetryChannelKey = (typeof TELEMETRY_CHANNEL_KEYS)[number];

/**
 * One lap on a common distance axis: every channel has a value every `step`
 * metres from the line, so two laps (even from different days) line up by
 * index.
 */
export interface TelemetryLapData {
  id: string;
  lap: number;
  lapTime: number | null;
  /** Metres between samples. */
  step: number;
  /** Seconds since the lap began, at each sample. */
  time: number[];
  channels: Partial<Record<TelemetryChannelKey, number[]>>;
  /** The racing line, in the game's own units; same length as `time`. */
  path: { x: number[]; y: number[] };
  /**
   * The same line in the game's world, in metres, with its height. Present once
   * main has matched the lap to the track's stored geometry; without a stored
   * height the line is flat and `hasElevation` says so.
   */
  world?: TelemetryWorldPath;
}

export interface TelemetryWorldPath {
  /** East, metres. */
  x: number[];
  /** Up, metres above the lowest point of the track. */
  y: number[];
  /** North, metres. */
  z: number[];
  hasElevation: boolean;
}

/** One point of a track's racing line, as the game's track map gives it. */
export interface TrackHeightPoint {
  x: number;
  y: number;
  z: number;
}
