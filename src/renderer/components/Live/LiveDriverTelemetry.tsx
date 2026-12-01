import { useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  Tab,
  Tabs,
  Tooltip,
  Typography,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import HistoryIcon from '@mui/icons-material/History';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { LiveTelemetrySample } from '@types';
import { CarClassBadge } from '../CarClassBadge/CarClassBadge';
import { AiBadge } from '../Common/AiBadge';
import { CarBadge } from '../Common/CarBadge';
import { POPOUT_HANDLE_HINT } from '../Common/PopOutCard';
import { DriverTelemetry } from '../../hooks/useDriverTelemetry';
import { formatEt } from '../../hooks/useLiveSessionData';
import { LiveHud } from './LiveHud';
import { TelemetryTrace } from './TelemetryTrace';
import {
  LiveIncident,
  LiveStanding,
  liveClassificationLabel,
} from './liveFixtures';

/** Nothing to show. Never a zero — an absent reading is not a measurement. */
const ABSENT = '—';

/** Seconds of history across the traces. */
const TRACE_SECONDS = 30;

/** A gap beyond this is the game filling the field with nothing, not a car. */
const MAX_REAL_GAP_SECONDS = 120;

const WHEELS = ['FL', 'FR', 'RL', 'RR'] as const;

const gearLabel = (gear: number): string =>
  gear < 0 ? 'R' : gear === 0 ? 'N' : String(gear);

const gap = (seconds: number): string =>
  seconds > 0 && seconds < MAX_REAL_GAP_SECONDS
    ? `${seconds.toFixed(1)} s`
    : ABSENT;

interface FactProps {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: string;
}

/**
 * One reading, in the same label-over-value form the session header uses.
 */
const Fact: React.FC<FactProps> = ({ label, value, hint, tone }) => {
  const body = (
    <Box sx={{ minWidth: 64 }}>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{
          display: 'block',
          textTransform: 'uppercase',
          letterSpacing: 0.8,
          lineHeight: 1.4,
        }}
      >
        {label}
      </Typography>
      <Typography
        variant="body2"
        fontWeight={700}
        color={tone ?? (value === ABSENT ? 'text.secondary' : 'text.primary')}
        sx={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}
      >
        {value}
      </Typography>
    </Box>
  );
  return hint ? (
    <Tooltip title={hint}>
      <Box>{body}</Box>
    </Tooltip>
  ) : (
    body
  );
};

const SectionTitle: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => (
  <Typography
    variant="caption"
    color="text.secondary"
    sx={{
      display: 'block',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      fontWeight: 700,
      mb: 0.75,
    }}
  >
    {children}
  </Typography>
);

interface WheelCellProps {
  name: (typeof WHEELS)[number];
  sample: LiveTelemetrySample;
  index: number;
}

const WheelCell: React.FC<WheelCellProps> = ({ name, sample, index }) => {
  const [left, centre, right] = sample.tyreTempsC[index];
  return (
    <Box
      sx={{
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 1,
        px: 1.25,
        py: 0.75,
        backgroundColor: 'background.alt',
      }}
    >
      <Stack direction="row" alignItems="center" spacing={0.75}>
        <Typography variant="caption" fontWeight={700}>
          {name}
        </Typography>
        {sample.wheelFlat[index] ? (
          <Chip
            size="small"
            label="FLAT"
            color="error"
            sx={{ height: 16, fontSize: 9 }}
          />
        ) : null}
        {sample.wheelDetached[index] ? (
          <Chip
            size="small"
            label="OFF"
            color="error"
            sx={{ height: 16, fontSize: 9 }}
          />
        ) : null}
      </Stack>
      <Stack
        direction="row"
        spacing={2}
        sx={{ mt: 0.25 }}
        flexWrap="wrap"
        useFlexGap
      >
        <Fact
          label="Tyre"
          value={`${centre.toFixed(0)}°C`}
          hint={`Across the tyre: ${left.toFixed(0)}° left, ${centre.toFixed(0)}° centre, ${right.toFixed(0)}° right.`}
        />
        <Fact
          label="Press"
          value={`${sample.tyrePressureKpa[index].toFixed(0)} kPa`}
        />
        <Fact
          label="Wear"
          value={sample.tyreWear[index].toFixed(2)}
          hint="As the game reports it, 0 to 1. LMU does not say which end is a new tyre, so this is shown raw rather than as a percentage."
        />
        <Fact
          label="Brake"
          value={`${sample.brakeTempC[index].toFixed(0)}°C`}
        />
      </Stack>
    </Box>
  );
};

