import { LiveCaptureDriver, LiveSessionData } from '@types';
import { createLiveTrackTracker } from './live-track-state';

const TRACK = 5000;

const car = (overrides: Partial<LiveCaptureDriver>): LiveCaptureDriver =>
  ({
    slotId: 1,
    steamId: '0',
    driverName: 'Driver One',
    vehicleName: '',
    vehicleClass: 'GT3',
    place: 1,
    lapsCompleted: 2,
    lastLapTime: 0,
    timeBehindLeader: 0,
    lapsBehindLeader: 0,
    penalties: 0,
    inPits: false,
    control: 1,
    flag: 0,
    pitStops: 0,
    finishStatus: 0,
    lapDist: 1000,
    speedKph: 200,
    pathLateral: 0,
    trackEdge: 6,
    carNumber: '7',
    inGarageStall: false,
    ...overrides,
  }) as LiveCaptureDriver;

const snapshot = (
  et: number,
  drivers: LiveCaptureDriver[],
  status: Partial<LiveSessionData['status']> = {},
): LiveSessionData => ({
  status: {
    state: 'live',
    gamePhase: 5,
    currentEt: et,
    trackLengthMetres: TRACK,
    ...status,
  },
  drivers,
  incidents: [],
  battles: [],
  sessionKey: 'monza|practice',
});

/** A car that has gone off and stopped on the grass. */
const stranded = (overrides: Partial<LiveCaptureDriver> = {}) =>
  car({
    speedKph: 3,
    pathLateral: 12,
    trackEdge: 6,
    lapDist: 1800,
    ...overrides,
  });

describe('hazard detection', () => {
  it('should not call a hazard until the condition has held', () => {
    const tracker = createLiveTrackTracker();

    expect(tracker.update(snapshot(100, [stranded()])).hazards).toEqual([]);
    expect(tracker.update(snapshot(101, [stranded()])).hazards).toEqual([]);
  });

  it('should call an off-track car once it has stayed there', () => {
    const tracker = createLiveTrackTracker();
    tracker.update(snapshot(100, [stranded()]));

    const { hazards } = tracker.update(snapshot(102.5, [stranded()]));

    expect(hazards).toHaveLength(1);
    expect(hazards?.[0]).toMatchObject({
      slotId: 1,
      driverName: 'Driver One',
      carNumber: '7',
      kind: 'off-track',
      lapDist: 1800,
      active: true,
    });
  });

  it('should date the hazard from when the car went off, not when it was confirmed', () => {
    const tracker = createLiveTrackTracker();
    tracker.update(snapshot(100, [stranded()]));

    const { hazards } = tracker.update(snapshot(103, [stranded()]));

    // A rewatch has to land before the moment, not after the app was sure.
    expect(hazards?.[0].etStart).toBe(100);
  });

  it('should ignore a car that is off the edge but still racing', () => {
    const tracker = createLiveTrackTracker();
    const cutting = car({ speedKph: 180, pathLateral: 8, trackEdge: 6 });

    tracker.update(snapshot(100, [cutting]));

    expect(tracker.update(snapshot(105, [cutting])).hazards).toEqual([]);
  });

  it('should call a car stopped on the surface only after the longer hold', () => {
    const tracker = createLiveTrackTracker();
    const stopped = car({ speedKph: 0, pathLateral: 0 });
    tracker.update(snapshot(100, [stopped]));

    expect(tracker.update(snapshot(102.5, [stopped])).hazards).toEqual([]);
    expect(tracker.update(snapshot(104.5, [stopped])).hazards?.[0].kind).toBe(
      'stopped',
    );
  });

  it('should not flag a car in the pits or its garage stall', () => {
    const tracker = createLiveTrackTracker();
    const parked = car({ speedKph: 0, inPits: true });
    const garage = car({ slotId: 2, speedKph: 0, inGarageStall: true });

    tracker.update(snapshot(100, [parked, garage]));

    expect(tracker.update(snapshot(120, [parked, garage])).hazards).toEqual([]);
  });

  it('should say nothing outside a green session', () => {
    const tracker = createLiveTrackTracker();
    tracker.update(snapshot(100, [stranded()], { gamePhase: 3 }));

    expect(
      tracker.update(snapshot(120, [stranded()], { gamePhase: 3 })).hazards,
    ).toEqual([]);
  });

  it('should say nothing while a replay is being watched', () => {
    const tracker = createLiveTrackTracker();
    const replaying = stranded({ control: 3 });
    tracker.update(snapshot(100, [replaying]));

    expect(tracker.update(snapshot(120, [replaying])).hazards).toEqual([]);
  });

  it('should close the hazard once the car has been moving again for a while', () => {
    const tracker = createLiveTrackTracker();
    tracker.update(snapshot(100, [stranded()]));
    tracker.update(snapshot(103, [stranded()]));

    const moving = car({ speedKph: 120 });
    tracker.update(snapshot(104, [moving]));
    const after = tracker.update(snapshot(108, [moving]));

    expect(after.hazards).toEqual([]);
    expect(after.hazardLog?.[0]).toMatchObject({ active: false, etEnd: 104 });
  });

  it('should not split one hazard in two across a brief wobble', () => {
    const tracker = createLiveTrackTracker();
    tracker.update(snapshot(100, [stranded()]));
    tracker.update(snapshot(103, [stranded()]));
    // One tick of movement, then stranded again within the clear hold.
    tracker.update(snapshot(104, [car({ speedKph: 40, pathLateral: 12 })]));
    tracker.update(snapshot(105, [stranded()]));

    expect(tracker.update(snapshot(106, [stranded()])).hazardLog).toHaveLength(
      1,
    );
  });

  it('should keep a resolved hazard in the log, newest first', () => {
    const tracker = createLiveTrackTracker();
    const first = stranded({ slotId: 1 });
    tracker.update(snapshot(100, [first]));
    tracker.update(snapshot(103, [first]));
    tracker.update(snapshot(104, [car({ speedKph: 120 })]));
    tracker.update(snapshot(108, [car({ speedKph: 120 })]));

    const second = stranded({ slotId: 2, driverName: 'Driver Two' });
    tracker.update(snapshot(200, [car({ speedKph: 120 }), second]));
    const { hazardLog } = tracker.update(
      snapshot(203, [car({ speedKph: 120 }), second]),
    );

    expect(hazardLog?.map((entry) => entry.slotId)).toEqual([2, 1]);
  });

  it('should not carry a hazard over to whoever takes the slot next', () => {
    const tracker = createLiveTrackTracker();
    tracker.update(snapshot(100, [stranded()]));
    tracker.update(snapshot(103, [stranded()]));

    const newcomer = car({ driverName: 'Someone New', speedKph: 150 });
    const after = tracker.update(snapshot(104, [newcomer]));

    expect(after.hazards).toEqual([]);
  });

  it('should start again for a new session', () => {
    const tracker = createLiveTrackTracker();
    tracker.update(snapshot(100, [stranded()]));
    tracker.update(snapshot(103, [stranded()]));

    const next = { ...snapshot(10, [car({})]), sessionKey: 'monza|race' };

    expect(tracker.update(next).hazardLog).toEqual([]);
  });

  it('should add nothing to a detached capture', () => {
    const tracker = createLiveTrackTracker();
    const detached: LiveSessionData = {
      status: { state: 'detached' },
      drivers: [],
      incidents: [],
      battles: [],
    };

    expect(tracker.update(detached)).toBe(detached);
  });
});

