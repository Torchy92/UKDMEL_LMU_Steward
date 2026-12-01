import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box,
  Paper,
  Slider,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { useDriverTelemetry } from '../../hooks/useDriverTelemetry';
import {
  mergeLiveCarPositions,
  useLiveCarPositions,
} from '../../hooks/useLiveCarPositions';
import { useLiveSession } from '../../providers/LiveSessionContext';
import { getCarClassBadgeColor } from '../../components/CarClassBadge/CarClassBadge';
import { CarBadge } from '../../components/Common/CarBadge';
import { CameraMode } from '../../components/Live/IncidentScene3D';
import { Live3DScene } from '../../components/Live/Live3DScene';
import { LiveHud } from '../../components/Live/LiveHud';
import { resolvePaletteColor } from '../../components/Live/LiveTrackMap';
import {
  TrailPoint,
  extendTrail,
  groundedTrack,
  placeField,
} from '../../utils/liveScene';

/** Tyre temperatures, as the live panel shows them, colour-coded. */
const TYRE_NAMES = ['FL', 'FR', 'RL', 'RR'] as const;

const tyreColour = (celsius: number): string => {
  if (celsius < 60) {
    return '#4FC3F7';
  }
  if (celsius > 110) {
    return '#EF5350';
  }
  return '#66BB6A';
};

/**
 * `/live/3d` — the live field as a moving 3D map.
 *
 * Every car the game gives a position for is on the circuit at its real height,
 * drawn as a ghost; the car in focus — the one the camera is on in the game — is
 * solid, with its telemetry on it and over it, and a trail behind it coloured
 * by throttle and brake. Nothing here is a recording: it is the session as it is
 * now, and it follows whoever is in focus.
 */
