import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Chip, Paper, Stack, Tooltip, Typography } from '@mui/material';
import { PopOutId } from '@constants';
import { StatDisplay } from '../Common/StatDisplay';
import { POPOUT_HANDLE_HINT } from '../Common/PopOutCard';
import {
  mergeLiveCarPositions,
  useLiveCarPositions,
} from '../../hooks/useLiveCarPositions';
import { useDriverTelemetry } from '../../hooks/useDriverTelemetry';
import { useLiveSession } from '../../providers/LiveSessionContext';
import { usePopOut } from '../../providers/PopOutContext';
import crest from '../../../../assets/ukdmel-crest.png';
import { LiveCarStateTable } from './LiveCarStateTable';
import { LiveDriverTelemetry } from './LiveDriverTelemetry';
import { LiveHazardLog } from './LiveHazardAlerts';
import { LivePressureMonitor } from './LivePressureMonitor';
import { LiveTimingTable } from './LiveTimingTable';
import { LiveTrackMap } from './LiveTrackMap';
import { FLAG_YELLOW } from './liveFlagColors';

/**
 * The live cards as self-contained modules.
 *
 * Each reads what it needs from the live session itself, so the same component
 * is the card on the page and the whole content of its pop-out window. That is
 * the point of them: a pop-out is not a second implementation that can drift
 * from the card, it is the card.
 */

/** Nothing to show. Never a zero. */
const ABSENT = '—';

export const FlagStatusModule: React.FC = () => {
  const { session, hazards, sectorYellows } = useLiveSession();

  const fullCourse = session.yellowFlagName;
  const fullCourseActive =
    fullCourse !== undefined && fullCourse.toUpperCase() !== 'NONE';

  return (
    <Paper
      variant="outlined"
      component="section"
      aria-label="UKDMEL flag status"
      sx={{ borderColor: 'divider', borderRadius: 2, py: 1.5 }}
    >
      <Stack
        data-popout-handle=""
        title={POPOUT_HANDLE_HINT}
        direction="row"
        alignItems="center"
        spacing={2}
        sx={{ px: 2, pb: 1.5 }}
      >
        <Box
          component="img"
          src={crest}
          alt="UK Defence Masters Esports League"
          sx={{ height: 56, width: 'auto' }}
        />
        <Box>
          <Typography variant="h6" sx={{ lineHeight: 1.2 }}>
            UKDMEL
          </Typography>
          <Typography variant="caption" color="text.secondary">
            UK Defence Masters Esports League
          </Typography>
        </Box>
      </Stack>

      <Stack
        direction="row"
        flexWrap="wrap"
        useFlexGap
        sx={{
          pt: 1.5,
          borderTop: '1px solid',
          borderColor: 'divider',
          rowGap: 1.5,
        }}
      >
        <StatDisplay label="Full course" minWidth={120}>
          <Tooltip title="The game's full-course yellow state, in its own words. Only NONE has been seen, so nothing here interprets the others.">
            <Typography
              variant="h6"
              color={fullCourseActive ? 'warning.main' : 'text.primary'}
            >
              {fullCourse ?? ABSENT}
            </Typography>
          </Tooltip>
        </StatDisplay>

        <StatDisplay label="Sectors" minWidth={190}>
          <Stack direction="row" spacing={0.75} sx={{ pt: 0.5 }}>
            {([1, 2, 3] as const).map((sector) => {
              const yellow = sectorYellows[sector - 1];
              return (
                <Tooltip
                  key={sector}
                  title={
                    yellow
                      ? yellow.source === 'game'
                        ? `The game is flagging sector ${sector}.`
                        : `A car in trouble was detected in sector ${sector}; the game has not flagged it.`
                      : `Sector ${sector} is clear.`
                  }
                >
                  <Chip
                    size="small"
                    label={`S${sector}`}
                    data-testid={`sector-chip-${sector}`}
                    variant={yellow ? 'filled' : 'outlined'}
                    sx={{
                      fontWeight: 700,
                      ...(yellow
                        ? {
                            backgroundColor: FLAG_YELLOW,
                            color: '#0B1218',
                            // The app's inference is outlined in the same
                            // yellow rather than filled, as on the map.
                            ...(yellow.source === 'detected'
                              ? {
                                  backgroundColor: 'transparent',
                                  color: FLAG_YELLOW,
                                  border: `1px dashed ${FLAG_YELLOW}`,
                                }
                              : {}),
                          }
                        : {}),
                    }}
                  />
                </Tooltip>
              );
            })}
          </Stack>
        </StatDisplay>

        <StatDisplay label="Cars in trouble" minWidth={130}>
          <Typography
            variant="h6"
            color={hazards.length > 0 ? 'warning.main' : 'text.primary'}
          >
            {hazards.length}
          </Typography>
        </StatDisplay>

        <StatDisplay label="Red lights" minWidth={110}>
          <Typography variant="h6">{session.numRedLights ?? ABSENT}</Typography>
        </StatDisplay>

        <StatDisplay label="Laps" minWidth={110}>
          <Typography variant="h6">
            {session.lapsCompleted > 0
              ? `${session.lapsCompleted}${
                  session.maxLaps ? ` / ${session.maxLaps}` : ''
                }`
              : ABSENT}
          </Typography>
        </StatDisplay>
      </Stack>
    </Paper>
  );
};

