import {
  FOLLOW_ZOOM,
  approachAngle,
  followStyle,
  headingBetween,
} from './liveFollow';

describe('headingBetween', () => {
  it.each([
    [{ x: 0, y: 10 }, 0],
    [{ x: 10, y: 0 }, 90],
    [{ x: 0, y: -10 }, 180],
    [{ x: -10, y: 0 }, 270],
  ])(
    'should point %p at %p degrees, with the top of the map as zero',
    (to, expected) => {
      // Up the screen is a falling y.
      const from = { x: 0, y: 0 };
      const destination = { x: to.x, y: -to.y };

      expect(headingBetween(from, destination)).toBeCloseTo(expected, 5);
    },
  );

  it('should give nothing for a car that has barely moved', () => {
    expect(headingBetween({ x: 5, y: 5 }, { x: 5.5, y: 5.5 })).toBeNull();
  });

  it('should stay within 0 to 360', () => {
    const heading = headingBetween({ x: 0, y: 0 }, { x: -5, y: -5 })!;

    expect(heading).toBeGreaterThanOrEqual(0);
    expect(heading).toBeLessThan(360);
  });
});

describe('approachAngle', () => {
  it('should go partway toward the target', () => {
    expect(approachAngle(0, 90, 0.5)).toBeCloseTo(45, 5);
  });

  it('should take the short way across north', () => {
    expect(approachAngle(350, 10, 0.5)).toBeCloseTo(0, 5);
    expect(approachAngle(10, 350, 0.5)).toBeCloseTo(0, 5);
  });

  it('should arrive when the weight is one', () => {
    expect(approachAngle(30, 200, 1)).toBeCloseTo(200, 5);
  });

  it('should not move when the weight is zero', () => {
    expect(approachAngle(30, 200, 0)).toBeCloseTo(30, 5);
  });
});

describe('followStyle', () => {
  it('should turn about the car', () => {
    expect(followStyle({ x: 250, y: 750 }, 0, false).transformOrigin).toBe(
      '25% 75%',
    );
  });

  it('should carry the car to the middle', () => {
    const { transform } = followStyle({ x: 250, y: 750 }, 0, false);

    // 250 -> 500 is +25% across; 750 -> 500 is -25% down.
    expect(transform).toContain('translate(25.000%, -25.000%)');
  });

  it('should leave the map north-up in follow mode', () => {
    expect(followStyle({ x: 500, y: 500 }, 123, false).transform).toContain(
      'rotate(0.0deg)',
    );
  });

  it('should turn the map against the car’s heading in heading mode', () => {
    expect(followStyle({ x: 500, y: 500 }, 90, true).transform).toContain(
      'rotate(-90.0deg)',
    );
  });

  it('should zoom in', () => {
    expect(followStyle({ x: 500, y: 500 }, 0, false).transform).toContain(
      `scale(${FOLLOW_ZOOM})`,
    );
    expect(followStyle({ x: 500, y: 500 }, 0, false, 4).transform).toContain(
      'scale(4)',
    );
  });
});
