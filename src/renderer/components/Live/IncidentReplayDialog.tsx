import React, { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Dialog,
  IconButton,
  Slider,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import HistoryIcon from '@mui/icons-material/History';
import { PLAYBACK_RATES, useLapPlayback } from '../../hooks/useLapPlayback';
import {
  CAR_COLOURS,
  SceneCar,
  carAt,
  closestApproach,
  closingSpeed,
  separation,
  timeRange,
} from '../../utils/incidentScene';
import { Vec3 } from '../../utils/track3d';
import { SteeringWheel } from '../Common/SteeringWheel';
import { WheelSkinPicker } from '../Common/WheelSkinPicker';
import { CameraMode, IncidentScene3D } from './IncidentScene3D';
import {
  LiveIncident,
  LiveIncidentTrace,
  liveClassificationLabel,
} from './liveFixtures';

/** One step of the frame-by-frame buttons and arrow keys, in seconds. */
export const STEP_SECONDS = 0.1;

/** Steering input -1..1 turned into degrees on the on-screen wheel. */
const WHEEL_DEGREES = 180;

const NO_RATE = [0.1, ...PLAYBACK_RATES.filter((rate) => rate !== 0.25)];

const signed = (seconds: number): string =>
  `${seconds >= 0 ? '+' : '−'}${Math.abs(seconds).toFixed(2)} s`;

export const sceneCarsFor = (
  incident: LiveIncident,
  traces: LiveIncidentTrace[],
): SceneCar[] =>
  traces.map((trace, index) => {
    const driver = incident.drivers.find(
      (party) => party.steamId === trace.steamId,
    );
    return {
      key: trace.steamId,
      label: driver ? `#${driver.carNumber}` : trace.displayName,
      colour: CAR_COLOURS[index % CAR_COLOURS.length],
      frames: trace.frames,
    };
  });

interface Bar {
  label: string;
  value: number;
  colour: string;
}

const MeterBar: React.FC<Bar> = ({ label, value, colour }) => (
  <Box
    role="meter"
    aria-label={label}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={Math.round(Math.min(1, Math.max(0, value)) * 100)}
    sx={{
      height: 8,
      borderRadius: 4,
      backgroundColor: 'action.hover',
      overflow: 'hidden',
      flex: 1,
    }}
  >
    <Box
      sx={{
        height: '100%',
        width: `${Math.min(1, Math.max(0, value)) * 100}%`,
        backgroundColor: colour,
      }}
    />
  </Box>
);

interface TimelineProps {
  cars: SceneCar[];
  range: { from: number; to: number };
  time: number;
  onSeek: (time: number) => void;
}

/**
 * Each car's speed across the whole captured window, with the playhead and the
 * contact marked. Click to jump; it is the quickest way to find "the moment
 * just before".
 */
const Timeline: React.FC<TimelineProps> = ({ cars, range, time, onSeek }) => {
  const width = 1000;
  const height = 64;
  const span = range.to - range.from || 1;
  const x = (t: number) => ((t - range.from) / span) * width;
  const top = Math.max(
    1,
    ...cars.flatMap((car) => car.frames.map((frame) => frame.speed)),
  );

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height={height}
      preserveAspectRatio="none"
      data-testid="incident-timeline"
      aria-label="Speed through the incident"
      style={{ display: 'block', cursor: 'pointer' }}
      onClick={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        if (box.width > 0) {
          onSeek(range.from + ((event.clientX - box.left) / box.width) * span);
        }
      }}
    >
      {cars.map((car) => (
        <polyline
          key={car.key}
          fill="none"
          stroke={car.colour}
          strokeWidth={2}
          points={car.frames
            .map(
              (frame) =>
                `${x(frame.t).toFixed(1)},${(height - 4 - (frame.speed / top) * (height - 8)).toFixed(1)}`,
            )
            .join(' ')}
        />
      ))}
      {range.from <= 0 && range.to >= 0 ? (
        <line
          data-testid="timeline-contact"
          x1={x(0)}
          x2={x(0)}
          y1={0}
          y2={height}
          stroke="#EF5350"
          strokeWidth={2}
          strokeDasharray="4 3"
        />
      ) : null}
      <line
        data-testid="timeline-playhead"
        x1={x(time)}
        x2={x(time)}
        y1={0}
        y2={height}
        stroke="#FFFFFF"
        strokeWidth={2}
      />
    </svg>
  );
};

interface IncidentReplayDialogProps {
  open: boolean;
  incident: LiveIncident | undefined;
  traces: LiveIncidentTrace[] | undefined;
  loading: boolean;
  track: Vec3[];
  onClose: () => void;
  /** Rewind the game itself to this incident; absent when it cannot. */
  onRewatch?: () => void;
}