export const Live3D: React.FC = () => {
  const theme = useTheme();
  const {
    standings,
    trackMap,
    focusedSlotId,
    liveIndicator,
    useFixtures,
    onFocusCar,
  } = useLiveSession();

  const live = !useFixtures && liveIndicator.state === 'live';
  const carPositions = useLiveCarPositions(live);
  const positioned = useMemo(
    () => mergeLiveCarPositions(standings, carPositions),
    [carPositions, standings],
  );

  const track = useMemo(
    () => groundedTrack(trackMap.points),
    [trackMap.points],
  );
  const field = useMemo(
    () => placeField(positioned.standings, trackMap.points),
    [positioned.standings, trackMap.points],
  );

  const focused = field.find((car) => car.slotId === focusedSlotId);
  const standing = positioned.standings.find(
    (entry) => entry.slotId !== undefined && entry.slotId === focusedSlotId,
  );
  const telemetry = useDriverTelemetry(focused?.slotId, live);
  const { latest } = telemetry;

  const [mode, setMode] = useState<CameraMode>('follow');
  const [exaggeration, setExaggeration] = useState(3);
  const [trail, setTrail] = useState<TrailPoint[]>([]);

  // A different car starts a fresh trail.
  useEffect(() => {
    setTrail([]);
  }, [focusedSlotId]);

  const focusX = focused?.state.x;
  const focusY = focused?.state.y;
  const focusZ = focused?.state.z;
  const throttle = latest?.throttle ?? 0;
  const brake = latest?.brake ?? 0;
  useEffect(() => {
    if (focusX === undefined || focusY === undefined || focusZ === undefined) {
      return;
    }
    setTrail((previous) =>
      extendTrail(previous, {
        x: focusX,
        y: focusY,
        z: focusZ,
        throttle,
        brake,
      }),
    );
  }, [focusX, focusY, focusZ, throttle, brake]);

  const colourFor = useCallback(
    (carClass: string) =>
      resolvePaletteColor(theme, getCarClassBadgeColor(carClass)),
    [theme],
  );

  const focusReadout = latest
    ? { speedKph: latest.speedKph, gear: latest.gear }
    : undefined;

  let message: string | undefined;
  if (trackMap.state === 'idle') {
    message = 'No live session.';
  } else if (trackMap.state === 'error') {
    message = trackMap.error ?? 'The game did not return a track map.';
  } else if (trackMap.state === 'waiting' || track.length === 0) {
    message = 'Waiting for the game to publish the track geometry…';
  }

  return (
    <Paper
      variant="outlined"
      component="section"
      aria-label="Live 3D map"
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
        direction="row"
        spacing={2}
        alignItems="center"
        sx={{
          px: 2,
          py: 1,
          borderBottom: '1px solid',
          borderColor: 'divider',
          flexWrap: 'wrap',
          rowGap: 1,
        }}
      >
        <Typography variant="subtitle2" fontWeight={700}>
          Live 3D
        </Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={mode}
          onChange={(_, value: CameraMode | null) => value && setMode(value)}
          aria-label="Camera"
          sx={{ '& .MuiToggleButton-root': { py: 0, px: 1, fontSize: 12 } }}
        >
          <ToggleButton value="follow">Follow</ToggleButton>
          <ToggleButton value="chase">Chase</ToggleButton>
          <ToggleButton value="top">Top</ToggleButton>
          <ToggleButton value="free">Circuit</ToggleButton>
        </ToggleButtonGroup>
        <Typography variant="caption" sx={{ whiteSpace: 'nowrap' }}>
          Height ×{exaggeration}
        </Typography>
        <Slider
          size="small"
          min={1}
          max={10}
          step={1}
          value={exaggeration}
          onChange={(_, value) => setExaggeration(value as number)}
          aria-label="Height exaggeration"
          sx={{ maxWidth: 160 }}
        />
        <Box sx={{ flex: 1 }} />
        <Typography variant="caption" color="text.secondary">
          {field.length} cars placed · drag to turn · wheel to zoom · click a
          car to focus it
        </Typography>
      </Stack>

      <Box sx={{ position: 'relative', flex: 1, minHeight: 0 }}>
        {message ? (
          <Stack
            alignItems="center"
            justifyContent="center"
            sx={{ height: '100%', px: 3 }}
          >
            <Typography
              variant="body2"
              color="text.secondary"
              textAlign="center"
              data-testid="live-3d-message"
            >
              {message}
            </Typography>
          </Stack>
        ) : (
          <Live3DScene
            track={track}
            field={field}
            focusedSlotId={focused?.slotId}
            focusReadout={focusReadout}
            trail={trail}
            mode={mode}
            exaggeration={exaggeration}
            colourFor={colourFor}
            onPick={onFocusCar}
          >
            {focused && standing ? (
              <Box
                data-testid="live-3d-hud"
                sx={{
                  position: 'absolute',
                  left: 12,
                  bottom: 12,
                  width: 'min(460px, calc(100% - 24px))',
                  pointerEvents: 'auto',
                  borderRadius: 2,
                  p: 1.25,
                  backgroundColor: 'rgba(8, 14, 20, 0.78)',
                  border: '1px solid',
                  borderColor: 'divider',
                  backdropFilter: 'blur(4px)',
                }}
              >
                <Stack
                  direction="row"
                  spacing={1}
                  alignItems="center"
                  sx={{ mb: 1 }}
                >
                  <CarBadge brand={standing.carBrand} size={20} />
                  <Typography variant="body2" color="text.secondary">
                    #{standing.carNumber}
                  </Typography>
                  <Typography variant="body2" fontWeight={700} noWrap>
                    {standing.displayName}
                  </Typography>
                  <Box sx={{ flex: 1 }} />
                  <Typography variant="caption" color="text.secondary">
                    P{standing.position}
                    {telemetry.status === 'streaming' ? ' · live' : ''}
                  </Typography>
                </Stack>
                {latest ? (
                  <>
                    <LiveHud sample={latest} />
                    <Stack
                      direction="row"
                      spacing={1.5}
                      data-testid="live-3d-tyres"
                      sx={{ flexWrap: 'wrap' }}
                    >
                      {TYRE_NAMES.map((name, index) => {
                        const centre = latest.tyreTempsC[index][1];
                        return (
                          <Typography
                            key={name}
                            variant="caption"
                            sx={{
                              color: tyreColour(centre),
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {`${name} ${centre.toFixed(0)}°`}
                          </Typography>
                        );
                      })}
                      <Typography variant="caption" color="text.secondary">
                        {`Fuel ${latest.fuel.toFixed(1)} L`}
                      </Typography>
                    </Stack>
                  </>
                ) : (
                  <Typography variant="caption" color="text.secondary">
                    {live
                      ? 'Waiting for this car’s telemetry…'
                      : 'Telemetry streams while a session is live.'}
                  </Typography>
                )}
              </Box>
            ) : (
              <Box
                data-testid="live-3d-hint"
                sx={{
                  position: 'absolute',
                  left: 12,
                  bottom: 12,
                  px: 1.5,
                  py: 1,
                  borderRadius: 2,
                  backgroundColor: 'rgba(8, 14, 20, 0.78)',
                }}
              >
                <Typography variant="body2" color="text.secondary">
                  Click a car, here or in the timing table, to put the camera
                  and its telemetry on it.
                </Typography>
              </Box>
            )}
          </Live3DScene>
        )}
      </Box>
    </Paper>
  );
};
