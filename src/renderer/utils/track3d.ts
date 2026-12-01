/**
 * A small orbiting 3D camera, for drawing a lap's racing line with its height.
 *
 * The world is the game's own: x east, y up, z north, all in metres. Nothing
 * here knows about React or a canvas; it turns world points into screen points.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Camera {
  /** Radians round the vertical axis. 0 looks north from the south. */
  yaw: number;
  /** Radians above the horizon. */
  pitch: number;
  /** Metres from the target. */
  distance: number;
  target: Vec3;
}

export interface Viewport {
  width: number;
  height: number;
}

export interface Projected {
  x: number;
  y: number;
  /** Metres in front of the camera; larger is further away. */
  depth: number;
  /** Pixels per metre at this depth, for sizing markers. */
  scale: number;
}

const FIELD_OF_VIEW = (50 * Math.PI) / 180;
const NEAR = 1;

export const MIN_PITCH = (4 * Math.PI) / 180;
export const MAX_PITCH = (88 * Math.PI) / 180;

export const clampPitch = (pitch: number): number =>
  Math.min(MAX_PITCH, Math.max(MIN_PITCH, pitch));

const subtract = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.x - b.x,
  y: a.y - b.y,
  z: a.z - b.z,
});
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const normalise = (a: Vec3): Vec3 => {
  const length = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / length, y: a.y / length, z: a.z / length };
};

/** Where the camera is, orbiting its target. */
export const cameraPosition = (camera: Camera): Vec3 => ({
  x:
    camera.target.x +
    camera.distance * Math.cos(camera.pitch) * Math.sin(camera.yaw),
  y: camera.target.y + camera.distance * Math.sin(camera.pitch),
  z:
    camera.target.z -
    camera.distance * Math.cos(camera.pitch) * Math.cos(camera.yaw),
});

/**
 * A world point on the screen, or `null` when it is behind (or inside) the
 * camera. `exaggeration` stretches height only: a circuit is a few hundred
 * metres of climb across several kilometres, which drawn true is a flat sheet.
 */
export const project = (
  point: Vec3,
  camera: Camera,
  viewport: Viewport,
  exaggeration = 1,
): Projected | null => {
  const position = cameraPosition(camera);
  const lifted = (p: Vec3): Vec3 => ({ x: p.x, y: p.y * exaggeration, z: p.z });
  const forward = normalise(subtract(lifted(camera.target), position));
  // East, up, north is a left-handed set of axes, so the cross products run
  // the other way round from the right-handed textbook ones.
  const right = normalise(cross({ x: 0, y: 1, z: 0 }, forward));
  const up = cross(forward, right);

  const relative = subtract(lifted(point), position);
  const depth = dot(relative, forward);
  if (depth < NEAR) {
    return null;
  }

  const focal = viewport.height / 2 / Math.tan(FIELD_OF_VIEW / 2);
  return {
    x: viewport.width / 2 + (dot(relative, right) / depth) * focal,
    y: viewport.height / 2 - (dot(relative, up) / depth) * focal,
    depth,
    scale: focal / depth,
  };
};

/**
 * A camera that sees the whole line: aimed at the middle of it, far enough back
 * to hold its widest extent.
 */
export const fitCamera = (
  points: readonly Vec3[],
  exaggeration = 1,
  yaw = 0.6,
  pitch = (38 * Math.PI) / 180,
): Camera => {
  if (points.length === 0) {
    return { yaw, pitch, distance: 1000, target: { x: 0, y: 0, z: 0 } };
  }
  const lows = { x: Infinity, y: Infinity, z: Infinity };
  const highs = { x: -Infinity, y: -Infinity, z: -Infinity };
  points.forEach((point) => {
    (['x', 'y', 'z'] as const).forEach((axis) => {
      lows[axis] = Math.min(lows[axis], point[axis]);
      highs[axis] = Math.max(highs[axis], point[axis]);
    });
  });
  const target = {
    x: (lows.x + highs.x) / 2,
    y: (lows.y + highs.y) / 2,
    z: (lows.z + highs.z) / 2,
  };
  const radius = Math.max(
    highs.x - lows.x,
    (highs.y - lows.y) * exaggeration,
    highs.z - lows.z,
    1,
  );
  return { yaw, pitch, distance: radius * 1.35, target };
};

/** Drag by pixels to turn the camera round its target. */
export const orbit = (
  camera: Camera,
  deltaX: number,
  deltaY: number,
): Camera => ({
  ...camera,
  yaw: camera.yaw - deltaX * 0.008,
  pitch: clampPitch(camera.pitch + deltaY * 0.008),
});

/** Move toward or away from the target; `factor` below 1 comes closer. */
export const dolly = (
  camera: Camera,
  factor: number,
  minimum: number,
  maximum: number,
): Camera => ({
  ...camera,
  distance: Math.min(maximum, Math.max(minimum, camera.distance * factor)),
});
