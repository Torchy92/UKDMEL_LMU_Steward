import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Slider,
  Stack,
  Tab,
  Tabs,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import {
  TelemetryLapData,
  TelemetryLapSummary,
  TelemetrySessionDetail,
  TelemetrySessionSummary,
} from '@/shared/telemetryLab';
import { useLocation, useNavigate } from 'react-router-dom';
import { TelemetryChartStack } from '../components/Telemetry/TelemetryChartStack';
import {
  MapColouring,
  TelemetryTrackMap,
} from '../components/Telemetry/TelemetryTrackMap';
import { Loadable, lapKey, useTelemetryLab } from '../hooks/useTelemetryLab';
import {
  Domain,
  TelemetryAxis,
  axisExtent,
  formatDelta,
  formatLapTime,
  nearestIndex,
  zoomDomain,
  panDomain,
} from '../utils/telemetryMath';
import { TELEMETRY_PANELS } from '../utils/telemetryPanels';
import { SteeringWheel } from '../components/Common/SteeringWheel';
import { WheelSkinPicker } from '../components/Common/WheelSkinPicker';
import { ThreeDReplay } from '../components/Telemetry/ThreeDReplay';
import { PLAYBACK_RATES, useLapPlayback } from '../hooks/useLapPlayback';

interface LapChoice {
  id: string;
  lap: number;
}

export const sessionLabel = (session: TelemetrySessionSummary): string => {
  const [date = '', time = ''] = (session.startedAt ?? '').split('T');
  return `${date} ${time.slice(0, 5)} · ${session.track} · ${session.sessionCode}`;
};

const readyData = <T,>(loadable: Loadable<T> | undefined): T | undefined =>
  loadable?.status === 'ready' ? loadable.data : undefined;

/** The lap a stint is best studied from: its fastest, else its first full lap. */
export const defaultLap = (
  detail: TelemetrySessionDetail,
): TelemetryLapSummary | undefined =>
  detail.laps.find(
    (lap) => lap.lapTime !== null && lap.lapTime === detail.bestLap,
  ) ??
  detail.laps.find((lap) => lap.complete) ??
  detail.laps[0];

interface LapTableProps {
  detail: TelemetrySessionDetail;
  primary: LapChoice | null;
  reference: LapChoice | null;
  onPrimary: (lap: number) => void;
  onReference: (lap: number | null) => void;
}

const LapTable: React.FC<LapTableProps> = ({
  detail,
  primary,
  reference,
  onPrimary,
  onReference,
}) => (
  <Box
    sx={{ maxHeight: 320, overflowY: 'auto' }}
    data-testid="telemetry-lap-table"
  >
    {detail.laps.map((lap) => {
      const isPrimary = primary?.id === detail.id && primary.lap === lap.lap;
      const isReference =
        reference?.id === detail.id && reference.lap === lap.lap;
      const isBest = lap.lapTime !== null && lap.lapTime === detail.bestLap;
      const usable = lap.complete || lap.lapTime !== null;
      return (
        <Box
          key={lap.lap}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            px: 1,
            py: 0.25,
            borderRadius: 1,
            backgroundColor: isPrimary ? 'action.selected' : undefined,
          }}
        >
          <Typography variant="body2" sx={{ width: 34 }}>
            {`L${lap.lap}`}
          </Typography>
          <Typography
            variant="body2"
            sx={{
              flexGrow: 1,
              fontVariantNumeric: 'tabular-nums',
              fontWeight: isBest ? 700 : 400,
              color: isBest ? 'success.main' : 'text.primary',
            }}
          >
            {lap.lapTime !== null
              ? formatLapTime(lap.lapTime)
              : lap.pit
                ? 'pit lap'
                : 'incomplete'}
          </Typography>
          <Button
            size="small"
            variant={isPrimary ? 'contained' : 'text'}
            disabled={!usable}
            onClick={() => onPrimary(lap.lap)}
            aria-label={`Analyse lap ${lap.lap}`}
          >
            View
          </Button>
          <Button
            size="small"
            color="warning"
            variant={isReference ? 'contained' : 'text'}
            disabled={!usable}
            onClick={() => onReference(isReference ? null : lap.lap)}
            aria-label={`Use lap ${lap.lap} as reference`}
          >
            Ref
          </Button>
        </Box>
      );
    })}
  </Box>
);