interface LiveTelemetryBodyProps {
  telemetry: DriverTelemetry;
}

const LiveTelemetryBody: React.FC<LiveTelemetryBodyProps> = ({ telemetry }) => {
  const theme = useTheme();
  const { samples, latest, status } = telemetry;

  if (!latest) {
    return (
      <Typography
        variant="body2"
        color="text.secondary"
        sx={{ px: 2, py: 3, textAlign: 'center' }}
      >
        {status === 'idle'
          ? 'Click a driver to see their telemetry.'
          : 'Waiting for the game to publish this car’s telemetry — it streams once the session is running and the car is on track.'}
      </Typography>
    );
  }

  const times = samples.map((sample) => sample.et);
  const damageChips: string[] = [];
  if (latest.detached) {
    damageChips.push('Part lost');
  }
  if (latest.overheating) {
    damageChips.push('Overheating');
  }
  if (Math.max(...latest.dents) >= 2) {
    damageChips.push('Heavy body damage');
  } else if (Math.max(...latest.dents) === 1) {
    damageChips.push('Light body damage');
  }

  return (
    <Box sx={{ p: 2 }}>
      {status === 'waiting' ? (
        <Typography
          variant="caption"
          color="warning.main"
          sx={{ display: 'block', mb: 1 }}
        >
          The stream has stopped — the session may be paused. Showing the last
          readings.
        </Typography>
      ) : null}

      <LiveHud sample={latest} />

      <Stack
        direction="row"
        spacing={3}
        flexWrap="wrap"
        useFlexGap
        sx={{ mb: 2 }}
      >
        <Fact label="Speed" value={`${latest.speedKph.toFixed(0)} km/h`} />
        <Fact label="Gear" value={gearLabel(latest.gear)} />
        <Fact
          label="RPM"
          value={latest.rpm.toFixed(0)}
          hint={`Rev limit ${latest.maxRpm.toFixed(0)}.`}
        />
        <Fact label="Lap" value={latest.lap} />
        <Fact
          label="Δ best"
          value={`${latest.deltaBest > 0 ? '+' : ''}${latest.deltaBest.toFixed(2)}`}
          hint="Seconds against this car’s own best lap at this point on track."
          tone={latest.deltaBest < 0 ? 'success.main' : undefined}
        />
        <Fact
          label="G lat / long"
          value={`${latest.gLat.toFixed(1)} / ${latest.gLong.toFixed(1)}`}
        />
        <Fact label="Gap ahead" value={gap(latest.gapAhead)} />
        <Fact label="Gap behind" value={gap(latest.gapBehind)} />
      </Stack>

      <Stack spacing={1.5} sx={{ mb: 2 }}>
        <TelemetryTrace
          title="Speed"
          times={times}
          windowSeconds={TRACE_SECONDS}
          min={0}
          max={350}
          guides={[100, 200, 300]}
          format={(value) => `${value.toFixed(0)} km/h`}
          series={[
            {
              label: '',
              color: theme.palette.primary.main,
              values: samples.map((sample) => sample.speedKph),
              area: true,
            },
          ]}
        />
        <TelemetryTrace
          title="Throttle · Brake"
          times={times}
          windowSeconds={TRACE_SECONDS}
          min={0}
          max={1}
          guides={[0.5]}
          format={(value) => `${(value * 100).toFixed(0)}%`}
          series={[
            {
              label: 'Throttle',
              color: theme.palette.success.main,
              values: samples.map((sample) => sample.throttle),
              area: true,
            },
            {
              label: 'Brake',
              color: theme.palette.error.main,
              values: samples.map((sample) => sample.brake),
              area: true,
            },
          ]}
        />
        <TelemetryTrace
          title="Steering"
          times={times}
          windowSeconds={TRACE_SECONDS}
          min={-1}
          max={1}
          guides={[0]}
          height={48}
          format={(value) => `${Math.abs(value).toFixed(2)}`}
          series={[
            {
              label: 'Input',
              color: theme.palette.info.main,
              values: samples.map((sample) => sample.steering),
            },
          ]}
        />
      </Stack>

      <SectionTitle>Tyres and brakes</SectionTitle>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 1,
          mb: 2,
        }}
      >
        {WHEELS.map((name, index) => (
          <WheelCell key={name} name={name} sample={latest} index={index} />
        ))}
      </Box>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: 'block', mb: 2 }}
      >
        {latest.compoundFront || ABSENT}
        {latest.compoundRear && latest.compoundRear !== latest.compoundFront
          ? ` front · ${latest.compoundRear} rear`
          : ''}
      </Typography>

      <SectionTitle>Engine and assists</SectionTitle>
      <Stack
        direction="row"
        spacing={3}
        flexWrap="wrap"
        useFlexGap
        sx={{ mb: 1 }}
      >
        <Fact label="Water" value={`${latest.waterTemp.toFixed(0)}°C`} />
        <Fact label="Oil" value={`${latest.oilTemp.toFixed(0)}°C`} />
        <Fact
          label="Fuel"
          value={`${latest.fuel.toFixed(1)} L`}
          hint={
            latest.fuelCapacity > 0
              ? `${((latest.fuel / latest.fuelCapacity) * 100).toFixed(0)}% of ${latest.fuelCapacity.toFixed(0)} L.`
              : undefined
          }
        />
        <Fact
          label="Brake bias"
          value={`${(latest.brakeBias * 100).toFixed(1)}% rear`}
        />
      </Stack>
      <Stack
        direction="row"
        spacing={0.75}
        flexWrap="wrap"
        useFlexGap
        sx={{ mb: 2 }}
      >
        <Chip
          size="small"
          label={`TC ${latest.tc}/${latest.tcMax}`}
          color={latest.tcActive ? 'warning' : 'default'}
          variant={latest.tcActive ? 'filled' : 'outlined'}
          sx={{ height: 20, fontSize: 10 }}
        />
        <Chip
          size="small"
          label={`ABS ${latest.abs}/${latest.absMax}`}
          color={latest.absActive ? 'warning' : 'default'}
          variant={latest.absActive ? 'filled' : 'outlined'}
          sx={{ height: 20, fontSize: 10 }}
        />
        {latest.speedLimiter ? (
          <Chip
            size="small"
            label="Pit limiter"
            color="info"
            sx={{ height: 20, fontSize: 10 }}
          />
        ) : null}
        {latest.lapInvalidated ? (
          <Chip
            size="small"
            label="Lap invalid"
            color="warning"
            variant="outlined"
            sx={{ height: 20, fontSize: 10 }}
          />
        ) : null}
      </Stack>

      <SectionTitle>Damage</SectionTitle>
      {damageChips.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          None reported.
        </Typography>
      ) : (
        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
          {damageChips.map((label) => (
            <Chip
              key={label}
              size="small"
              label={label}
              color="error"
              variant="outlined"
              sx={{ height: 20, fontSize: 10 }}
            />
          ))}
          {latest.lastImpactMagnitude > 0 ? (
            <Chip
              size="small"
              label={`Last impact ${latest.lastImpactMagnitude.toFixed(0)} at ${formatEt(latest.lastImpactEt)}`}
              variant="outlined"
              sx={{ height: 20, fontSize: 10 }}
            />
          ) : null}
        </Stack>
      )}
    </Box>
  );
};