/**
 * An incident in 3D, with a timeline to scrub through it.
 *
 * Built from the window the app captured around the contact — each involved
 * car's position, speed and inputs a few seconds either side — so it needs
 * neither the game's replay nor the game's camera. Play it at any speed, step a
 * tenth of a second at a time, jump to the contact, and watch from above, from
 * a free camera, or following or chasing either car.
 */
export const IncidentReplayDialog: React.FC<IncidentReplayDialogProps> = ({
  open,
  incident,
  traces,
  loading,
  track,
  onClose,
  onRewatch,
}) => {
  const cars = useMemo(
    () => (incident && traces ? sceneCarsFor(incident, traces) : []),
    [incident, traces],
  );
  const range = useMemo(() => timeRange(cars), [cars]);
  const duration = range.to - range.from;
  const playback = useLapPlayback(duration);
  const { seek } = playback;
  const time = range.from + playback.time;

  const [mode, setMode] = useState<CameraMode>('free');
  const [followIndex, setFollowIndex] = useState(0);

  // Open on the contact, which is what anyone opening this wants to see.
  useEffect(() => {
    if (duration > 0) {
      seek(-range.from);
    }
  }, [seek, range.from, duration]);

  const step = (direction: 1 | -1) =>
    seek(playback.time + direction * STEP_SECONDS);
  const toContact = () => seek(-range.from);

  const approach =
    cars.length > 1
      ? closestApproach(cars[0].frames, cars[1].frames, range)
      : null;
  const closing =
    cars.length > 1 ? closingSpeed(cars[0].frames, cars[1].frames, time) : null;
  const firstNow = cars[0] ? carAt(cars[0].frames, time) : null;
  const secondNow = cars[1] ? carAt(cars[1].frames, time) : null;
  const gap = firstNow && secondNow ? separation(firstNow, secondNow) : null;

  return (
    <Dialog
      fullScreen
      open={open}
      onClose={onClose}
      aria-label="3D incident replay"
      onKeyDown={(event) => {
        if (event.target instanceof HTMLInputElement) {
          return;
        }
        if (event.key === ' ') {
          event.preventDefault();
          if (playback.playing) {
            playback.pause();
          } else {
            playback.play();
          }
        } else if (event.key === 'ArrowLeft') {
          step(-1);
        } else if (event.key === 'ArrowRight') {
          step(1);
        }
      }}
    >
      <Box
        data-testid="incident-replay"
        sx={{
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          p: 1.5,
          gap: 1,
        }}
      >
        <Stack direction="row" spacing={1.5} alignItems="center">
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            3D incident replay
          </Typography>
          {incident ? (
            <>
              <Typography variant="body2" color="text.secondary">
                {`${incident.timestampLabel} · ${incident.lapLabel}`}
              </Typography>
              <Chip
                size="small"
                variant="outlined"
                label={liveClassificationLabel[incident.classification]}
              />
              {incident.evidence.trackPositionLabel ? (
                <Typography variant="body2" color="text.secondary">
                  {incident.evidence.trackPositionLabel}
                </Typography>
              ) : null}
            </>
          ) : null}
          <Box sx={{ flex: 1 }} />
          {onRewatch ? (
            <Button
              size="small"
              startIcon={<HistoryIcon />}
              onClick={onRewatch}
            >
              Rewatch in game
            </Button>
          ) : null}
          <IconButton aria-label="Close 3D replay" onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </Stack>

        {cars.length === 0 || duration <= 0 ? (
          <Box
            sx={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Typography color="text.secondary" data-testid="incident-empty">
              {loading
                ? 'Loading the captured window…'
                : 'No captured window for this incident. Only car-to-car contact gets one.'}
            </Typography>
          </Box>
        ) : (
          <>
            <Box
              sx={{
                flex: 1,
                minHeight: 0,
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', lg: '1fr 300px' },
                gap: 1.5,
              }}
            >
              <IncidentScene3D
                cars={cars}
                time={time}
                track={track}
                mode={mode}
                followIndex={followIndex}
              />
              <Stack spacing={1.5} sx={{ overflowY: 'auto' }}>
                {cars.map((car) => {
                  const now = carAt(car.frames, time);
                  return (
                    <Box
                      key={car.key}
                      data-testid={`incident-car-${car.key}`}
                      sx={{
                        p: 1.25,
                        borderRadius: 1.5,
                        border: '1px solid',
                        borderColor: 'divider',
                        borderLeft: `4px solid ${car.colour}`,
                      }}
                    >
                      <Stack
                        direction="row"
                        spacing={1}
                        alignItems="center"
                        justifyContent="space-between"
                      >
                        <Box>
                          <Typography variant="subtitle2">
                            {car.label}
                          </Typography>
                          <Typography
                            variant="h6"
                            data-testid={`incident-speed-${car.key}`}
                            sx={{ fontVariantNumeric: 'tabular-nums' }}
                          >
                            {now ? `${Math.round(now.speed * 3.6)} km/h` : '—'}
                          </Typography>
                        </Box>
                        <SteeringWheel
                          angle={(now?.steering ?? 0) * WHEEL_DEGREES}
                          size={52}
                          testId={`incident-wheel-${car.key}`}
                        />
                      </Stack>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Typography variant="caption" sx={{ width: 54 }}>
                          Throttle
                        </Typography>
                        <MeterBar
                          label={`${car.label} throttle`}
                          value={now?.throttle ?? 0}
                          colour="#66BB6A"
                        />
                      </Stack>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Typography variant="caption" sx={{ width: 54 }}>
                          Brake
                        </Typography>
                        <MeterBar
                          label={`${car.label} brake`}
                          value={now?.brake ?? 0}
                          colour="#EF5350"
                        />
                      </Stack>
                    </Box>
                  );
                })}
                <Box
                  data-testid="incident-summary"
                  sx={{
                    p: 1.25,
                    borderRadius: 1.5,
                    border: '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  <Typography variant="caption" color="text.secondary">
                    Between the cars
                  </Typography>
                  <Typography data-testid="incident-gap">
                    {gap !== null ? `${gap.toFixed(1)} m apart` : '—'}
                  </Typography>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    data-testid="incident-closing"
                  >
                    {closing === null
                      ? ''
                      : closing >= 0
                        ? `Closing at ${(closing * 3.6).toFixed(0)} km/h`
                        : `Drawing apart at ${(-closing * 3.6).toFixed(0)} km/h`}
                  </Typography>
                  {approach ? (
                    <Typography
                      variant="body2"
                      color="text.secondary"
                      data-testid="incident-closest"
                    >
                      {`Closest ${approach.distance.toFixed(1)} m at ${signed(approach.t)}`}
                    </Typography>
                  ) : null}
                </Box>
                <WheelSkinPicker />
              </Stack>
            </Box>

            <Timeline
              cars={cars}
              range={range}
              time={time}
              onSeek={(t) => seek(t - range.from)}
            />

            <Stack
              direction="row"
              spacing={1.5}
              alignItems="center"
              data-testid="incident-controls"
              sx={{ flexWrap: 'wrap', rowGap: 1 }}
            >
              <Button
                size="small"
                variant="contained"
                onClick={playback.playing ? playback.pause : playback.play}
                aria-label={
                  playback.playing ? 'Pause incident' : 'Play incident'
                }
              >
                {playback.playing ? 'Pause' : 'Play'}
              </Button>
              <Button
                size="small"
                onClick={() => step(-1)}
                aria-label="Back one step"
              >
                ◀ 0.1 s
              </Button>
              <Button
                size="small"
                onClick={() => step(1)}
                aria-label="Forward one step"
              >
                0.1 s ▶
              </Button>
              <Button size="small" color="error" onClick={toContact}>
                Contact
              </Button>
              <Slider
                size="small"
                min={range.from}
                max={range.to}
                step={0.02}
                value={time}
                onChange={(_, value) => seek((value as number) - range.from)}
                marks={[{ value: 0, label: 'Contact' }]}
                aria-label="Incident timeline"
                sx={{ flex: 1, minWidth: 220, mx: 2 }}
              />
              <Typography
                variant="body2"
                data-testid="incident-time"
                sx={{ fontVariantNumeric: 'tabular-nums', minWidth: 72 }}
              >
                {signed(time)}
              </Typography>
              <ToggleButtonGroup
                size="small"
                exclusive
                value={playback.rate}
                onChange={(_, value: number | null) =>
                  value && playback.setRate(value)
                }
                aria-label="Replay speed"
              >
                {NO_RATE.map((rate) => (
                  <ToggleButton key={rate} value={rate}>
                    {`${rate}×`}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
              <ToggleButtonGroup
                size="small"
                exclusive
                value={mode}
                onChange={(_, value: CameraMode | null) =>
                  value && setMode(value)
                }
                aria-label="Camera"
              >
                <ToggleButton value="free">Free</ToggleButton>
                <ToggleButton value="top">Top</ToggleButton>
                <ToggleButton value="follow">Follow</ToggleButton>
                <ToggleButton value="chase">Chase</ToggleButton>
              </ToggleButtonGroup>
              {mode === 'follow' || mode === 'chase' ? (
                <ToggleButtonGroup
                  size="small"
                  exclusive
                  value={followIndex}
                  onChange={(_, value: number | null) =>
                    value !== null && setFollowIndex(value)
                  }
                  aria-label="Car to follow"
                >
                  {cars.map((car, index) => (
                    <ToggleButton key={car.key} value={index}>
                      {car.label}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              ) : null}
            </Stack>
          </>
        )}
      </Box>
    </Dialog>
  );
};