/** The set of slots in trouble, rebuilt only when the hazards change. */
const useHazardSlotIds = (): ReadonlySet<number> => {
  const { hazards } = useLiveSession();
  return useMemo(
    () => new Set(hazards.map((hazard) => hazard.slotId)),
    [hazards],
  );
};

export const TrackMapModule: React.FC = () => {
  const {
    standings,
    classFilter,
    trackMap,
    focusedSlotId,
    liveIndicator,
    useFixtures,
    trackModel,
    sectorBoundaries,
    sectorYellows,
    onFocusCar,
  } = useLiveSession();

  const carPositions = useLiveCarPositions(
    !useFixtures && liveIndicator.state === 'live',
  );
  const positioned = useMemo(
    () => mergeLiveCarPositions(standings, carPositions),
    [carPositions, standings],
  );
  const hazardSlotIds = useHazardSlotIds();

  return (
    <LiveTrackMap
      points={trackMap.points}
      pitPoints={trackMap.pitPoints}
      state={trackMap.state}
      error={trackMap.error}
      visibleStandings={positioned.standings}
      classFilter={classFilter}
      focusedSlotId={focusedSlotId}
      positionsFromFastFeed={positioned.fromFastFeed}
      onFocusCar={onFocusCar}
      trackModel={trackModel}
      trackLength={trackModel.trackLength}
      sectorBoundaries={sectorBoundaries}
      sectorYellows={sectorYellows}
      hazardSlotIds={hazardSlotIds}
      showTurnNumbers
    />
  );
};

export const CarStateModule: React.FC = () => {
  const { session, standings, onFocusCar } = useLiveSession();
  const hazardSlotIds = useHazardSlotIds();

  return (
    <LiveCarStateTable
      standings={standings}
      session={session}
      hazardSlotIds={hazardSlotIds}
      onFocusCar={onFocusCar}
    />
  );
};

export const AlertsModule: React.FC = () => {
  const { hazardLog, trackModel, canDriveCamera, onFocusCar, onRewatchMoment } =
    useLiveSession();

  return (
    <Paper
      variant="outlined"
      component="section"
      aria-label="Alerts"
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
          Alerts
        </Typography>
        <Box sx={{ flex: 1 }} />
        {trackModel.corners.length > 0 ? (
          <Tooltip title="LMU names no corners. Turns are numbered by the app from the shape of the racing line, from the start/finish line. This matches the official numbering at Monza and may differ at other circuits.">
            <Typography variant="caption" color="text.secondary">
              Turns counted by the app
            </Typography>
          </Tooltip>
        ) : null}
      </Stack>

      <Box sx={{ overflowY: 'auto', flex: 1, minHeight: 0 }}>
        <LiveHazardLog
          hazards={hazardLog}
          turnFor={trackModel.turnFor}
          canWatch={canDriveCamera}
          onFocusCar={onFocusCar}
          onRewatch={onRewatchMoment}
        />
      </Box>
    </Paper>
  );
};

