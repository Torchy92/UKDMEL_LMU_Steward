/**
 * Maths for a track map that follows a car.
 *
 * Positions here are in the map's own square (0 to 1000, y down), the space
 * every marker on the map is already placed in.
 */

/** `full` shows the circuit whole; the others centre on the watched car. */
export type MapView = 'full' | 'follow' | 'heading';

/** How far the follow views zoom in. */
export const FOLLOW_ZOOM = 2.6;

/** A car that has moved less than this since the last fix has no new heading. */
export const MIN_HEADING_STEP = 2.5;

const MAP_SIZE = 1000;

export interface MapPoint {
  x: number;
  y: number;
}

/**
 * The direction a car is travelling, in degrees clockwise from the top of the
 * map, from two fixes. `null` when it has barely moved: a stopped car has no
 * direction, and the noise in two nearby points would only spin the map.
 */
export const headingBetween = (from: MapPoint, to: MapPoint): number | null => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.hypot(dx, dy) < MIN_HEADING_STEP) {
    return null;
  }
  const degrees = (Math.atan2(dx, -dy) * 180) / Math.PI;
  return (degrees + 360) % 360;
};

/**
 * Move one angle toward another by the shortest way round, so a car going from
 * 350° to 10° turns 20° and not 340°.
 */
export const approachAngle = (
  current: number,
  target: number,
  weight: number,
): number => {
  const difference = ((target - current + 540) % 360) - 180;
  return (current + difference * weight + 360) % 360;
};

/**
 * The CSS that puts a car at the middle of a map element, zoomed in, and with
 * its direction of travel at the top when asked.
 *
 * The element is a square holding the whole circuit. The transform's origin is
 * the car, so the zoom and the turn happen about it; the translate then carries
 * the car to the middle. (Translate percentages are of the element itself,
 * which is why the map's own 0–1000 units divide by ten.)
 */
export const followStyle = (
  car: MapPoint,
  headingDegrees: number,
  headingUp: boolean,
  zoom: number = FOLLOW_ZOOM,
): { transform: string; transformOrigin: string } => {
  const shiftX = ((MAP_SIZE / 2 - car.x) / MAP_SIZE) * 100;
  const shiftY = ((MAP_SIZE / 2 - car.y) / MAP_SIZE) * 100;
  const turn = headingUp ? -headingDegrees : 0;
  return {
    transformOrigin: `${(car.x / MAP_SIZE) * 100}% ${(car.y / MAP_SIZE) * 100}%`,
    transform: `translate(-50%, -50%) translate(${shiftX.toFixed(3)}%, ${shiftY.toFixed(3)}%) rotate(${turn.toFixed(1)}deg) scale(${zoom})`,
  };
};