interface LiveDriverTelemetryProps {
  /** The car on show, or nothing when none has been chosen. */
  standing?: LiveStanding;
  telemetry: DriverTelemetry;
  /** The incidents this driver was in. */
  incidents: LiveIncident[];
  /** Whether the game can be driven at all: no camera, nothing to rewatch. */
  canWatch: boolean;
  onRewatchIncident: (incidentId: string) => void;
  /**
   * Open an incident's dossier, where its trace is. Absent in a pop-out, which
   * has no dossier to open.
   */
  onOpenIncident?: (incidentId: string) => void;
}

/**
 * What a car is doing now, and what it has been through.
 *
 * Two tabs for two different questions. **Live** is the car this second: its
 * inputs, speed, tyres, brakes and assists, streamed from the game. **Incidents**
 * is every incident the driver was in, each opening onto the trace the app
 * captured around it — the replay side of the same data, since the game's own
 * replay does not publish telemetry.
 */
export const LiveDriverTelemetry: React.FC<LiveDriverTelemetryProps> = ({
  standing,
  telemetry,
  incidents,
  canWatch,
  onRewatchIncident,
  onOpenIncident,
}) => {
  const [tab, setTab] = useState<'live' | 'incidents'>('live');

  return (
    <Paper
      variant="outlined"
      component="section"
      aria-label="Driver telemetry"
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
          Driver Telemetry
        </Typography>
        {standing ? (
          <>
            <CarBadge brand={standing.carBrand} size={20} />
            <Typography variant="body2" color="text.secondary">
              #{standing.carNumber}
            </Typography>
            <CarClassBadge carClass={standing.carClass} />
            <Typography variant="body2" fontWeight={700} noWrap>
              {standing.displayName}
            </Typography>
            {standing.isAiDriver ? <AiBadge /> : null}
          </>
        ) : null}
        <Box sx={{ flex: 1 }} />
        {telemetry.status === 'streaming' ? (
          <Chip
            size="small"
            label="Live"
            color="success"
            variant="outlined"
            sx={{ height: 20, fontSize: 10 }}
          />
        ) : null}
      </Stack>

      <Tabs
        value={tab}
        onChange={(_event, next) => setTab(next)}
        sx={{
          minHeight: 36,
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Tab value="live" label="Live" sx={{ minHeight: 36, py: 0 }} />
        <Tab
          value="incidents"
          label={`Incidents (${incidents.length})`}
          sx={{ minHeight: 36, py: 0 }}
        />
      </Tabs>

      <Box sx={{ overflowY: 'auto', flex: 1, minHeight: 0 }}>
        {tab === 'live' ? <LiveTelemetryBody telemetry={telemetry} /> : null}

        {tab === 'incidents' ? (
          <>
            {!standing ? (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ px: 2, py: 3, textAlign: 'center' }}
              >
                Click a driver to see their incidents.
              </Typography>
            ) : null}
            {standing && incidents.length === 0 ? (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ px: 2, py: 3, textAlign: 'center' }}
              >
                {standing.displayName} has not been in an incident.
              </Typography>
            ) : null}
            {incidents.map((incident) => (
              <Box
                key={incident.id}
                data-testid={`telemetry-incident-${incident.id}`}
                sx={{
                  px: 2,
                  py: 1.25,
                  borderBottom: '1px solid',
                  borderColor: 'divider',
                }}
              >
                <Stack direction="row" alignItems="center" spacing={1}>
                  <Typography variant="caption" color="text.secondary">
                    {incident.timestampLabel}
                  </Typography>
                  <Typography variant="caption" fontWeight={700}>
                    {incident.lapLabel}
                  </Typography>
                  <Chip
                    size="small"
                    label={liveClassificationLabel[incident.classification]}
                    variant="outlined"
                    sx={{ height: 20, fontSize: 10 }}
                  />
                  {incident.contactMagnitude ? (
                    <Typography variant="caption" color="text.secondary">
                      {incident.contactMagnitude.toFixed(0)} magnitude
                    </Typography>
                  ) : null}
                  <Box sx={{ flex: 1 }} />
                  {onOpenIncident ? (
                    <Tooltip title="Open the incident dossier, where the captured trace for this incident is.">
                      <Button
                        size="small"
                        endIcon={<ChevronRightIcon />}
                        onClick={() => onOpenIncident(incident.id)}
                      >
                        View trace
                      </Button>
                    </Tooltip>
                  ) : null}
                  {canWatch ? (
                    <Tooltip title="Rewind the game’s picture to just before this incident.">
                      <Button
                        size="small"
                        startIcon={<HistoryIcon />}
                        onClick={() => onRewatchIncident(incident.id)}
                      >
                        Rewatch
                      </Button>
                    </Tooltip>
                  ) : null}
                </Stack>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ display: 'block', mt: 0.25 }}
                >
                  {incident.drivers
                    .map(
                      (driver) => `#${driver.carNumber} ${driver.displayName}`,
                    )
                    .join(' · ')}
                </Typography>
              </Box>
            ))}
          </>
        ) : null}
      </Box>
    </Paper>
  );
};
