import { memo } from 'react';
import { Box, Button, Chip, Stack, Tooltip, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import HistoryIcon from '@mui/icons-material/History';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { LiveHazard, LiveHazardKind } from '@types';
import { formatEt } from '../../hooks/useLiveSessionData';
import { FLAG_YELLOW } from './liveFlagColors';

const kindLabel: Record<LiveHazardKind, string> = {
  'off-track': 'Off track',
  stopped: 'Stopped on track',
};

const kindHint: Record<LiveHazardKind, string> = {
  'off-track':
    'Beyond the track edge and moving slowly. Judged by the app from the car’s position and speed; the game does not say what caused a yellow.',
  stopped:
    'Stationary on the racing surface. Judged by the app from the car’s speed; the game does not say what caused a yellow.',
};

/** Where it happened, in a steward’s words: the turn, else the distance. */
export const hazardWhere = (
  hazard: LiveHazard,
  turnFor: (lapDist: number) => string | undefined,
): string =>
  turnFor(hazard.lapDist) ?? `${Math.round(hazard.lapDist).toLocaleString()} m`;

interface HazardRowProps {
  hazard: LiveHazard;
  where: string;
  /** Whether the game can be driven at all: no camera, nothing to watch. */
  canWatch: boolean;
  onFocusCar: (slotId: number | undefined) => void;
  onRewatch: (etSeconds: number, slotId?: number) => void;
}

/**
 * Memoised, like the triage row, and for the same reason: the live view
 * re-renders every poll and a long session's log would otherwise repaint every
 * entry for nothing. `where` is a string precisely so equal answers compare
 * equal here.
 */
const HazardRow: React.FC<HazardRowProps> = memo(
  ({ hazard, where, canWatch, onFocusCar, onRewatch }) => (
    <Box
      data-testid={`hazard-${hazard.id}`}
      sx={{
        px: 2,
        py: 1.25,
        borderBottom: '1px solid',
        borderColor: 'divider',
        borderLeft: '3px solid',
        borderLeftColor: hazard.active ? FLAG_YELLOW : 'transparent',
      }}
    >
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 0.5 }}>
        <Typography variant="caption" color="text.secondary">
          {formatEt(hazard.etStart)}
        </Typography>
        <Tooltip title={kindHint[hazard.kind]}>
          <Chip
            size="small"
            label={kindLabel[hazard.kind]}
            variant="outlined"
            sx={{ height: 20, fontSize: 10 }}
          />
        </Tooltip>
        <Box sx={{ flex: 1 }} />
        {hazard.active ? (
          <Chip
            size="small"
            label="Now"
            sx={{
              height: 20,
              fontSize: 10,
              fontWeight: 700,
              backgroundColor: FLAG_YELLOW,
              color: '#0B1218',
            }}
          />
        ) : (
          <Typography variant="caption" color="text.secondary">
            cleared {hazard.etEnd !== undefined ? formatEt(hazard.etEnd) : ''}
          </Typography>
        )}
      </Stack>

      <Stack direction="row" alignItems="center" spacing={1}>
        <Typography variant="body2" color="text.secondary">
          #{hazard.carNumber}
        </Typography>
        <Typography variant="body2" fontWeight={700} noWrap>
          {hazard.driverName}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          · {where}
        </Typography>
        <Box sx={{ flex: 1 }} />
        {canWatch ? (
          <>
            <Tooltip title="Point the game’s camera at this car">
              <Button
                size="small"
                startIcon={<VisibilityOutlinedIcon />}
                aria-label={`Watch #${hazard.carNumber} ${hazard.driverName}`}
                onClick={() => onFocusCar(hazard.slotId)}
              >
                Watch
              </Button>
            </Tooltip>
            <Tooltip title="Rewind the game’s picture to just before this happened. Timing and standings stay live.">
              <Button
                size="small"
                startIcon={<HistoryIcon />}
                aria-label={`Rewatch #${hazard.carNumber} ${hazard.driverName}`}
                onClick={() => onRewatch(hazard.etStart, hazard.slotId)}
              >
                Rewatch
              </Button>
            </Tooltip>
          </>
        ) : null}
      </Stack>
    </Box>
  ),
);

HazardRow.displayName = 'HazardRow';

interface LiveHazardAlertsProps {
  hazards: LiveHazard[];
  turnFor: (lapDist: number) => string | undefined;
  canWatch: boolean;
  onFocusCar: (slotId: number | undefined) => void;
  onRewatch: (etSeconds: number, slotId?: number) => void;
}

/**
 * The cars in trouble right now, as a strip across the top of every live
 * section.
 *
 * Draws nothing when nobody is, so a quiet session has no empty banner to learn
 * to ignore. It is the same row as the log on the UKDMEL page, so the buttons
 * behave identically in both places.
 */
export const LiveHazardStrip: React.FC<LiveHazardAlertsProps> = ({
  hazards,
  turnFor,
  canWatch,
  onFocusCar,
  onRewatch,
}) => {
  if (hazards.length === 0) {
    return null;
  }

  return (
    <Box
      role="alert"
      aria-label="Cars in trouble"
      sx={{
        mb: 2,
        borderRadius: 2,
        border: '1px solid',
        borderColor: FLAG_YELLOW,
        backgroundColor: alpha(FLAG_YELLOW, 0.08),
        overflow: 'hidden',
      }}
    >
      <Stack
        direction="row"
        alignItems="center"
        spacing={1}
        sx={{ px: 2, py: 1 }}
      >
        <WarningAmberIcon sx={{ color: FLAG_YELLOW }} fontSize="small" />
        <Typography variant="subtitle2" fontWeight={700}>
          {hazards.length === 1
            ? 'Car in trouble'
            : `${hazards.length} cars in trouble`}
        </Typography>
      </Stack>
      {hazards.slice(0, 3).map((hazard) => (
        <HazardRow
          key={hazard.id}
          hazard={hazard}
          where={hazardWhere(hazard, turnFor)}
          canWatch={canWatch}
          onFocusCar={onFocusCar}
          onRewatch={onRewatch}
        />
      ))}
      {hazards.length > 3 ? (
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: 'block', px: 2, py: 1 }}
        >
          {hazards.length - 3} more — see UKDMEL
        </Typography>
      ) : null}
    </Box>
  );
};

/**
 * The whole log, newest first, resolved entries included.
 */
export const LiveHazardLog: React.FC<LiveHazardAlertsProps> = ({
  hazards,
  turnFor,
  canWatch,
  onFocusCar,
  onRewatch,
}) => {
  if (hazards.length === 0) {
    return (
      <Typography
        variant="body2"
        color="text.secondary"
        sx={{ px: 2, py: 3, textAlign: 'center' }}
      >
        No car has gone off or stopped on track.
      </Typography>
    );
  }

  return (
    <>
      {hazards.map((hazard) => (
        <HazardRow
          key={hazard.id}
          hazard={hazard}
          where={hazardWhere(hazard, turnFor)}
          canWatch={canWatch}
          onFocusCar={onFocusCar}
          onRewatch={onRewatch}
        />
      ))}
    </>
  );
};
