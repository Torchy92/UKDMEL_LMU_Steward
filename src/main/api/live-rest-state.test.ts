import { LiveCaptureDriver, LiveSessionData } from '@types';
import {
  extractLiveRestCars,
  extractLiveRestSession,
  mergeLiveRestState,
} from './live-rest-state';

/**
 * Rows trimmed from a live Monza practice, 2026-10-16. The last one is the
 * player's own custom-team car: its vehicle name reads "#397" and its scoring
 * `carNumber` is "016".
 */
const standings = [
  {
    slotID: 3,
    driverName: 'Mike Conway',
    carNumber: '7',
    flag: 'GREEN',
    underYellow: false,
    countLapFlag: 'COUNT_LAP_ONLY',
    serverScored: true,
    headlights: false,
    pitGroup: 'Group3',
    drsActive: false,
    fuelFraction: 0.94,
  },
  {
    slotID: 0,
    driverName: 'Test Driver',
    carNumber: '016',
    flag: 'BLUE',
    underYellow: true,
    serverScored: false,
  },
];

const driver = (overrides: Partial<LiveCaptureDriver>): LiveCaptureDriver =>
  ({
    slotId: 0,
    steamId: '0',
    driverName: 'Test Driver',
    vehicleName: 'Mustang Custom Team 2026 #397',
    vehicleClass: 'GT3',
    place: 1,
    lapsCompleted: 0,
    lastLapTime: 0,
    timeBehindLeader: 0,
    lapsBehindLeader: 0,
    penalties: 0,
    inPits: false,
    control: 0,
    flag: 0,
    pitStops: 0,
    finishStatus: 0,
    ...overrides,
  }) as LiveCaptureDriver;

const live = (drivers: LiveCaptureDriver[]): LiveSessionData => ({
  status: { state: 'live' },
  drivers,
  incidents: [],
  battles: [],
});

describe('extractLiveRestCars', () => {
  it('should key each car by slot and carry its flag and scoring state', () => {
    const cars = extractLiveRestCars(standings);

    expect(cars.get(0)).toMatchObject({
      carNumber: '016',
      flagName: 'BLUE',
      underYellow: true,
      serverScored: false,
    });
    expect(cars.get(3)?.countLapFlag).toBe('COUNT_LAP_ONLY');
  });

  it('should leave a field absent rather than defaulting it', () => {
    // The second row has no headlights, pitGroup or fuel at all.
    const car = extractLiveRestCars(standings).get(0);

    expect(car?.headlights).toBeUndefined();
    expect(car?.pitGroup).toBeUndefined();
    expect(car?.fuelFraction).toBeUndefined();
  });

  it('should drop a row with no numeric slot', () => {
    expect(
      extractLiveRestCars([{ driverName: 'Nobody' }, { slotID: '4' }]).size,
    ).toBe(0);
  });

  it('should return nothing for a payload that is not a list', () => {
    expect(extractLiveRestCars({ error: 'nope' }).size).toBe(0);
  });
});

describe('extractLiveRestSession', () => {
  it('should carry the flag names verbatim', () => {
    expect(
      extractLiveRestSession({
        sectorFlag: ['UNKNOWN', 'UNKNOWN', 'UNKNOWN'],
        yellowFlagState: 'NONE',
        numRedLights: 5,
      }),
    ).toMatchObject({
      sectorFlagNames: ['UNKNOWN', 'UNKNOWN', 'UNKNOWN'],
      yellowFlagName: 'NONE',
      numRedLights: 5,
    });
  });

  it('should treat the 32-bit "no limit" lap count as absent', () => {
    expect(
      extractLiveRestSession({ maximumLaps: 4294967295 }).maxLaps,
    ).toBeUndefined();
    expect(extractLiveRestSession({ maximumLaps: 24 }).maxLaps).toBe(24);
  });
});

describe('mergeLiveRestState', () => {
  const rest = {
    cars: extractLiveRestCars(standings),
    manufacturers: new Map<string, string>(),
    session: extractLiveRestSession({ yellowFlagState: 'NONE' }),
  };

  it('should put the real car number on a custom-team car', () => {
    const merged = mergeLiveRestState(live([driver({})]), rest);

    expect(merged.drivers[0].carNumber).toBe('016');
    expect(merged.status.yellowFlagName).toBe('NONE');
  });

  it('should give a car its make from the game’s vehicle list', () => {
    const withMakes = {
      ...rest,
      cars: extractLiveRestCars([
        {
          slotID: 0,
          driverName: 'Test Driver',
          carNumber: '13',
          vehicleFilename: '13_26_13AU64749108',
        },
      ]),
      manufacturers: new Map([['13_26_13AU64749108', 'Corvette']]),
    };

    const merged = mergeLiveRestState(live([driver({})]), withMakes);

    expect(merged.drivers[0].manufacturer).toBe('Corvette');
  });

  it('should leave the make absent when the vehicle list does not know the car', () => {
    const merged = mergeLiveRestState(live([driver({})]), {
      ...rest,
      cars: extractLiveRestCars([
        {
          slotID: 0,
          driverName: 'Test Driver',
          vehicleFilename: 'custom_livery_file',
        },
      ]),
    });

    expect(merged.drivers[0].manufacturer).toBeUndefined();
  });

  it('should not pass the vehicle file on to the renderer', () => {
    const merged = mergeLiveRestState(live([driver({})]), {
      ...rest,
      cars: extractLiveRestCars([
        { slotID: 0, driverName: 'Test Driver', vehicleFilename: 'x_y' },
      ]),
    });

    expect(merged.drivers[0]).not.toHaveProperty('vehicleFilename');
  });

  it('should refuse a slot whose name disagrees', () => {
    // A vacated and reused slot: the number belongs to someone else.
    const merged = mergeLiveRestState(
      live([driver({ driverName: 'Someone Else' })]),
      rest,
    );

    expect(merged.drivers[0].carNumber).toBeUndefined();
  });

  it('should leave the snapshot untouched when REST did not answer', () => {
    const data = live([driver({})]);

    expect(mergeLiveRestState(data, undefined)).toBe(data);
  });

  it('should add nothing to a detached capture', () => {
    const detached: LiveSessionData = {
      status: { state: 'detached' },
      drivers: [],
      incidents: [],
      battles: [],
    };

    expect(mergeLiveRestState(detached, rest)).toBe(detached);
  });
});