describe('sector boundaries', () => {
  /** A spread of cars through the lap, each in the sector the line says. */
  const spread = (step: number): LiveCaptureDriver[] => {
    const cars: LiveCaptureDriver[] = [];
    for (let d = step; d < TRACK; d += step) {
      const sector = d < 1500 ? 1 : d < 3200 ? 2 : 3;
      cars.push(car({ slotId: cars.length, lapDist: d, restSector: sector }));
    }
    return cars;
  };

  it('should sit between the furthest car seen in one sector and the nearest in the next', () => {
    const tracker = createLiveTrackTracker();

    const { sectorBoundaries } = tracker.update(snapshot(100, spread(100)));

    // True boundaries are 1500 and 3200. Samples every 100 m leave the last
    // sector-1 car at 1400 and the first sector-2 car at 1500, so the estimate is
    // the midpoint of that gap and can be no further than half a step away.
    expect(sectorBoundaries?.[0]).toBeGreaterThanOrEqual(1400);
    expect(sectorBoundaries?.[0]).toBeLessThanOrEqual(1500);
    expect(sectorBoundaries?.[1]).toBeGreaterThanOrEqual(3100);
    expect(sectorBoundaries?.[1]).toBeLessThanOrEqual(3200);
  });

  it('should not claim a boundary until the lap has been covered', () => {
    const tracker = createLiveTrackTracker();
    // Cars only in the first third: nothing to say where sector 2 ends.
    const early = spread(100).filter((entry) => (entry.lapDist ?? 0) < 1800);

    expect(
      tracker.update(snapshot(100, early)).sectorBoundaries,
    ).toBeUndefined();
  });

  it('should ignore cars in the pits when learning', () => {
    const tracker = createLiveTrackTracker();
    const cars = spread(100);
    // A pit-lane car whose lap distance contradicts the sector it is reported in.
    cars.push(car({ slotId: 99, lapDist: 4000, restSector: 1, inPits: true }));

    const { sectorBoundaries } = tracker.update(snapshot(100, cars));

    expect(sectorBoundaries?.[0]).toBeLessThan(1600);
  });

  it('should label a hazard with its sector once the boundaries are known', () => {
    const tracker = createLiveTrackTracker();
    const field = [...spread(100), stranded({ slotId: 200, lapDist: 2000 })];
    tracker.update(snapshot(100, field));

    const { hazards } = tracker.update(snapshot(103, field));

    expect(hazards?.[0].sector).toBe(2);
  });
});
