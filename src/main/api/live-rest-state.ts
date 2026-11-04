import { CONSTANTS } from '@constants';
import { LiveCaptureDriver, LiveSessionData, LiveSessionStatus } from '@types';
import {
  getVehicleManufacturers,
  refreshVehicleCatalogueIfNeeded,
} from './vehicle-catalogue';

/**
 * Live state that LMU publishes over REST and the shared-memory sidecar does
 * not carry in a usable form: the number on the car, the flag each car is
 * showing, whether it has taken a caution, whether its lap counts.
 *
 * Read from `/rest/watch/standings` and `/rest/watch/sessionInfo` and merged
 * into the sidecar's snapshot on the way out, so every live view gets it without
 * a second feed.
 */

/** The per-car fields, keyed by slot id. */
export type LiveRestCarState = Pick<
  LiveCaptureDriver,
  | 'carNumber'
  | 'flagName'
  | 'underYellow'
  | 'countLapFlag'
  | 'serverScored'
  | 'headlights'
  | 'pitGroup'
  | 'drsActive'
  | 'fuelFraction'
  | 'pathLateral'
  | 'trackEdge'
  | 'restSector'
> & {
  driverName: string;
  /** The car's vehicle file, the key into the game's vehicle list. Not sent on. */
  vehicleFilename?: string;
};

export interface LiveRestState {
  cars: Map<number, LiveRestCarState>;
  /** Vehicle file to make, from the game's own vehicle list. */
  manufacturers: ReadonlyMap<string, string>;
  session: Pick<
    LiveSessionStatus,
    | 'sectorFlagNames'
    | 'yellowFlagName'
    | 'numRedLights'
    | 'maxLaps'
    | 'currentEt'
    | 'trackLengthMetres'
  >;
}

/** LMU's "no lap limit" is the largest unsigned 32-bit integer. */
const NO_LAP_LIMIT = 4294967295;

/** A slow game must not hold up the 1 Hz live poll. */
const REQUEST_TIMEOUT_MS = 1500;

const asString = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

const asBoolean = (value: unknown): boolean | undefined =>
  typeof value === 'boolean' ? value : undefined;

const asFinite = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

/** LMU names the sector "SECTOR1".."SECTOR3". Anything else is not a sector. */
const asSector = (value: unknown): 1 | 2 | 3 | undefined => {
  const match =
    typeof value === 'string' ? value.match(/^SECTOR([123])$/) : null;
  return match ? (Number(match[1]) as 1 | 2 | 3) : undefined;
};

const asFraction = (value: unknown): number | undefined =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= 0 &&
  value <= 1
    ? value
    : undefined;

interface StandingsRow {
  slotID?: unknown;
  driverName?: unknown;
  carNumber?: unknown;
  flag?: unknown;
  underYellow?: unknown;
  countLapFlag?: unknown;
  serverScored?: unknown;
  headlights?: unknown;
  pitGroup?: unknown;
  drsActive?: unknown;
  fuelFraction?: unknown;
  pathLateral?: unknown;
  trackEdge?: unknown;
  sector?: unknown;
  vehicleFilename?: unknown;
}

/**
 * One entry per car the response names, keyed by `slotID`.
 *
 * A row with no numeric slot is dropped: the slot is the join key, and the
 * sidecar's `mID` is the same quantity (see `live-positions.ts`).
 */
export const extractLiveRestCars = (
  data: unknown,
): Map<number, LiveRestCarState> => {
  const cars = new Map<number, LiveRestCarState>();
  if (!Array.isArray(data)) {
    return cars;
  }

  data.forEach((entry) => {
    const row = entry as StandingsRow | null;
    const slotId = row?.slotID;
    if (typeof slotId !== 'number' || !Number.isFinite(slotId)) {
      return;
    }
    cars.set(slotId, {
      driverName: typeof row?.driverName === 'string' ? row.driverName : '',
      carNumber: asString(row?.carNumber),
      flagName: asString(row?.flag),
      underYellow: asBoolean(row?.underYellow),
      countLapFlag: asString(row?.countLapFlag),
      serverScored: asBoolean(row?.serverScored),
      headlights: asBoolean(row?.headlights),
      pitGroup: asString(row?.pitGroup),
      drsActive: asBoolean(row?.drsActive),
      fuelFraction: asFraction(row?.fuelFraction),
      vehicleFilename: asString(row?.vehicleFilename),
      pathLateral: asFinite(row?.pathLateral),
      trackEdge: asFinite(row?.trackEdge),
      restSector: asSector(row?.sector),
    });
  });

  return cars;
};

