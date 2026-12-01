import {
  TRAIL_LENGTH,
  TrailPoint,
  extendTrail,
  groundedTrack,
  lineHeading,
  nearestTrackPoint,
  placeField,
  trackFloor,
} from './liveScene';

/** A line running north, climbing one metre every ten, from z = 0. */
const climb = Array.from({ length: 40 }, (_, i) => ({
  x: 0,
  y: 20 + i,
  z: i * 10,
}));

const standing = (
  slotId: number | undefined,
  posX: number | undefined,
  posZ: number | undefined,
) => ({
  slotId,
  carNumber: String(slotId ?? '?'),
  carClass: 'HY',
  position: 1,
  posX,
  posZ,
});

describe('trackFloor and groundedTrack', () => {
  it('should take the lowest point as the ground', () => {
    expect(trackFloor(climb)).toBe(20);
  });

  it('should be zero for no line', () => {
    expect(trackFloor([])).toBe(0);
  });

  it('should lower the line onto the ground', () => {
    const grounded = groundedTrack(climb);

    expect(grounded[0].y).toBe(0);
    expect(grounded[39].y).toBe(39);
  });
});

describe('nearestTrackPoint', () => {
  it('should find the point nearest a position, and how far it is', () => {
    expect(nearestTrackPoint(climb, 3, 101)).toEqual({
      index: 10,
      distance: Math.hypot(3, 1),
    });
  });

  it('should find nothing on an empty line', () => {
    expect(nearestTrackPoint([], 0, 0)).toBeNull();
  });
});

describe('lineHeading', () => {
  it('should face the way the line runs', () => {
    expect(lineHeading(climb, 10)).toBeCloseTo(0, 5);
  });

  it('should turn with the line', () => {
    const east = Array.from({ length: 20 }, (_, i) => ({
      x: i * 10,
      y: 0,
      z: 0,
    }));

    expect(lineHeading(east, 5)).toBeCloseTo(Math.PI / 2, 5);
  });

  it('should wrap round the ends of a loop', () => {
    const loop = Array.from({ length: 36 }, (_, i) => ({
      x: Math.sin((i / 36) * 2 * Math.PI) * 100,
      y: 0,
      z: Math.cos((i / 36) * 2 * Math.PI) * 100,
    }));

    // At the start, running clockwise from north: heading is about east.
    expect(Number.isFinite(lineHeading(loop, 0))).toBe(true);
    expect(Number.isFinite(lineHeading(loop, 35))).toBe(true);
  });

  it('should answer 0 for a line too short to have a direction', () => {
    expect(lineHeading([{ x: 0, y: 0, z: 0 }], 0)).toBe(0);
  });
});

describe('placeField', () => {
  it('should give a car the height of the line beneath it', () => {
    const [car] = placeField([standing(1, 0, 200)], climb);

    // The 21st point is 20 m up from the lowest.
    expect(car.state.y).toBeCloseTo(20, 5);
  });

  it('should keep the car’s own position, not the line’s', () => {
    const [car] = placeField([standing(1, 4, 203)], climb);

    expect(car.state.x).toBe(4);
    expect(car.state.z).toBe(203);
  });

  it('should face the car along the line', () => {
    const [car] = placeField([standing(1, 0, 200)], climb);

    expect(car.state.heading).toBeCloseTo(0, 5);
  });

  it('should call a car on the line on track, and one far from it not', () => {
    const [near, far] = placeField(
      [standing(1, 2, 100), standing(2, 400, 100)],
      climb,
    );

    expect(near.onTrack).toBe(true);
    expect(far.onTrack).toBe(false);
  });

  it('should leave out a car with no position rather than put it at the origin', () => {
    const field = placeField(
      [
        standing(1, undefined, undefined),
        standing(2, 0, 10),
        standing(undefined, 0, 10),
      ],
      climb,
    );

    expect(field.map((car) => car.slotId)).toEqual([2]);
  });

  it('should place nobody when there is no line to put them on', () => {
    expect(placeField([standing(1, 0, 10)], [])).toEqual([]);
  });

  it('should carry the number and class for labelling', () => {
    const [car] = placeField([standing(7, 0, 10)], climb);

    expect(car).toMatchObject({ label: '7', carClass: 'HY', slotId: 7 });
  });
});

describe('extendTrail', () => {
  const at = (z: number): TrailPoint => ({
    x: 0,
    y: 0,
    z,
    throttle: 1,
    brake: 0,
  });

  it('should add a point as the car moves', () => {
    expect(extendTrail([at(0)], at(5))).toHaveLength(2);
  });

  it('should add nothing for a car that has not moved', () => {
    const trail = [at(0)];

    expect(extendTrail(trail, at(0.1))).toBe(trail);
  });

  it('should keep only the most recent stretch', () => {
    let trail: TrailPoint[] = [];
    for (let i = 0; i < TRAIL_LENGTH + 50; i += 1) {
      trail = extendTrail(trail, at(i * 2));
    }

    expect(trail).toHaveLength(TRAIL_LENGTH);
    expect(trail[trail.length - 1].z).toBe((TRAIL_LENGTH + 49) * 2);
  });
});
