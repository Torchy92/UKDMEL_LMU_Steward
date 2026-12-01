import { Box, Stack, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { LiveTelemetrySample } from '@types';

/**
 * How far the on-screen wheel turns at full lock. Real cars turn far more; the
 * point is to see which way and how much, not to match a rack ratio.
 */
export const WHEEL_FULL_LOCK_DEGREES = 180;

/** G at the edge of the G-force circle. */
export const G_CIRCLE_RADIUS_G = 3;

/** Share of the rev limit past which the bar turns red: time to shift. */
export const REV_REDLINE = 0.94;

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

export const gearLabel = (gear: number): string =>
  gear < 0 ? 'R' : gear === 0 ? 'N' : String(gear);

interface PedalProps {
  label: string;
  /** 0 to 1. */
  value: number;
  colour: string;
}

const Pedal: React.FC<PedalProps> = ({ label, value, colour }) => {
  const share = clamp(value, 0, 1);
  return (
    <Stack alignItems="center" spacing={0.5}>
      <Box
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(share * 100)}
        sx={{
          position: 'relative',
          width: 22,
          height: 76,
          borderRadius: 1,
          backgroundColor: 'action.hover',
          border: '1px solid',
          borderColor: 'divider',
          overflow: 'hidden',
        }}
      >
        <Box
          data-testid={`hud-${label.toLowerCase()}-fill`}
          sx={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: `${share * 100}%`,
            backgroundColor: colour,
          }}
        />
      </Box>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}
      >
        {Math.round(share * 100)}
      </Typography>
    </Stack>
  );
};

interface LiveHudProps {
  sample: LiveTelemetrySample;
}

/**
 * The car's controls and loads as a dashboard: the wheel turning, throttle and
 * brake as bars, a rev bar with its limit, the gear and speed large, and a dot
 * on a circle for the cornering and braking G the car is pulling.
 *
 * It is the same sample the traces below are drawn from, shown as *now* rather
 * than as a history, so a steward watching a car through a corner can see what
 * the driver is doing with their hands and feet without reading a graph.
 */
export const LiveHud: React.FC<LiveHudProps> = ({ sample }) => {
  const theme = useTheme();
  const steering = clamp(sample.steering, -1, 1);
  const revShare =
    sample.maxRpm > 0 ? clamp(sample.rpm / sample.maxRpm, 0, 1) : 0;
  const redline = revShare >= REV_REDLINE;

  // Cornering G pushes the dot toward the outside of the turn; braking pulls it
  // up, as in every driver's G display. The game reports braking as positive
  // longitudinal G (checked against a logged lap), hence the sign.
  const dotX = clamp(sample.gLat / G_CIRCLE_RADIUS_G, -1, 1);
  const dotY = clamp(-sample.gLong / G_CIRCLE_RADIUS_G, -1, 1);

  return (
    <Box
      data-testid="live-hud"
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 2,
        flexWrap: 'wrap',
        p: 1.5,
        mb: 2,
        borderRadius: 2,
        border: '1px solid',
        borderColor: 'divider',
        backgroundColor: 'background.alt',
      }}
    >
      <svg
        viewBox="-50 -50 100 100"
        width={84}
        height={84}
        role="img"
        aria-label={`Steering ${Math.round(steering * 100)} percent`}
      >
        <g
          data-testid="hud-wheel"
          transform={`rotate(${steering * WHEEL_FULL_LOCK_DEGREES})`}
        >
          <circle
            r={40}
            fill="none"
            stroke={theme.palette.text.secondary}
            strokeWidth={7}
          />
          <line
            x1={-40}
            y1={0}
            x2={40}
            y2={0}
            stroke={theme.palette.text.secondary}
            strokeWidth={6}
          />
          <line
            x1={0}
            y1={0}
            x2={0}
            y2={40}
            stroke={theme.palette.text.secondary}
            strokeWidth={6}
          />
          {/* The top marker: where straight ahead is. */}
          <rect
            x={-4}
            y={-46}
            width={8}
            height={12}
            fill={theme.palette.primary.main}
          />
        </g>
      </svg>

      <Stack alignItems="center" sx={{ minWidth: 150, flex: 1 }}>
        <Stack direction="row" alignItems="baseline" spacing={1.5}>
          <Typography
            data-testid="hud-gear"
            sx={{ fontSize: 44, fontWeight: 800, lineHeight: 1 }}
          >
            {gearLabel(sample.gear)}
          </Typography>
          <Box>
            <Typography
              data-testid="hud-speed"
              sx={{
                fontSize: 28,
                fontWeight: 700,
                lineHeight: 1,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {Math.round(sample.speedKph)}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              km/h
            </Typography>
          </Box>
        </Stack>
        <Box
          role="meter"
          aria-label="Engine revs"
          aria-valuemin={0}
          aria-valuemax={Math.round(sample.maxRpm)}
          aria-valuenow={Math.round(sample.rpm)}
          sx={{
            width: '100%',
            height: 10,
            mt: 1,
            borderRadius: 5,
            backgroundColor: 'action.hover',
            overflow: 'hidden',
          }}
        >
          <Box
            data-testid="hud-rev-fill"
            data-redline={redline ? 'true' : 'false'}
            sx={{
              height: '100%',
              width: `${revShare * 100}%`,
              backgroundColor: redline
                ? theme.palette.error.main
                : theme.palette.primary.main,
            }}
          />
        </Box>
      </Stack>

      <Stack direction="row" spacing={1.5}>
        <Pedal
          label="Brake"
          value={sample.brake}
          colour={theme.palette.error.main}
        />
        <Pedal
          label="Throttle"
          value={sample.throttle}
          colour={theme.palette.success.main}
        />
      </Stack>

      <svg
        viewBox="-50 -50 100 100"
        width={84}
        height={84}
        role="img"
        aria-label={`G force ${sample.gLat.toFixed(1)} lateral, ${sample.gLong.toFixed(1)} longitudinal`}
      >
        {[1 / 3, 2 / 3, 1].map((ring) => (
          <circle
            key={ring}
            r={ring * 44}
            fill="none"
            stroke={theme.palette.divider}
            strokeWidth={1}
          />
        ))}
        <line x1={-44} y1={0} x2={44} y2={0} stroke={theme.palette.divider} />
        <line x1={0} y1={-44} x2={0} y2={44} stroke={theme.palette.divider} />
        <circle
          data-testid="hud-g-dot"
          cx={dotX * 44}
          cy={dotY * 44}
          r={5}
          fill={theme.palette.warning.main}
        />
      </svg>
    </Box>
  );
};
