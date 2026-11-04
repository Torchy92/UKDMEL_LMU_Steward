import {
  alignLapDistance,
  detectCorners,
  ringDistances,
  sectorRuns,
  turnLabel,
  WorldPoint,
} from './liveTrackGeometry';

/**
 * A stadium: two 400 m straights joined by two 100 m-radius half circles. Two
 * corners and a known length, so every answer here can be worked out by hand.
 * Driven anticlockwise from the start of the first straight.
 */
const STRAIGHT = 400;
const RADIUS = 100;
const STEP = 5;

const stadium = (): WorldPoint[] => {
  const points: WorldPoint[] = [];
  for (let x = 0; x < STRAIGHT; x += STEP) {
    points.push({ x, z: 0 });
  }
  const arcSteps = Math.round((Math.PI * RADIUS) / STEP);
  for (let i = 0; i < arcSteps; i += 1) {
    const a = -Math.PI / 2 + (i / arcSteps) * Math.PI;
    points.push({
      x: STRAIGHT + RADIUS * Math.cos(a),
      z: RADIUS + RADIUS * Math.sin(a),
    });
  }
  for (let x = STRAIGHT; x > 0; x -= STEP) {
    points.push({ x, z: 2 * RADIUS });
  }
  for (let i = 0; i < arcSteps; i += 1) {
    const a = Math.PI / 2 + (i / arcSteps) * Math.PI;
    points.push({
      x: RADIUS * Math.cos(a),
      z: RADIUS + RADIUS * Math.sin(a),
    });
  }
  return points;
};

const LAP = 2 * STRAIGHT + 2 * Math.PI * RADIUS;

/** Cars spread round the lap, each reporting where the line truly puts it. */
const carsAround = (points: WorldPoint[], distances: number[], every: number) =>
  points
    .map((point, index) => ({ ...point, lapDist: distances[index] }))
    .filter((_, index) => index % every === 0);

describe('ringDistances', () => {
  it('should measure the whole ring, closing the gap back to the start', () => {
    expect(ringDistances(stadium()).total).toBeCloseTo(LAP, -1);
  });
});

describe('alignLapDistance', () => {
  const points = stadium();
  const { at } = ringDistances(points);

  it('should recover the distances when the line starts at the start/finish line', () => {
    const cars = carsAround(points, at, 7);

    const aligned = alignLapDistance(points, cars, LAP);

    expect(aligned?.[40]).toBeCloseTo(at[40], 0);
  });

  it('should recover an offset start, across the wrap', () => {
    const shift = 700;
    const shifted = at.map((s) => (s + shift) % LAP);
    const cars = carsAround(points, shifted, 7);

    const aligned = alignLapDistance(points, cars, LAP);

    expect(aligned?.[0]).toBeCloseTo(shift, 0);
    expect(aligned?.[10]).toBeCloseTo((at[10] + shift) % LAP, 0);
  });

  it('should recover a line that runs against the cars', () => {
    const reversed = at.map((s) => (LAP - s) % LAP);
    const cars = carsAround(points, reversed, 7);

    const aligned = alignLapDistance(points, cars, LAP);

    expect(aligned?.[10]).toBeCloseTo((LAP - at[10]) % LAP, 0);
  });

  it('should refuse when too few cars are on the line', () => {
    expect(
      alignLapDistance(points, carsAround(points, at, 7).slice(0, 3), LAP),
    ).toBeUndefined();
  });

  it('should refuse when the cars disagree about where the line starts', () => {
    const scrambled = carsAround(points, at, 7).map((car, i) => ({
      ...car,
      lapDist: (i * 397) % LAP,
    }));

    expect(alignLapDistance(points, scrambled, LAP)).toBeUndefined();
  });

  it('should ignore a car that is nowhere near the line', () => {
    const cars = [
      ...carsAround(points, at, 7),
      { x: 5000, z: 5000, lapDist: 123 },
    ];

    expect(alignLapDistance(points, cars, LAP)?.[40]).toBeCloseTo(at[40], 0);
  });
});

