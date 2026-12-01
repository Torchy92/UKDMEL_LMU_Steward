import {
  Camera,
  MAX_PITCH,
  MIN_PITCH,
  cameraPosition,
  clampPitch,
  dolly,
  fitCamera,
  orbit,
  project,
} from './track3d';

const view = { width: 800, height: 600 };

const camera = (overrides: Partial<Camera> = {}): Camera => ({
  yaw: 0,
  pitch: 0.5,
  distance: 1000,
  target: { x: 0, y: 0, z: 0 },
  ...overrides,
});

describe('project', () => {
  it('should put the point the camera looks at in the middle of the screen', () => {
    const at = project({ x: 0, y: 0, z: 0 }, camera(), view)!;

    expect(at.x).toBeCloseTo(400, 3);
    expect(at.y).toBeCloseTo(300, 3);
  });

  it('should be as far away as the camera’s distance', () => {
    expect(project({ x: 0, y: 0, z: 0 }, camera(), view)!.depth).toBeCloseTo(
      1000,
      3,
    );
  });

  it('should draw a nearer point larger than a farther one', () => {
    const near = project(
      { x: 0, y: 0, z: -200 },
      camera({ pitch: 0.2 }),
      view,
    )!;
    const far = project({ x: 0, y: 0, z: 200 }, camera({ pitch: 0.2 }), view)!;

    expect(near.scale).toBeGreaterThan(far.scale);
  });

  it('should put a higher point higher on the screen', () => {
    const ground = project({ x: 0, y: 0, z: 0 }, camera(), view)!;
    const raised = project({ x: 0, y: 100, z: 0 }, camera(), view)!;

    expect(raised.y).toBeLessThan(ground.y);
  });

  it('should stretch height when asked to', () => {
    const plain = project({ x: 0, y: 50, z: 0 }, camera(), view, 1)!;
    const stretched = project({ x: 0, y: 50, z: 0 }, camera(), view, 4)!;

    expect(stretched.y).toBeLessThan(plain.y);
  });

  it('should put east on the right when looking north', () => {
    const east = project({ x: 100, y: 0, z: 0 }, camera(), view)!;

    expect(east.x).toBeGreaterThan(400);
  });

  it('should not draw a point behind the camera', () => {
    // The camera sits to the south, looking north; this is further south still.
    expect(project({ x: 0, y: 0, z: -5000 }, camera(), view)).toBeNull();
  });

  it('should turn the view with the yaw', () => {
    const north = project({ x: 100, y: 0, z: 0 }, camera({ yaw: 0 }), view)!;
    const turned = project(
      { x: 100, y: 0, z: 0 },
      camera({ yaw: Math.PI }),
      view,
    )!;

    // Seen from the other side, east is on the left.
    expect(north.x).toBeGreaterThan(400);
    expect(turned.x).toBeLessThan(400);
  });
});

describe('cameraPosition', () => {
  it('should orbit at its distance from the target', () => {
    const position = cameraPosition(camera({ yaw: 1.2, pitch: 0.7 }));

    expect(Math.hypot(position.x, position.y, position.z)).toBeCloseTo(1000, 3);
  });

  it('should sit directly above at a pitch of a right angle', () => {
    const position = cameraPosition(camera({ pitch: Math.PI / 2 }));

    expect(position.y).toBeCloseTo(1000, 3);
    expect(position.x).toBeCloseTo(0, 3);
  });
});

describe('fitCamera', () => {
  const points = [
    { x: 0, y: 0, z: 0 },
    { x: 2000, y: 80, z: 1000 },
  ];

  it('should aim at the middle of the line', () => {
    expect(fitCamera(points).target).toEqual({ x: 1000, y: 40, z: 500 });
  });

  it('should stand back far enough to hold the widest extent', () => {
    expect(fitCamera(points).distance).toBeGreaterThan(2000);
  });

  it('should leave room for exaggerated height', () => {
    const tall = [
      { x: 0, y: 0, z: 0 },
      { x: 10, y: 100, z: 10 },
    ];

    expect(fitCamera(tall, 10).distance).toBeGreaterThan(
      fitCamera(tall, 1).distance,
    );
  });

  it('should still give a camera for no points', () => {
    expect(fitCamera([]).distance).toBeGreaterThan(0);
  });

  it('should put the whole line on screen', () => {
    const line = Array.from({ length: 40 }, (_, i) => ({
      x: Math.cos(i / 6) * 1500,
      y: i,
      z: Math.sin(i / 6) * 900,
    }));
    const fitted = fitCamera(line);

    line.forEach((point) => {
      const at = project(point, fitted, view)!;
      expect(at.x).toBeGreaterThan(0);
      expect(at.x).toBeLessThan(view.width);
      expect(at.y).toBeGreaterThan(0);
      expect(at.y).toBeLessThan(view.height);
    });
  });
});

describe('orbit and dolly', () => {
  it('should turn with a horizontal drag', () => {
    expect(orbit(camera(), 100, 0).yaw).not.toBe(0);
  });

  it('should never tip over the top or under the ground', () => {
    expect(orbit(camera(), 0, 100000).pitch).toBe(MAX_PITCH);
    expect(orbit(camera(), 0, -100000).pitch).toBe(MIN_PITCH);
  });

  it('should clamp a pitch', () => {
    expect(clampPitch(5)).toBe(MAX_PITCH);
    expect(clampPitch(-5)).toBe(MIN_PITCH);
  });

  it('should come closer and go further, within limits', () => {
    expect(dolly(camera(), 0.5, 100, 5000).distance).toBe(500);
    expect(dolly(camera(), 0.01, 100, 5000).distance).toBe(100);
    expect(dolly(camera(), 100, 100, 5000).distance).toBe(5000);
  });
});