export const TelemetryLabView: React.FC = () => {
  const { sessions, details, laps, refresh, loadSession, loadLap } =
    useTelemetryLab();

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [referenceSessionId, setReferenceSessionId] = useState<string | null>(
    null,
  );
  const [primary, setPrimary] = useState<LapChoice | null>(null);
  const [reference, setReference] = useState<LapChoice | null>(null);
  const [axis, setAxis] = useState<TelemetryAxis>('distance');
  const [zoom, setZoom] = useState<Domain | null>(null);
  const [cursorIndex, setCursorIndex] = useState<number | null>(null);
  const [colouring, setColouring] = useState<MapColouring>('inputs');
  const navigate = useNavigate();
  const view3D = useLocation().pathname.endsWith('/3d');
  const [enabled, setEnabled] = useState<Set<string>>(
    () =>
      new Set(
        TELEMETRY_PANELS.filter((panel) => panel.defaultOn).map(
          (panel) => panel.id,
        ),
      ),
  );

  const sessionList = readyData(sessions);

  // Open on the newest stint.
  useEffect(() => {
    if (sessionId === null && sessionList && sessionList.length > 0) {
      setSessionId(sessionList[0].id);
    }
  }, [sessionId, sessionList]);

  useEffect(() => {
    if (sessionId) {
      loadSession(sessionId);
    }
  }, [sessionId, loadSession]);

  useEffect(() => {
    if (referenceSessionId) {
      loadSession(referenceSessionId);
    }
  }, [referenceSessionId, loadSession]);

  const detail = sessionId ? readyData(details[sessionId]) : undefined;
  const referenceDetail = referenceSessionId
    ? readyData(details[referenceSessionId])
    : undefined;

  // Open on the stint's best lap.
  useEffect(() => {
    if (detail && primary?.id !== detail.id) {
      const lap = defaultLap(detail);
      setPrimary(lap ? { id: detail.id, lap: lap.lap } : null);
    }
  }, [detail, primary]);

  useEffect(() => {
    if (primary) {
      loadLap(primary.id, primary.lap);
    }
  }, [primary, loadLap]);

  useEffect(() => {
    if (reference) {
      loadLap(reference.id, reference.lap);
    }
  }, [reference, loadLap]);

  // A new lap or axis starts at the whole lap again, with no stale cursor.
  useEffect(() => {
    setZoom(null);
    setCursorIndex(null);
  }, [primary, axis]);

  const primaryData: TelemetryLapData | undefined = primary
    ? readyData(laps[lapKey(primary.id, primary.lap)])
    : undefined;
  const referenceData: TelemetryLapData | undefined = reference
    ? readyData(laps[lapKey(reference.id, reference.lap)])
    : undefined;
  const primaryState = primary
    ? laps[lapKey(primary.id, primary.lap)]
    : undefined;

  const extent = useMemo(
    () => (primaryData ? axisExtent(primaryData, axis) : { from: 0, to: 1 }),
    [primaryData, axis],
  );
  const domain = zoom ?? extent;
  const panels = TELEMETRY_PANELS.filter((panel) => enabled.has(panel.id));

  /*
    Replay. The playhead is the one clock; the cursor on every chart, the car
    on the maps and the ghost all follow it. The ghost is simply wherever the
    reference lap had got to at the same time since its own lap began, which is
    what makes "who is ahead" visible: it pulls away or falls back on the map.
  */
  const lapDuration = primaryData?.time[primaryData.time.length - 1] ?? 0;
  const playback = useLapPlayback(lapDuration);
  const { playing: isPlaying, time: playTime } = playback;
  useEffect(() => {
    if (isPlaying && primaryData) {
      setCursorIndex(nearestIndex(primaryData.time, playTime));
    }
  }, [isPlaying, playTime, primaryData]);

  const carIndex = cursorIndex ?? 0;
  const ghostIndex =
    referenceData && primaryData
      ? nearestIndex(referenceData.time, primaryData.time[carIndex] ?? 0)
      : null;
  const wheelAngle = primaryData?.channels.wheelAngle?.[carIndex] ?? 0;

  const minimumSpan = axis === 'distance' ? 40 : 2;
  const zoomBy = (factor: number) =>
    setZoom(
      zoomDomain(
        domain,
        (domain.from + domain.to) / 2,
        factor,
        extent,
        minimumSpan,
      ),
    );
  const pan = (share: number) =>
    setZoom(panDomain(domain, (domain.to - domain.from) * share, extent));

  const gap =
    primaryData?.lapTime != null && referenceData?.lapTime != null
      ? primaryData.lapTime - referenceData.lapTime
      : null;

  const togglePanel = (id: string) =>
    setEnabled((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });

  if (sessions.status === 'loading') {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 6 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (sessions.status === 'error') {
    return (
      <Alert severity="warning" sx={{ m: 2 }}>
        {sessions.message}
      </Alert>
    );
  }

  if (!sessionList || sessionList.length === 0) {
    return (
      <Alert severity="info" sx={{ m: 2 }}>
        No logged telemetry yet. Le Mans Ultimate writes a file to its LOG
        folder every time you drive; once there is one it will show here.
      </Alert>
    );
  }

  return (
    <Box sx={{ px: 1 }} data-testid="telemetry-lab">
      <Stack
        direction="row"
        spacing={2}
        alignItems="center"
        sx={{ mb: 1.5, flexWrap: 'wrap', rowGap: 1 }}
      >
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          Telemetry
        </Typography>
        <FormControl size="small" sx={{ minWidth: 340 }}>
          <InputLabel id="telemetry-session-label">Session</InputLabel>
          <Select
            labelId="telemetry-session-label"
            label="Session"
            value={sessionId ?? ''}
            onChange={(event) => {
              setSessionId(event.target.value);
              setPrimary(null);
              setReference(null);
            }}
          >
            {sessionList.map((session) => (
              <MenuItem key={session.id} value={session.id}>
                {sessionLabel(session)}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <Button size="small" onClick={refresh}>
          Rescan
        </Button>
        <Typography variant="caption" color="text.secondary">
          From the game’s own LOG folder. Drag across a chart to zoom.
        </Typography>
      </Stack>

      <Tabs
        value={view3D ? '3d' : 'analysis'}
        onChange={(_, value: string) =>
          navigate(value === '3d' ? '/telemetry/3d' : '/telemetry')
        }
        sx={{ mb: 1.5, minHeight: 36 }}
        aria-label="Telemetry views"
      >
        <Tab value="analysis" label="Analysis" sx={{ minHeight: 36, py: 0 }} />
        <Tab
          value="3d"
          label="3D replay & ghost"
          sx={{ minHeight: 36, py: 0 }}
        />
      </Tabs>

      {view3D ? (
        <ThreeDReplay
          detail={detail}
          primary={primary}
          reference={reference}
          primaryData={primaryData}
          referenceData={referenceData}
          onPrimary={(lap) => detail && setPrimary({ id: detail.id, lap })}
          onReference={setReference}
          colouring={colouring}
          onColouring={setColouring}
          playback={playback}
          lapDuration={lapDuration}
          carIndex={carIndex}
          ghostIndex={ghostIndex}
          wheelAngle={wheelAngle}
          cursorIndex={cursorIndex}
          onCursorIndex={setCursorIndex}
          gap={gap}
        />
      ) : (
        <Box
          data-testid="telemetry-lab-grid"
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', lg: '320px 1fr' },
            gap: 2,
            alignItems: 'start',
          }}
        >
          <Stack spacing={2}>
            <Paper variant="outlined" sx={{ p: 1 }}>
              <Typography variant="subtitle2" sx={{ px: 1, pb: 0.5 }}>
                Laps
              </Typography>
              {detail ? (
                <LapTable
                  detail={detail}
                  primary={primary}
                  reference={reference}
                  onPrimary={(lap) => setPrimary({ id: detail.id, lap })}
                  onReference={(lap) =>
                    setReference(lap === null ? null : { id: detail.id, lap })
                  }
                />
              ) : (
                <Box sx={{ p: 2 }}>
                  {sessionId && details[sessionId]?.status === 'error' ? (
                    <Typography variant="body2" color="error">
                      That file could not be read.
                    </Typography>
                  ) : (
                    <CircularProgress size={20} />
                  )}
                </Box>
              )}
              {detail?.bestLap != null ? (
                <Button
                  size="small"
                  sx={{ mt: 0.5 }}
                  onClick={() => {
                    const best = detail.laps.find(
                      (lap) => lap.lapTime === detail.bestLap,
                    );
                    if (best) {
                      setReference({ id: detail.id, lap: best.lap });
                    }
                  }}
                >
                  Compare with best lap
                </Button>
              ) : null}
            </Paper>

            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Typography variant="subtitle2" sx={{ pb: 1 }}>
                Reference from another session
              </Typography>
              <FormControl size="small" fullWidth>
                <InputLabel id="telemetry-ref-session-label">
                  Session
                </InputLabel>
                <Select
                  labelId="telemetry-ref-session-label"
                  label="Session"
                  value={referenceSessionId ?? ''}
                  onChange={(event) =>
                    setReferenceSessionId(event.target.value || null)
                  }
                >
                  <MenuItem value="">None</MenuItem>
                  {sessionList.map((session) => (
                    <MenuItem key={session.id} value={session.id}>
                      {sessionLabel(session)}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              {referenceDetail ? (
                <Box sx={{ mt: 1 }}>
                  <LapTable
                    detail={referenceDetail}
                    primary={null}
                    reference={reference}
                    onPrimary={() => undefined}
                    onReference={(lap) =>
                      setReference(
                        lap === null ? null : { id: referenceDetail.id, lap },
                      )
                    }
                  />
                </Box>
              ) : null}
            </Paper>

            {primaryData ? (
              <Paper variant="outlined" sx={{ p: 1 }}>
                <Stack
                  direction="row"
                  alignItems="center"
                  justifyContent="space-between"
                  sx={{ px: 1, pb: 0.5 }}
                >
                  <Typography variant="subtitle2">Track map</Typography>
                  <ToggleButtonGroup
                    size="small"
                    exclusive
                    value={colouring}
                    onChange={(_, value: MapColouring | null) =>
                      value && setColouring(value)
                    }
                    aria-label="Map colouring"
                  >
                    <ToggleButton value="inputs">Inputs</ToggleButton>
                    <ToggleButton value="speed">Speed</ToggleButton>
                  </ToggleButtonGroup>
                </Stack>
                <TelemetryTrackMap
                  lap={primaryData}
                  colouring={colouring}
                  cursorIndex={cursorIndex}
                  onCursorIndex={setCursorIndex}
                  reference={referenceData}
                  ghostIndex={referenceData ? ghostIndex : null}
                />
              </Paper>
            ) : null}
          </Stack>

          <Paper variant="outlined" sx={{ p: 1 }}>
            <Stack
              direction="row"
              spacing={1.5}
              alignItems="center"
              sx={{ px: 1, pb: 1, flexWrap: 'wrap', rowGap: 1 }}
            >
              {primaryData ? (
                <Typography variant="subtitle2" data-testid="telemetry-summary">
                  {`Lap ${primaryData.lap} · ${formatLapTime(primaryData.lapTime)}`}
                  {referenceData
                    ? ` vs lap ${referenceData.lap} · ${formatLapTime(referenceData.lapTime)}`
                    : ''}
                  {gap !== null ? ` (${formatDelta(gap)} s)` : ''}
                </Typography>
              ) : null}
              <ToggleButtonGroup
                size="small"
                exclusive
                value={axis}
                onChange={(_, value: TelemetryAxis | null) =>
                  value && setAxis(value)
                }
                aria-label="Horizontal axis"
              >
                <ToggleButton value="distance">Distance</ToggleButton>
                <ToggleButton value="time">Time</ToggleButton>
              </ToggleButtonGroup>
              <Button
                size="small"
                onClick={() => zoomBy(0.5)}
                aria-label="Zoom in"
              >
                Zoom +
              </Button>
              <Button
                size="small"
                onClick={() => zoomBy(2)}
                aria-label="Zoom out"
              >
                Zoom −
              </Button>
              <Button
                size="small"
                onClick={() => pan(-0.5)}
                aria-label="Pan left"
              >
                ◀
              </Button>
              <Button
                size="small"
                onClick={() => pan(0.5)}
                aria-label="Pan right"
              >
                ▶
              </Button>
              <Button
                size="small"
                disabled={zoom === null}
                onClick={() => setZoom(null)}
              >
                Reset zoom
              </Button>
            </Stack>
            <Box
              sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, px: 1, pb: 1 }}
            >
              {TELEMETRY_PANELS.map((panel) => (
                <Chip
                  key={panel.id}
                  size="small"
                  label={panel.label}
                  color={enabled.has(panel.id) ? 'primary' : 'default'}
                  variant={enabled.has(panel.id) ? 'filled' : 'outlined'}
                  onClick={() => togglePanel(panel.id)}
                />
              ))}
            </Box>
            {primaryData ? (
              <>
                <Stack
                  direction="row"
                  spacing={1.5}
                  alignItems="center"
                  data-testid="playback-bar"
                  sx={{ px: 1, pb: 1, flexWrap: 'wrap', rowGap: 1 }}
                >
                  <Button
                    size="small"
                    variant="contained"
                    onClick={playback.playing ? playback.pause : playback.play}
                    aria-label={
                      playback.playing ? 'Pause replay' : 'Play replay'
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
                    aria-label="Replay position"
                    sx={{ flex: 1, minWidth: 160 }}
                  />
                  <Typography
                    variant="caption"
                    data-testid="playback-time"
                    sx={{ fontVariantNumeric: 'tabular-nums', minWidth: 74 }}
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
                    aria-label="Replay speed"
                  >
                    {PLAYBACK_RATES.map((rate) => (
                      <ToggleButton key={rate} value={rate}>
                        {`${rate}×`}
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                  <Button
                    size="small"
                    onClick={() => navigate('/telemetry/3d')}
                    disabled={!primaryData.world}
                  >
                    Open in 3D
                  </Button>
                  <SteeringWheel
                    angle={wheelAngle}
                    size={44}
                    testId="telemetry-wheel"
                  />
                  <WheelSkinPicker />
                </Stack>
                <TelemetryChartStack
                  primary={primaryData}
                  reference={referenceData}
                  axis={axis}
                  panels={panels}
                  domain={domain}
                  onDomainChange={setZoom}
                  cursorIndex={cursorIndex}
                  onCursorIndex={setCursorIndex}
                />
              </>
            ) : (
              <Box sx={{ p: 4, textAlign: 'center' }}>
                {primaryState?.status === 'error' ? (
                  <Typography color="error">{primaryState.message}</Typography>
                ) : primary ? (
                  <CircularProgress />
                ) : (
                  <Typography color="text.secondary">
                    Pick a lap to look at.
                  </Typography>
                )}
              </Box>
            )}
          </Paper>
        </Box>
      )}
    </Box>
  );
};

export default TelemetryLabView;
