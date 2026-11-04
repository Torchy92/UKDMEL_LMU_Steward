import { useMemo, useRef } from 'react';
import { TrackPoints } from '../utils/trackMapToSVG';
import {
  alignLapDistance,
  Corner,
  detectCorners,
  turnLabel,
} from '../utils/liveTrackGeometry';
import { LiveStanding } from '../components/Live/liveFixtures';

/**
 * The racing line with distances, corners and turn names put on it.
 *
 * Everything here is the app's own reading of the geometry, not something the
 * game states, and is absent until it can be established.
 */
export interface LiveTrackModel {
  /** Lap distance of each racing-line point, in the line's own order. */
  lapDists?: number[];
  /** The lap length the distances are measured against, metres. */
  trackLength?: number;
  corners: Corner[];
  /** The turn a lap distance falls in, or undefined while it cannot be said. */
  turnFor: (lapDist: number) => string | undefined;
}

export const EMPTY_TRACK_MODEL: LiveTrackModel = {
  corners: [],
  turnFor: () => undefined,
};

/**
 * Aligns the line to the cars the first time enough of them are on it, then
 * keeps the answer.
 *
 * Held rather than recomputed on every poll: the line's distances do not change
 * under a running session, and the alignment compares every car with every
 * point. It is attempted again on each tick until it succeeds — early in a
 * session most cars are in the garage — and discarded when the geometry or the
 * lap length changes, which is a different circuit.
 */
export const useLiveTrackModel = (
  points: TrackPoints[],
  standings: LiveStanding[],
  trackLength: number | undefined,
): LiveTrackModel => {
  const held = useRef<
    | {
        points: TrackPoints[];
        trackLength: number;
        model: LiveTrackModel;
      }
    | undefined
  >(undefined);

  return useMemo(() => {
    if (!trackLength || points.length < 12) {
      held.current = undefined;
      return EMPTY_TRACK_MODEL;
    }

    if (
      held.current &&
      held.current.points === points &&
      held.current.trackLength === trackLength
    ) {
      return held.current.model;
    }

    const cars = standings.flatMap((standing) =>
      standing.posX !== undefined &&
      standing.posZ !== undefined &&
      standing.lapDist !== undefined &&
      standing.pitStatus === 'TRK'
        ? [{ x: standing.posX, z: standing.posZ, lapDist: standing.lapDist }]
        : [],
    );

    const lapDists = alignLapDistance(points, cars, trackLength);
    if (!lapDists) {
      return EMPTY_TRACK_MODEL;
    }

    const corners = detectCorners(points, lapDists, trackLength);
    const model: LiveTrackModel = {
      lapDists,
      trackLength,
      corners,
      turnFor: (lapDist) => turnLabel(lapDist, corners, trackLength),
    };
    held.current = { points, trackLength, model };
    return model;
  }, [points, standings, trackLength]);
};
