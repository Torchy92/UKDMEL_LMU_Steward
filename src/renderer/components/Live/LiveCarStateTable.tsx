import { memo, useMemo, useState } from 'react';
import {
  Box,
  FormControlLabel,
  Paper,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import { CarClassBadge } from '../CarClassBadge/CarClassBadge';
import { AiBadge } from '../Common/AiBadge';
import { CarBadge } from '../Common/CarBadge';
import { POPOUT_HANDLE_HINT } from '../Common/PopOutCard';
import { LiveCarStateChips, carHasState } from './LiveCarStateChips';
import { LivePitStatus, LiveSessionState, LiveStanding } from './liveFixtures';

/** Nothing to show. Never a zero — an absent reading is not a clean one. */
const ABSENT = '—';

const locationColor: Record<LivePitStatus, string> = {
  TRK: 'text.secondary',
  PIT: 'warning.main',
  GAR: 'error.main',
};

const locationHint: Record<LivePitStatus, string> = {
  TRK: 'On track.',
  PIT: 'In the pit lane.',
  GAR: 'In the garage stall.',
};

const percent = (fraction?: number): string =>
  fraction === undefined ? ABSENT : `${Math.round(fraction * 100)}%`;

interface LiveCarStateTableProps {
  standings: LiveStanding[];
  session: Pick<LiveSessionState, 'trackLimitStepsPerPenalty'>;
  /** The slots the app judges to be off the track or stopped on it. */
  hazardSlotIds: ReadonlySet<number>;
  onFocusCar: (slotId: number | undefined) => void;
}

/**
 * Every car's flag, lap, damage and scoring state in one place.
 *
 * Narrowed by default to the cars with something to say, because on a
 * thirty-eight car grid almost every row would otherwise be a row of dashes and
 * the one that matters would be somewhere in the middle of them. The switch shows
 * the lot, for the steward who wants to confirm that silence is really silence.
 *
 * Memoised, and handed the unmerged standings, like the timing table beside it:
 * the live view re-renders for reasons that do not change a row.
 */
export const LiveCarStateTable: React.FC<LiveCarStateTableProps> = memo(
  ({ standings, session, hazardSlotIds, onFocusCar }) => {
    const [showAll, setShowAll] = useState(false);

    const rows = useMemo(
      () =>
        standings.filter(
          (standing) =>
            showAll ||
            carHasState(standing) ||
            (standing.slotId !== undefined &&
              hazardSlotIds.has(standing.slotId)) ||
            Boolean(standing.trackLimitSteps),
        ),
      [hazardSlotIds, showAll, standings],
    );

    return (
      <Paper
        variant="outlined"
        component="section"
        aria-label="Car state"
        sx={{
          borderColor: 'divider',
          borderRadius: 2,
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          minHeight: 0,
          overflow: 'hidden',
        }}
      >
        <Stack
          data-popout-handle=""
          title={POPOUT_HANDLE_HINT}
          direction="row"
          alignItems="center"
          spacing={1}
          sx={{
            px: 2,
            py: 1.25,
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Typography variant="subtitle2" fontWeight={700}>
            Car State
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {showAll
              ? `${standings.length} cars`
              : `${rows.length} of ${standings.length} cars`}
          </Typography>
          <Box sx={{ flex: 1 }} />
          <FormControlLabel
            sx={{ mr: 0 }}
            control={
              <Switch
                size="small"
                checked={showAll}
                onChange={(event) => setShowAll(event.target.checked)}
              />
            }
            label={<Typography variant="caption">Show all cars</Typography>}
          />
        </Stack>

        <Box sx={{ overflow: 'auto', flex: 1, minHeight: 0 }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>Pos</TableCell>
                <TableCell>Car</TableCell>
                <TableCell>State</TableCell>
                <Tooltip title="The game's live track-limit count against the threshold at which it penalises. Shown raw: how steps relate to a penalty is the game's rule.">
                  <TableCell>Limits</TableCell>
                </Tooltip>
                <Tooltip title="Magnitude of the car's last impact. Absent until it has had one.">
                  <TableCell>Impact</TableCell>
                </Tooltip>
                <Tooltip title="Where the car is: on track, in the pit lane, or in its garage stall.">
                  <TableCell>Location</TableCell>
                </Tooltip>
                <TableCell>Fuel</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((standing) => {
                const inTrouble =
                  standing.slotId !== undefined &&
                  hazardSlotIds.has(standing.slotId);
                return (
                  <TableRow
                    hover
                    key={standing.steamId}
                    data-testid={`car-state-row-${standing.steamId}`}
                    onClick={() => onFocusCar(standing.slotId)}
                    sx={{ cursor: 'pointer' }}
                  >
                    <TableCell sx={{ fontWeight: 700 }}>
                      {standing.position}
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" alignItems="center" spacing={0.75}>
                        <CarClassBadge carClass={standing.carClass} />
                        <CarBadge brand={standing.carBrand} />
                        <Typography variant="body2" color="text.secondary">
                          #{standing.carNumber}
                        </Typography>
                        <Typography variant="body2" fontWeight={700} noWrap>
                          {standing.displayName}
                        </Typography>
                        {standing.isAiDriver ? <AiBadge /> : null}
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Stack
                        direction="row"
                        spacing={0.5}
                        flexWrap="wrap"
                        useFlexGap
                      >
                        {inTrouble ? (
                          <Tooltip title="The app has judged this car to be off the track or stopped on it.">
                            <Typography
                              variant="caption"
                              fontWeight={700}
                              color="warning.main"
                            >
                              IN TROUBLE
                            </Typography>
                          </Tooltip>
                        ) : null}
                        <LiveCarStateChips standing={standing} />
                      </Stack>
                    </TableCell>
                    <TableCell sx={{ fontVariantNumeric: 'tabular-nums' }}>
                      {standing.trackLimitSteps === undefined
                        ? ABSENT
                        : `${standing.trackLimitSteps}${
                            session.trackLimitStepsPerPenalty
                              ? ` / ${session.trackLimitStepsPerPenalty}`
                              : ''
                          }`}
                    </TableCell>
                    <TableCell sx={{ fontVariantNumeric: 'tabular-nums' }}>
                      {standing.lastImpactMagnitude === undefined
                        ? ABSENT
                        : standing.lastImpactMagnitude.toFixed(0)}
                    </TableCell>
                    <TableCell>
                      {/*
                        The same three states, colours and abbreviations as the
                        timing table's Stat column, so a car reads the same on
                        both. How the game says the lap is being counted moves
                        to the tooltip: a column of COUNT_LAP_AND_TIME said
                        nothing a steward could act on.
                      */}
                      <Tooltip
                        title={`${locationHint[standing.pitStatus]}${
                          standing.countLapFlag
                            ? ` Lap counting: ${standing.countLapFlag}.`
                            : ''
                        }`}
                      >
                        <Typography
                          variant="caption"
                          fontWeight={700}
                          color={locationColor[standing.pitStatus]}
                          data-testid={`car-location-${standing.steamId}`}
                        >
                          {standing.pitStatus}
                        </Typography>
                      </Tooltip>
                    </TableCell>
                    <TableCell sx={{ fontVariantNumeric: 'tabular-nums' }}>
                      {percent(standing.fuelFraction)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          {rows.length === 0 ? (
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ px: 2, py: 3, textAlign: 'center' }}
            >
              No car has a flag, damage, invalid lap or track-limit points.
            </Typography>
          ) : null}
        </Box>
      </Paper>
    );
  },
);

LiveCarStateTable.displayName = 'LiveCarStateTable';
