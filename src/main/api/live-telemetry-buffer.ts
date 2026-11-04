import { LiveTelemetrySample } from '@types';

/**
 * The watched car's recent telemetry, held in main for the renderer to collect.
 *
 * Pull-driven like every other live channel: the renderer asks for anything
 * newer than the last sample it has, and a pop-out polling beside the main
 * window gets its own answer from the same buffer without either knowing about
 * the other.
 */

/** About a minute at ten samples a second. */
export const TELEMETRY_BUFFER_SIZE = 600;

const finite = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const bool = (value: unknown): boolean => value === true;

const numbers = (value: unknown, length: number): number[] | undefined =>
  Array.isArray(value) && value.length === length
    ? value.map((entry) => finite(entry))
    : undefined;

const booleans = (value: unknown, length: number): boolean[] | undefined =>
  Array.isArray(value) && value.length === length ? value.map(bool) : undefined;

/**
 * One sidecar line into a sample, or `undefined` if it is not one.
 *
 * Strict about the shape — four wheels, three temperatures across each, eight
 * dent zones — because a chart fed a short array draws a wrong number rather
 * than failing. A line missing any of them is dropped whole: a sample that is
 * partly invented is worse than a gap in the trace.
 */
export const parseTelemetrySample = (
  raw: Record<string, unknown>,
  n: number,
): LiveTelemetrySample | undefined => {
  if (
    typeof raw.slotId !== 'number' ||
    typeof raw.et !== 'number' ||
    !Number.isFinite(raw.et)
  ) {
    return undefined;
  }

  const tyreTemps = Array.isArray(raw.tyreTempsC)
    ? raw.tyreTempsC.map((wheel) => numbers(wheel, 3))
    : [];
  const pressure = numbers(raw.tyrePressureKpa, 4);
  const wear = numbers(raw.tyreWear, 4);
  const brakes = numbers(raw.brakeTempC, 4);
  const detached = booleans(raw.wheelDetached, 4);
  const flat = booleans(raw.wheelFlat, 4);
  const dents = numbers(raw.dents, 8);

  if (
    tyreTemps.length !== 4 ||
    tyreTemps.some((wheel) => wheel === undefined) ||
    !pressure ||
    !wear ||
    !brakes ||
    !detached ||
    !flat ||
    !dents
  ) {
    return undefined;
  }

  return {
    n,
    slotId: raw.slotId,
    et: raw.et,
    lap: finite(raw.lap),
    speedKph: finite(raw.speedKph),
    gear: finite(raw.gear),
    rpm: finite(raw.rpm),
    maxRpm: finite(raw.maxRpm),
    throttle: finite(raw.throttle),
    brake: finite(raw.brake),
    steering: finite(raw.steering),
    clutch: finite(raw.clutch),
    filteredThrottle: finite(raw.filteredThrottle),
    filteredBrake: finite(raw.filteredBrake),
    waterTemp: finite(raw.waterTemp),
    oilTemp: finite(raw.oilTemp),
    fuel: finite(raw.fuel),
    fuelCapacity: finite(raw.fuelCapacity),
    absActive: bool(raw.absActive),
    tcActive: bool(raw.tcActive),
    speedLimiter: bool(raw.speedLimiter),
    abs: finite(raw.abs),
    absMax: finite(raw.absMax),
    tc: finite(raw.tc),
    tcMax: finite(raw.tcMax),
    tcSlip: finite(raw.tcSlip),
    tcCut: finite(raw.tcCut),
    brakeBias: finite(raw.brakeBias),
    lapInvalidated: bool(raw.lapInvalidated),
    deltaBest: finite(raw.deltaBest),
    soc: finite(raw.soc),
    virtualEnergy: finite(raw.virtualEnergy),
    gLat: finite(raw.gLat),
    gLong: finite(raw.gLong),
    gapAhead: finite(raw.gapAhead),
    gapBehind: finite(raw.gapBehind),
    compoundFront:
      typeof raw.compoundFront === 'string' ? raw.compoundFront : '',
    compoundRear: typeof raw.compoundRear === 'string' ? raw.compoundRear : '',
    tyreTempsC: tyreTemps as number[][],
    tyrePressureKpa: pressure,
    tyreWear: wear,
    brakeTempC: brakes,
    wheelDetached: detached,
    wheelFlat: flat,
    dents,
    lastImpactEt: finite(raw.lastImpactEt),
    lastImpactMagnitude: finite(raw.lastImpactMagnitude),
    detached: bool(raw.detached),
    overheating: bool(raw.overheating),
  };
};

export interface TelemetryBuffer {
  /** Whom the buffer is for. Samples for anyone else are ignored. */
  watch: (slotId: number | undefined) => void;
  watched: () => number | undefined;
  push: (raw: Record<string, unknown>) => void;
  /** Samples newer than `since`, oldest first. */
  since: (since: number) => LiveTelemetrySample[];
}

export const createTelemetryBuffer = (
  capacity = TELEMETRY_BUFFER_SIZE,
): TelemetryBuffer => {
  let slot: number | undefined;
  let samples: LiveTelemetrySample[] = [];
  let sequence = 0;

  return {
    watch: (next) => {
      if (next === slot) {
        return;
      }
      // A different car is a different trace; none of the old one belongs to it.
      slot = next;
      samples = [];
    },
    watched: () => slot,
    push: (raw) => {
      if (slot === undefined || raw.slotId !== slot) {
        return;
      }
      const sample = parseTelemetrySample(raw, sequence + 1);
      if (!sample) {
        return;
      }
      sequence += 1;
      samples.push(sample);
      if (samples.length > capacity) {
        samples = samples.slice(samples.length - capacity);
      }
    },
    since: (since) => samples.filter((sample) => sample.n > since),
  };
};

/** The one buffer the app uses. */
export const telemetryBuffer = createTelemetryBuffer();
