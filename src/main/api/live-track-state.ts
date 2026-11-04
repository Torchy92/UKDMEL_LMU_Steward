import {
  LiveCaptureDriver,
  LiveHazard,
  LiveHazardKind,
  LiveSessionData,
} from '@types';

/**
 * State that only exists across polls: where the sectors end, and which cars
 * are in trouble.
 *
 * Neither is something the game states. LMU publishes no sector boundaries, and
 * its per-sector flags have only ever been seen at rest, so both are derived
 * here from what every car reports about itself — and both say so on screen.
 */

/** Above this a car beyond the track edge is driving, not stranded. */
export const OFF_TRACK_MAX_KPH = 60;
/** Below this a car on the surface is stationary. */
export const STOPPED_MAX_KPH = 10;

/*
  How long a condition must hold before it is called, in session seconds. A
  kerb dropped two wheels over for a heartbeat is not a hazard, and a standing
  start leaves every car "stopped" for a moment. Stopped is held longer than
  off-track for the second reason.
*/
const OFF_TRACK_HOLD_SECONDS = 2;
const STOPPED_HOLD_SECONDS = 4;
/** How long it must be gone before the hazard is closed, so a wobble does not split one into two. */
const CLEAR_HOLD_SECONDS = 3;

const LOG_LIMIT = 100;

const GAME_PHASE_GREEN = 5;
const REPLAY_CONTROL = 3;

/** Cars needed in each sector before a boundary is trusted at all. */
const MIN_SECTOR_SAMPLES = 5;
/**
 * The widest gap, in metres, between the furthest a car has been seen in one
 * sector and the nearest in the next before the boundary is called settled.
 * Cars are sampled about once a second, so a gap is roughly one sample's travel
 * at speed; a wider one means the lap has not been covered yet.
 */
const MAX_BOUNDARY_GAP_METRES = 200;

interface SectorExtent {
  min: number;
  max: number;
  samples: number;
}

interface SlotState {
  driverName: string;
  /** What the car is doing now, and the session time that first held. */
  kind?: LiveHazardKind;
  since: number;
  lapDistSince: number;
  /** Set while a hazard is open on this slot. */
  hazardId?: string;
  /** The time the condition went away, while a hazard is waiting to close. */
  clearSince?: number;
}

const classify = (driver: LiveCaptureDriver): LiveHazardKind | undefined => {
  if (
    driver.inPits ||
    driver.inGarageStall ||
    driver.lapDist === undefined ||
    driver.speedKph === undefined
  ) {
    return undefined;
  }

  const { pathLateral, trackEdge } = driver;
  const beyondEdge =
    pathLateral !== undefined &&
    trackEdge !== undefined &&
    Math.abs(trackEdge) > 0 &&
    Math.abs(pathLateral) > Math.abs(trackEdge);

  if (beyondEdge && driver.speedKph < OFF_TRACK_MAX_KPH) {
    return 'off-track';
  }
  if (driver.speedKph < STOPPED_MAX_KPH) {
    return 'stopped';
  }
  return undefined;
};

export interface LiveTrackTracker {
  /** Folds one snapshot in and returns it with hazards and boundaries added. */
  update: (data: LiveSessionData) => LiveSessionData;
  reset: () => void;
}