/**
 * The car the game's camera is on, which is the car the steward just clicked —
 * every click on a driver, a marker or an alert moves the camera, and the camera
 * is what this follows. So there is no second selection to keep in step: choose a
 * driver anywhere and their telemetry is here.
 */
export const TelemetryModule: React.FC = () => {
  const navigate = useNavigate();
  const { isPopOutWindow } = usePopOut();
  const {
    standings,
    incidents,
    focusedSlotId,
    liveIndicator,
    useFixtures,
    canDriveCamera,
    onSelectIncident,
    onRewatchIncident,
  } = useLiveSession();

  const standing = useMemo(
    () =>
      standings.find(
        (entry) => entry.slotId !== undefined && entry.slotId === focusedSlotId,
      ),
    [focusedSlotId, standings],
  );

  // Off in dev mode, where there are no real cars for the sidecar to stream.
  const telemetry = useDriverTelemetry(
    standing?.slotId,
    !useFixtures && liveIndicator.state === 'live',
  );

  const driverIncidents = useMemo(
    () =>
      standing
        ? incidents.filter((incident) =>
            incident.drivers.some(
              (driver) =>
                driver.steamId === standing.steamId ||
                (driver.slotId !== undefined &&
                  driver.slotId === standing.slotId),
            ),
          )
        : [],
    [incidents, standing],
  );

  return (
    <LiveDriverTelemetry
      standing={standing}
      telemetry={telemetry}
      incidents={driverIncidents}
      canWatch={canDriveCamera}
      onRewatchIncident={onRewatchIncident}
      onOpenIncident={
        isPopOutWindow
          ? undefined
          : (incidentId) => {
              onSelectIncident(incidentId);
              navigate('/live/incidents');
            }
      }
    />
  );
};

export const TimingTableModule: React.FC = () => {
  const { session, standings, classFilter, onFocusCar } = useLiveSession();

  const visibleStandings = useMemo(
    () =>
      classFilter === 'ALL'
        ? standings
        : standings.filter((standing) => standing.carClass === classFilter),
    [classFilter, standings],
  );

  return (
    <LiveTimingTable
      standings={standings}
      visibleStandings={visibleStandings}
      session={session}
      onFocusCar={onFocusCar}
    />
  );
};

export const PressureMonitorModule: React.FC = () => {
  const { battles, standings, classFilter, focusedSlotId, onFocusCar } =
    useLiveSession();

  return (
    <LivePressureMonitor
      battles={battles}
      standings={standings}
      classFilter={classFilter}
      focusedSlotId={focusedSlotId}
      onFocusCar={onFocusCar}
    />
  );
};

/** What each module is called, and what draws it, keyed by pop-out id. */
export const POPOUT_MODULES: Record<
  PopOutId,
  { title: string; Module: React.FC }
> = {
  'track-map': { title: 'Track Map', Module: TrackMapModule },
  'car-state': { title: 'Car State', Module: CarStateModule },
  alerts: { title: 'Alerts', Module: AlertsModule },
  'flag-status': { title: 'UKDMEL Flag Status', Module: FlagStatusModule },
  telemetry: { title: 'Driver Telemetry', Module: TelemetryModule },
  'timing-table': { title: 'Timing', Module: TimingTableModule },
  'pressure-monitor': {
    title: 'Pressure Monitor',
    Module: PressureMonitorModule,
  },
};
