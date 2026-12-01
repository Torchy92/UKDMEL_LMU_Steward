import React from 'react';
import {
  Box,
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Slider,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import {
  TelemetryLapData,
  TelemetrySessionDetail,
} from '@/shared/telemetryLab';
import { LapPlayback, PLAYBACK_RATES } from '../../hooks/useLapPlayback';
import {
  axisExtent,
  formatDelta,
  formatLapTime,
} from '../../utils/telemetryMath';
import { TELEMETRY_PANELS } from '../../utils/telemetryPanels';
import { SteeringWheel } from '../Common/SteeringWheel';
import { WheelSkinPicker } from '../Common/WheelSkinPicker';
import { TelemetryChartStack } from './TelemetryChartStack';
import { MapColouring } from './TelemetryTrackMap';
import { TelemetryTrack3D } from './TelemetryTrack3D';

export interface LapChoice {
  id: string;
  lap: number;
}

/** The channels kept under the 3D view: enough to read what the car is doing. */
const STRIP_PANELS = TELEMETRY_PANELS.filter((panel) =>
  ['speed', 'throttle', 'brake'].includes(panel.id),
);

const NONE = 'none';

interface ThreeDReplayProps {
  detail: TelemetrySessionDetail | undefined;
  primary: LapChoice | null;
  reference: LapChoice | null;
  primaryData: TelemetryLapData | undefined;
  referenceData: TelemetryLapData | undefined;
  onPrimary: (lap: number) => void;
  onReference: (choice: LapChoice | null) => void;
  colouring: MapColouring;
  onColouring: (colouring: MapColouring) => void;
  playback: LapPlayback;
  lapDuration: number;
  carIndex: number;
  ghostIndex: number | null;
  wheelAngle: number;
  cursorIndex: number | null;
  onCursorIndex: (index: number | null) => void;
  gap: number | null;
}

/**
 * The 3D replay on a page of its own: a large view of the lap with the car —
 * and the ghost of another lap — driving round it, a playhead to run, scrub and
 * slow down, the steering wheel, and the speed and pedals underneath.
 */
export const ThreeDReplay: React.FC<ThreeDReplayProps> = ({
  detail,
  primary,
  reference,
  primaryData,
  referenceData,
  onPrimary,
  onReference,
  colouring,
  onColouring,
  playback,
  lapDuration,
  carIndex,
  ghostIndex,
  wheelAngle,
  cursorIndex,
  onCursorIndex,
  gap,
}) => {
  const usable = (detail?.laps ?? []).filter(
    (lap) => lap.lapTime !== null || lap.complete,
  );
  const ghostValue =
    reference && reference.id === detail?.id
      ? String(reference.lap)
      : reference
        ? 'other'
        : NONE;

  return (
    <Paper variant="outlined" sx={{ p: 1.5 }} data-testid="three-d-replay">
      <Stack
        direction="row"
        spacing={2}
        alignItems="center"
        sx={{ pb: 1.5, flexWrap: 'wrap', rowGap: 1 }}
      >
        <FormControl size="small" sx={{ minWidth: 190 }}>
          <InputLabel id="replay-lap-label">Lap</InputLabel>
          <Select
            labelId="replay-lap-label"
            label="Lap"
            value={primary && primary.id === detail?.id ? primary.lap : ''}
            onChange={(event) => onPrimary(Number(event.target.value))}
          >
            {usable.map((lap) => (
              <MenuItem key={lap.lap} value={lap.lap}>
                {`Lap ${lap.lap} · ${formatLapTime(lap.lapTime)}`}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <FormControl size="small" sx={{ minWidth: 220 }}>
          <InputLabel id="replay-ghost-label">Ghost</InputLabel>
          <Select
            labelId="replay-ghost-label"
            label="Ghost"
            value={ghostValue}
            onChange={(event) => {
              const next = String(event.target.value);
              if (next === NONE) {
                onReference(null);
              } else if (next !== 'other' && detail) {
                onReference({ id: detail.id, lap: Number(next) });
              }
            }}
          >
            <MenuItem value={NONE}>No ghost</MenuItem>
            {reference && reference.id !== detail?.id ? (
              <MenuItem value="other">
                {`Lap ${reference.lap} (another session)`}
              </MenuItem>
            ) : null}
            {usable.map((lap) => (
              <MenuItem key={lap.lap} value={String(lap.lap)}>
                {`Lap ${lap.lap} · ${formatLapTime(lap.lapTime)}`}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        {detail?.bestLap != null ? (
          <Button
            size="small"
            onClick={() => {
              const best = detail.laps.find(
                (lap) => lap.lapTime === detail.bestLap,
              );
              if (best) {
                onReference({ id: detail.id, lap: best.lap });
              }
            }}
          >
            Ghost = best lap
          </Button>
        ) : null}
        <ToggleButtonGroup
          size="small"
          exclusive
          value={colouring}
          onChange={(_, value: MapColouring | null) =>
            value && onColouring(value)
          }
          aria-label="Line colouring"
        >
          <ToggleButton value="inputs">Inputs</ToggleButton>
          <ToggleButton value="speed">Speed</ToggleButton>
        </ToggleButtonGroup>
        {gap !== null ? (
          <Typography variant="subtitle2" data-testid="replay-gap">
            {`This lap ${formatDelta(gap)} s vs the ghost`}
          </Typography>
        ) : null}
        <Box sx={{ flex: 1 }} />
        <SteeringWheel angle={wheelAngle} size={52} testId="replay-wheel" />
        <WheelSkinPicker />
      </Stack>

      {primaryData?.world ? (
        <TelemetryTrack3D
          fill
          lap={primaryData}
          reference={referenceData}
          colouring={colouring}
          carIndex={carIndex}
          ghostIndex={ghostIndex}
        />
      ) : (
        <Typography color="text.secondary" sx={{ p: 4, textAlign: 'center' }}>
          {primary ? 'Loading the lap…' : 'Pick a lap to replay.'}
        </Typography>
      )}

      {primaryData ? (
        <>
          <Stack
            direction="row"
            spacing={1.5}
            alignItems="center"
            data-testid="replay-playback-bar"
            sx={{ py: 1, flexWrap: 'wrap', rowGap: 1 }}
          >
            <Button
              size="small"
              variant="contained"
              onClick={playback.playing ? playback.pause : playback.play}
              aria-label={
                playback.playing ? 'Pause 3D replay' : 'Play 3D replay'
              }
            >
              {playback.playing ? 'Pause' : 'Play'}
            </Button>
            <Slider
              size="small"
              min={0}
              max={lapDuration}
              step={0.05}
              value={playback.time}
              onChange={(_, value) => playback.seek(value as number)}
              aria-label="3D replay position"
              sx={{ flex: 1, minWidth: 200 }}
            />
            <Typography
              variant="caption"
              sx={{ fontVariantNumeric: 'tabular-nums', minWidth: 90 }}
            >
              {`${formatLapTime(playback.time)} / ${formatLapTime(lapDuration)}`}
            </Typography>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={playback.rate}
              onChange={(_, value: number | null) =>
                value && playback.setRate(value)
              }
              aria-label="3D replay speed"
            >
              {PLAYBACK_RATES.map((rate) => (
                <ToggleButton key={rate} value={rate}>
                  {`${rate}×`}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Stack>
          <TelemetryChartStack
            primary={primaryData}
            reference={referenceData}
            axis="distance"
            panels={STRIP_PANELS}
            domain={axisExtent(primaryData, 'distance')}
            onDomainChange={() => undefined}
            cursorIndex={cursorIndex}
            onCursorIndex={onCursorIndex}
          />
        </>
      ) : null}
    </Paper>
  );
};
