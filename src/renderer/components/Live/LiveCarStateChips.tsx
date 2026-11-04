import { Chip, Tooltip } from '@mui/material';
import { LiveStanding } from './liveFixtures';

/** The heavier dent rating. "Some" is on most cars after any contact. */
const HEAVY_DENT = 2;

type CarState = Pick<
  LiveStanding,
  | 'flagName'
  | 'underYellow'
  | 'serverScored'
  | 'lapInvalidated'
  | 'detached'
  | 'dentSeverity'
>;

const damageLabel = (state: CarState): string | undefined => {
  if (state.detached) {
    return 'PART LOST';
  }
  return state.dentSeverity !== undefined && state.dentSeverity >= HEAVY_DENT
    ? 'DAMAGED'
    : undefined;
};

/**
 * The flag, if it is anything but green. The game documents only green and
 * blue, so blue is named and anything else is passed through as LMU spelled it.
 */
const unusualFlag = (state: CarState): string | undefined =>
  state.flagName && state.flagName !== 'GREEN' ? state.flagName : undefined;

/**
 * Whether a car has anything out of the ordinary to show. Used to keep a table
 * of the whole field down to the cars worth reading.
 */
export const carHasState = (state: CarState): boolean =>
  Boolean(
    unusualFlag(state) ||
      state.underYellow ||
      state.lapInvalidated ||
      damageLabel(state) ||
      state.serverScored === false,
  );

interface LiveCarStateChipsProps {
  standing: Pick<LiveStanding, keyof CarState | 'lastImpactMagnitude'>;
}

/**
 * Flag and scoring state for one car, as small chips.
 *
 * Only what is out of the ordinary is drawn: a field of green, scored cars shows
 * nothing, so a chip always means something. An absent value (REST did not
 * answer) draws nothing either — it is not evidence that the car is green.
 */
export const LiveCarStateChips: React.FC<LiveCarStateChipsProps> = ({
  standing,
}) => {
  const { underYellow, serverScored, lapInvalidated, detached } = standing;
  const flag = unusualFlag(standing);
  const isBlue = flag === 'BLUE';
  const damage = damageLabel(standing);
  const { lastImpactMagnitude } = standing;

  return (
    <>
      {isBlue ? (
        <Tooltip title="Blue flag: this car is being shown a blue flag to let a faster car through.">
          <Chip
            size="small"
            label="BLUE"
            color="info"
            sx={{ height: 18, fontSize: 10, fontWeight: 700 }}
          />
        </Tooltip>
      ) : null}
      {flag && !isBlue ? (
        <Tooltip title={`Flag shown to this car, as LMU reports it: ${flag}.`}>
          <Chip
            size="small"
            label={flag}
            color="warning"
            sx={{ height: 18, fontSize: 10, fontWeight: 700 }}
          />
        </Tooltip>
      ) : null}
      {underYellow ? (
        <Tooltip title="This car has taken a full-course caution at the start/finish line.">
          <Chip
            size="small"
            label="CAUTION"
            color="warning"
            variant="outlined"
            sx={{ height: 18, fontSize: 10 }}
          />
        </Tooltip>
      ) : null}
      {lapInvalidated ? (
        <Tooltip title="The game has already invalidated this car's current lap.">
          <Chip
            size="small"
            label="INVALID LAP"
            color="warning"
            variant="outlined"
            sx={{ height: 18, fontSize: 10 }}
          />
        </Tooltip>
      ) : null}
      {damage ? (
        <Tooltip
          title={`${
            detached
              ? 'A part other than a wheel has come off this car.'
              : 'Heavy body damage on at least one zone.'
          }${
            lastImpactMagnitude
              ? ` Last impact magnitude ${lastImpactMagnitude.toFixed(0)}.`
              : ''
          }`}
        >
          <Chip
            size="small"
            label={damage}
            color="error"
            variant="outlined"
            sx={{ height: 18, fontSize: 10 }}
          />
        </Tooltip>
      ) : null}
      {serverScored === false ? (
        <Tooltip title="The server is not scoring this car in the current session.">
          <Chip
            size="small"
            label="NOT SCORED"
            color="error"
            variant="outlined"
            sx={{ height: 18, fontSize: 10 }}
          />
        </Tooltip>
      ) : null}
    </>
  );
};
