import { LiveSessionPhase } from '../components/Live/liveFixtures';
import { SectorYellows, anySectorYellow } from './liveSectorState';

/**
 * Which flag the window frame is showing.
 *
 * Three real states and a brief fourth. **Red** is the session stopped. **Yellow**
 * is anything that would put a yellow out: the game's full-course state, any
 * sector under yellow (flagged by the game, or a car found stranded in it), or a
 * car in trouble anywhere. **Green** is not a state the track is in but one it
 * has just come out of: shown for a few seconds once a red or yellow clears, so a
 * steward looking away sees that it did.
 *
 * Priority runs red, yellow, green, as it does on a marshal's post.
 */

export type ActiveFlag = 'red' | 'yellow' | 'none';
export type FlagFrameState = ActiveFlag | 'green';

/** How long the green is held after a red or yellow clears. */
export const GREEN_FLASH_MS = 6000;

/** What the game reports for the full-course state when nothing is wrong. */
const FULL_COURSE_AT_REST = new Set(['', 'NONE', 'UNKNOWN']);

interface FlagInputs {
  phase: LiveSessionPhase;
  /** The game's full-course yellow state, in its own words. */
  yellowFlagName?: string;
  sectorYellows: SectorYellows;
  /** Cars the app judges to be off the track or stopped on it. */
  hazardCount: number;
}

export const deriveActiveFlag = ({
  phase,
  yellowFlagName,
  sectorYellows,
  hazardCount,
}: FlagInputs): ActiveFlag => {
  if (phase === 'red') {
    return 'red';
  }

  const fullCourse =
    yellowFlagName !== undefined &&
    !FULL_COURSE_AT_REST.has(yellowFlagName.trim().toUpperCase());

  if (fullCourse || anySectorYellow(sectorYellows) || hazardCount > 0) {
    return 'yellow';
  }

  return 'none';
};