interface SessionInfoPayload {
  sectorFlag?: unknown;
  yellowFlagState?: unknown;
  numRedLights?: unknown;
  maximumLaps?: unknown;
  currentEventTime?: unknown;
  lapDistance?: unknown;
}

export const extractLiveRestSession = (
  data: unknown,
): LiveRestState['session'] => {
  const info = (data ?? {}) as SessionInfoPayload;
  const sectorFlags = Array.isArray(info.sectorFlag)
    ? info.sectorFlag.filter((flag): flag is string => typeof flag === 'string')
    : [];
  const { numRedLights, maximumLaps } = info;

  return {
    sectorFlagNames: sectorFlags.length ? sectorFlags : undefined,
    yellowFlagName: asString(info.yellowFlagState),
    numRedLights:
      typeof numRedLights === 'number' && numRedLights > 0
        ? numRedLights
        : undefined,
    maxLaps:
      typeof maximumLaps === 'number' &&
      maximumLaps > 0 &&
      maximumLaps < NO_LAP_LIMIT
        ? maximumLaps
        : undefined,
    currentEt: asFinite(info.currentEventTime),
    trackLengthMetres:
      typeof info.lapDistance === 'number' && info.lapDistance > 0
        ? info.lapDistance
        : undefined,
  };
};

const fetchJson = async (path: string): Promise<unknown> => {
  const response = await fetch(`${CONSTANTS.LMU_API_BASE_URL}${path}`, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`API responded with status ${response.status}`);
  }
  return response.json();
};

let inFlight: Promise<LiveRestState | undefined> | undefined;

/**
 * The current REST state, or `undefined` when the game does not answer.
 *
 * Concurrent callers share one request. An error is swallowed into `undefined`
 * because this is enrichment: a live view with no REST answer must still render
 * the sidecar's data, just without these fields.
 */
export const fetchLiveRestState = (): Promise<LiveRestState | undefined> => {
  if (!inFlight) {
    inFlight = Promise.all([
      fetchJson('/rest/watch/standings'),
      fetchJson('/rest/watch/sessionInfo'),
    ])
      .then(([standings, sessionInfo]): LiveRestState => {
        const cars = extractLiveRestCars(standings);
        // Asked for in the background; whatever is known by now is used.
        refreshVehicleCatalogueIfNeeded(
          [...cars.values()].map((car) => car.vehicleFilename),
        );
        return {
          cars,
          manufacturers: getVehicleManufacturers(),
          session: extractLiveRestSession(sessionInfo),
        };
      })
      .catch(() => undefined)
      .finally(() => {
        inFlight = undefined;
      });
  }
  return inFlight;
};

const sameName = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Lays the REST fields over the sidecar's snapshot.
 *
 * **A row is only applied when the names agree.** The sidecar and REST are two
 * independent readers of the same scoring data, joined on slot id; a slot that
 * has been vacated and reused can briefly disagree, and attaching one driver's
 * car number to another is worse than showing none. A blank name on either side
 * cannot be checked and is let through.
 *
 * Nothing is added when the session is not live, so a detached capture never
 * grows fields.
 */
export const mergeLiveRestState = (
  data: LiveSessionData,
  rest: LiveRestState | undefined,
): LiveSessionData => {
  if (!rest || data.status.state !== 'live') {
    return data;
  }

  return {
    ...data,
    status: { ...data.status, ...rest.session },
    drivers: data.drivers.map((driver) => {
      const match = rest.cars.get(driver.slotId);
      if (
        !match ||
        (match.driverName &&
          driver.driverName &&
          !sameName(match.driverName, driver.driverName))
      ) {
        return driver;
      }
      const { driverName: _name, vehicleFilename, ...fields } = match;
      const manufacturer = vehicleFilename
        ? rest.manufacturers.get(vehicleFilename)
        : undefined;
      return { ...driver, ...fields, manufacturer };
    }),
  };
};
