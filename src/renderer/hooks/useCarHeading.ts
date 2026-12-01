import { useRef } from 'react';
import { MapPoint, approachAngle, headingBetween } from '../utils/liveFollow';

/** How far each new fix pulls the smoothed heading toward the measured one. */
const SMOOTHING = 0.35;

/**
 * Which way a car is facing, from where it has been.
 *
 * The game's position feed carries no heading, so it is worked out from the
 * direction of travel between fixes and smoothed, so the map turns with the car
 * rather than shaking with every small correction. A car that stops keeps the
 * heading it had; a different car starts again from the first move it makes.
 */
export const useCarHeading = (
  point: MapPoint | undefined,
  carKey: string | number | undefined,
): number => {
  const state = useRef<{
    key: string | number | undefined;
    last?: MapPoint;
    heading: number;
  }>({ key: undefined, heading: 0 });

  if (state.current.key !== carKey) {
    state.current = { key: carKey, heading: 0 };
  }

  if (point) {
    const { last } = state.current;
    if (!last) {
      state.current.last = point;
    } else if (last.x !== point.x || last.y !== point.y) {
      const measured = headingBetween(last, point);
      if (measured !== null) {
        const { heading } = state.current;
        // The first real heading is taken as it is: easing up from north would
        // spin the map on the first move.
        state.current.heading =
          heading === 0
            ? measured
            : approachAngle(heading, measured, SMOOTHING);
        state.current.last = point;
      }
    }
  }

  return state.current.heading;
};