describe('detectCorners', () => {
  const points = stadium();
  const { at } = ringDistances(points);

  it('should find both turns of the stadium and number them from the line', () => {
    const corners = detectCorners(points, at, LAP);

    expect(corners).toHaveLength(2);
    expect(corners.map((corner) => corner.number)).toEqual([1, 2]);
    // The first half circle begins after the first 400 m straight.
    expect(corners[0].apex).toBeGreaterThan(STRAIGHT);
    expect(corners[0].apex).toBeLessThan(STRAIGHT + Math.PI * RADIUS);
  });

  it('should find nothing on a dead straight line', () => {
    const line = Array.from({ length: 80 }, (_, i) => ({ x: i * 5, z: 0 }));
    const distances = line.map((_, i) => i * 5);

    expect(detectCorners(line, distances, 400)).toEqual([]);
  });

  it('should split a chicane into two turns', () => {
    // Right then left, joined with no straight between.
    const bend = (sign: 1 | -1, from: WorldPoint, heading: number) => {
      const out: WorldPoint[] = [];
      let { x, z } = from;
      let h = heading;
      for (let i = 0; i < 20; i += 1) {
        h += sign * 0.07;
        x += Math.cos(h) * 4;
        z += Math.sin(h) * 4;
        out.push({ x, z });
      }
      return { out, end: { x, z }, heading: h };
    };
    const lead = Array.from({ length: 30 }, (_, i) => ({ x: i * 4, z: 0 }));
    const first = bend(1, lead[lead.length - 1], 0);
    const second = bend(-1, first.end, first.heading);
    const tail = Array.from({ length: 30 }, (_, i) => ({
      x: second.end.x + Math.cos(second.heading) * 4 * (i + 1),
      z: second.end.z + Math.sin(second.heading) * 4 * (i + 1),
    }));
    const path = [...lead, ...first.out, ...second.out, ...tail];
    const distances = ringDistances(path).at;
    const total = distances[distances.length - 1] + 4;

    expect(detectCorners(path, distances, total)).toHaveLength(2);
  });
});

describe('turnLabel', () => {
  const corners = [
    { number: 1, start: 400, end: 700, apex: 550, direction: 'left' as const },
    {
      number: 2,
      start: 1100,
      end: 1400,
      apex: 1250,
      direction: 'left' as const,
    },
  ];

  it('should name the corner a car is in', () => {
    expect(turnLabel(550, corners, 1800)).toBe('Turn 1');
  });

  it('should still name it just beyond the corner ends', () => {
    expect(turnLabel(730, corners, 1800)).toBe('Turn 1');
  });

  it('should name the corner just left when on a straight', () => {
    expect(turnLabel(900, corners, 1800)).toBe('After Turn 1');
  });

  it('should name the last turn of the lap before the first corner', () => {
    expect(turnLabel(100, corners, 1800)).toBe('After Turn 2');
  });

  it('should say nothing when there are no corners to name', () => {
    expect(turnLabel(900, [], 1800)).toBeUndefined();
  });
});

describe('sectorRuns', () => {
  const distances = [0, 100, 200, 300, 400, 500, 600, 700, 800, 900];

  it('should return the points inside a sector', () => {
    expect(sectorRuns(distances, 2, [300, 600], 1000)).toEqual([[3, 6]]);
  });

  it('should return the last sector to the end of the ring', () => {
    expect(sectorRuns(distances, 3, [300, 600], 1000)).toEqual([[6, 9]]);
  });

  it('should split a sector the ring was cut through into two runs', () => {
    const cut = [500, 600, 700, 800, 900, 0, 100, 200, 300, 400];

    // Sector 3 here runs 600..1000 then wraps into sector 1's range at 0.
    // A run ends on the first point outside the sector, so neighbours meet.
    expect(sectorRuns(cut, 1, [250, 600], 1000)).toEqual([[5, 8]]);
    expect(sectorRuns(cut, 3, [250, 600], 1000)).toEqual([[1, 5]]);
  });
});
