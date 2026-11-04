import { CONSTANTS } from '@constants';

/**
 * Which make each car is, from the game's own vehicle list.
 *
 * The standings name a car by its vehicle file (`007_26_THO73564855`) and say
 * nothing of the make; the game's list of vehicles carries the same id and a
 * `manufacturer` ("Corvette", "Aston Martin") spelled the way its own badge files
 * are. Using that beats guessing a make from a team name, which says nothing for
 * "Garage 59" or "TF Sport".
 *
 * The list is large — several hundred entries, drivers and all — and does not
 * change under a running session. It is fetched once, kept, and only asked for
 * again when a car turns up that is not in it.
 */

/** Generous: this is one large answer, off the live poll's path. */
const CATALOGUE_TIMEOUT_MS = 10_000;
/** After a failure, soon: the game may simply not have been ready. */
const RETRY_AFTER_FAILURE_MS = 30_000;
/**
 * After a success, rarely. A car still missing then is a custom livery the list
 * does not know, and asking again every few seconds would fetch the whole list
 * for nothing. A new entrant in a multiplayer session is still picked up.
 */
const RETRY_AFTER_SUCCESS_MS = 5 * 60_000;

const manufacturers = new Map<string, string>();
let inFlight = false;
let lastAttemptAt = 0;
let lastAttemptSucceeded = false;

/** Vehicle id to manufacturer, for every entry that has both. */
export const extractVehicleManufacturers = (
  data: unknown,
): Map<string, string> => {
  const found = new Map<string, string>();
  if (!Array.isArray(data)) {
    return found;
  }

  data.forEach((entry) => {
    const { id, manufacturer } = (entry ?? {}) as {
      id?: unknown;
      manufacturer?: unknown;
    };
    if (
      typeof id === 'string' &&
      id !== '' &&
      typeof manufacturer === 'string' &&
      manufacturer.trim() !== ''
    ) {
      found.set(id, manufacturer.trim());
    }
  });

  return found;
};

const fetchCatalogue = async (): Promise<unknown> => {
  const response = await fetch(
    `${CONSTANTS.LMU_API_BASE_URL}/rest/sessions/getAllVehicles`,
    { signal: AbortSignal.timeout(CATALOGUE_TIMEOUT_MS) },
  );
  if (!response.ok) {
    throw new Error(`API responded with status ${response.status}`);
  }
  return response.json();
};

/** What is known so far. Empty until the first answer arrives. */
export const getVehicleManufacturers = (): ReadonlyMap<string, string> =>
  manufacturers;

/**
 * Starts a fetch of the vehicle list if a car on the grid is not in it.
 *
 * Fire and forget: the live poll must not wait on a list this size, so the cars
 * simply have no make until the answer lands, and the next poll has it.
 */
export const refreshVehicleCatalogueIfNeeded = (
  vehicleIds: Array<string | undefined>,
  now: number = Date.now(),
  fetcher: () => Promise<unknown> = fetchCatalogue,
): void => {
  const missing = vehicleIds.some((id) => id && !manufacturers.has(id));
  if (!missing || inFlight) {
    return;
  }

  const wait = lastAttemptSucceeded
    ? RETRY_AFTER_SUCCESS_MS
    : RETRY_AFTER_FAILURE_MS;
  if (lastAttemptAt !== 0 && now - lastAttemptAt < wait) {
    return;
  }

  inFlight = true;
  lastAttemptAt = now;

  const run = async () => {
    try {
      const data = await fetcher();
      extractVehicleManufacturers(data).forEach((make, id) =>
        manufacturers.set(id, make),
      );
      lastAttemptSucceeded = true;
    } catch {
      // Keeps whatever was known; the next attempt is scheduled by the clock.
      lastAttemptSucceeded = false;
    } finally {
      inFlight = false;
    }
  };

  void run();
};

/** For tests: forget everything, as a fresh process would. */
export const resetVehicleCatalogue = (): void => {
  manufacturers.clear();
  inFlight = false;
  lastAttemptAt = 0;
  lastAttemptSucceeded = false;
};