export const createLiveTrackTracker = (): LiveTrackTracker => {
  let sessionKey: string | undefined;
  let extents: Record<1 | 2 | 3, SectorExtent | undefined> = {
    1: undefined,
    2: undefined,
    3: undefined,
  };
  let slots = new Map<number, SlotState>();
  let log: LiveHazard[] = [];

  const reset = () => {
    sessionKey = undefined;
    extents = { 1: undefined, 2: undefined, 3: undefined };
    slots = new Map();
    log = [];
  };

  const learnSectors = (
    drivers: LiveCaptureDriver[],
    trackLength: number | undefined,
  ) => {
    if (!trackLength) {
      return;
    }
    drivers.forEach((driver) => {
      const { restSector, lapDist } = driver;
      if (
        restSector === undefined ||
        lapDist === undefined ||
        driver.inPits ||
        driver.inGarageStall ||
        lapDist < 0 ||
        lapDist > trackLength
      ) {
        return;
      }
      /*
        Sector 1 starts at the line and sector 3 ends on it, so a sample that
        contradicts that — a car reporting sector 1 near the end of the lap —
        is the wrap in flight, not evidence about a boundary.
      */
      if (restSector === 1 && lapDist > trackLength * 0.6) {
        return;
      }
      if (restSector === 3 && lapDist < trackLength * 0.4) {
        return;
      }
      const held = extents[restSector];
      extents[restSector] = held
        ? {
            min: Math.min(held.min, lapDist),
            max: Math.max(held.max, lapDist),
            samples: held.samples + 1,
          }
        : { min: lapDist, max: lapDist, samples: 1 };
    });
  };

  const boundaries = (): [number, number] | undefined => {
    const [one, two, three] = [extents[1], extents[2], extents[3]];
    if (
      !one ||
      !two ||
      !three ||
      one.samples < MIN_SECTOR_SAMPLES ||
      two.samples < MIN_SECTOR_SAMPLES ||
      three.samples < MIN_SECTOR_SAMPLES
    ) {
      return undefined;
    }
    const firstGap = two.min - one.max;
    const secondGap = three.min - two.max;
    if (
      firstGap > MAX_BOUNDARY_GAP_METRES ||
      secondGap > MAX_BOUNDARY_GAP_METRES
    ) {
      return undefined;
    }
    const first = (one.max + two.min) / 2;
    const second = (two.max + three.min) / 2;
    return first > 0 && second > first ? [first, second] : undefined;
  };

  const sectorOf = (
    lapDist: number,
    bounds: [number, number] | undefined,
    fallback: 1 | 2 | 3 | undefined,
  ): 1 | 2 | 3 | undefined => {
    if (!bounds) {
      return fallback;
    }
    if (lapDist < bounds[0]) {
      return 1;
    }
    return lapDist < bounds[1] ? 2 : 3;
  };

  const update = (data: LiveSessionData): LiveSessionData => {
    if (data.status.state !== 'live') {
      if (sessionKey !== undefined) {
        reset();
      }
      return data;
    }

    if (data.sessionKey !== sessionKey) {
      reset();
      sessionKey = data.sessionKey;
    }

    const trackLength = data.status.trackLengthMetres;
    learnSectors(data.drivers, trackLength);
    const bounds = boundaries();

    const now = data.status.currentEt;
    const watching =
      now !== undefined &&
      data.status.gamePhase === GAME_PHASE_GREEN &&
      data.drivers.length > 0 &&
      !data.drivers.every((driver) => driver.control === REPLAY_CONTROL);

    const seen = new Set<number>();

    data.drivers.forEach((driver) => {
      seen.add(driver.slotId);
      let slot = slots.get(driver.slotId);
      // A slot is reused when someone leaves; their history is not the next
      // driver's.
      if (!slot || slot.driverName !== driver.driverName) {
        // Whatever the previous holder had open ends here.
        const abandoned = log.find((entry) => entry.id === slot?.hazardId);
        if (abandoned && now !== undefined) {
          abandoned.active = false;
          abandoned.etEnd = now;
        }
        slot = {
          driverName: driver.driverName,
          since: now ?? 0,
          lapDistSince: driver.lapDist ?? 0,
        };
        slots.set(driver.slotId, slot);
      }
      if (now === undefined) {
        return;
      }

      const kind = watching ? classify(driver) : undefined;

      if (kind) {
        slot.clearSince = undefined;
        if (slot.kind === undefined) {
          slot.kind = kind;
          slot.since = now;
          slot.lapDistSince = driver.lapDist ?? 0;
        } else if (slot.kind === 'stopped' && kind === 'off-track') {
          slot.kind = 'off-track';
        }

        const hold =
          slot.kind === 'off-track'
            ? OFF_TRACK_HOLD_SECONDS
            : STOPPED_HOLD_SECONDS;

        if (slot.hazardId === undefined && now - slot.since >= hold) {
          const id = `${sessionKey ?? ''}|${driver.slotId}|${slot.since.toFixed(1)}`;
          slot.hazardId = id;
          log.unshift({
            id,
            slotId: driver.slotId,
            driverName: driver.driverName,
            carNumber: driver.carNumber ?? String(driver.slotId),
            kind: slot.kind,
            lapDist: slot.lapDistSince,
            sector: sectorOf(slot.lapDistSince, bounds, driver.restSector),
            etStart: slot.since,
            active: true,
          });
          if (log.length > LOG_LIMIT) {
            log.length = LOG_LIMIT;
          }
        } else if (slot.hazardId !== undefined) {
          const open = log.find((entry) => entry.id === slot?.hazardId);
          if (open && slot.kind === 'off-track') {
            open.kind = 'off-track';
          }
        }
        return;
      }

      // Nothing wrong with this car now.
      if (slot.kind === undefined) {
        return;
      }
      if (slot.hazardId === undefined) {
        // Never lasted long enough to count.
        slot.kind = undefined;
        return;
      }
      slot.clearSince ??= now;
      if (now - slot.clearSince >= CLEAR_HOLD_SECONDS) {
        const open = log.find((entry) => entry.id === slot?.hazardId);
        if (open) {
          open.active = false;
          open.etEnd = slot.clearSince;
        }
        slot.kind = undefined;
        slot.hazardId = undefined;
        slot.clearSince = undefined;
      }
    });

    // A car that has left the session closes whatever it had open.
    slots.forEach((slot, slotId) => {
      if (seen.has(slotId)) {
        return;
      }
      const open = log.find((entry) => entry.id === slot.hazardId);
      if (open && now !== undefined) {
        open.active = false;
        open.etEnd = now;
      }
      slots.delete(slotId);
    });

    return {
      ...data,
      // Copies, so a later poll mutating an entry cannot change what a caller
      // is already holding.
      hazards: log
        .filter((entry) => entry.active)
        .map((entry) => ({ ...entry })),
      hazardLog: log.map((entry) => ({ ...entry })),
      sectorBoundaries: bounds,
    };
  };

  return { update, reset };
};

/** The one tracker the app uses; state lives for the life of the process. */
export const liveTrackTracker = createLiveTrackTracker();
