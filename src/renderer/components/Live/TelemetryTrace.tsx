import { Box, Stack, Typography } from '@mui/material';

/**
 * A rolling line chart on a fixed scale.
 *
 * Fixed rather than autoscaled, deliberately: a throttle trace that rescaled to
 * its own peak would draw a car at 40% throttle exactly like one at full, and two
 * cars read one after the other would be on two different axes. Every trace here
 * is drawn against the range its quantity can actually take.
 */

export interface TraceSeries {
  label: string;
  color: string;
  /** One value per sample, in the same order as `times`. */
  values: number[];
  /** Drawn as a filled area under the line, for inputs that read as a quantity. */
  area?: boolean;
}

interface TelemetryTraceProps {
  title: string;
  /** Session time of each sample, ascending. */
  times: number[];
  series: TraceSeries[];
  min: number;
  max: number;
  /** Seconds of history across the full width. */
  windowSeconds: number;
  /** What the latest value is written as, per series, beside the title. */
  format?: (value: number) => string;
  height?: number;
  /** Guide lines, as values on the same scale. */
  guides?: number[];
}

const WIDTH = 600;

const clamp = (value: number, low: number, high: number): number =>
  Math.max(low, Math.min(high, value));

export const TelemetryTrace: React.FC<TelemetryTraceProps> = ({
  title,
  times,
  series,
  min,
  max,
  windowSeconds,
  format = (value) => value.toFixed(2),
  height = 64,
  guides = [],
}) => {
  const latestTime = times.length ? times[times.length - 1] : 0;
  const start = latestTime - windowSeconds;
  const range = max - min || 1;

  const x = (time: number) => ((time - start) / windowSeconds) * WIDTH;
  const y = (value: number) =>
    height - ((clamp(value, min, max) - min) / range) * height;

  const pathFor = (values: number[]): string =>
    values
      .map((value, index) =>
        Number.isFinite(value) && times[index] >= start
          ? `${index === 0 || !(times[index - 1] >= start) ? 'M' : 'L'}${x(times[index]).toFixed(1)} ${y(value).toFixed(1)}`
          : '',
      )
      .filter(Boolean)
      .join(' ');

  return (
    <Box>
      <Stack
        direction="row"
        alignItems="baseline"
        spacing={1.5}
        sx={{ mb: 0.25 }}
      >
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ textTransform: 'uppercase', letterSpacing: 0.8 }}
        >
          {title}
        </Typography>
        <Box sx={{ flex: 1 }} />
        {series.map((entry) => (
          <Typography
            key={entry.label}
            variant="caption"
            sx={{ color: entry.color, fontVariantNumeric: 'tabular-nums' }}
          >
            {entry.label}{' '}
            {entry.values.length
              ? format(entry.values[entry.values.length - 1])
              : '—'}
          </Typography>
        ))}
      </Stack>

      <svg
        viewBox={`0 0 ${WIDTH} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${title} trace, last ${windowSeconds} seconds`}
        style={{ width: '100%', height, display: 'block' }}
      >
        <rect
          x={0}
          y={0}
          width={WIDTH}
          height={height}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.15}
        />
        {guides.map((guide) => (
          <line
            key={guide}
            x1={0}
            x2={WIDTH}
            y1={y(guide)}
            y2={y(guide)}
            stroke="currentColor"
            strokeOpacity={0.12}
            strokeDasharray="4 4"
          />
        ))}
        {series.map((entry) => {
          const d = pathFor(entry.values);
          if (!d) {
            return null;
          }
          return (
            <g key={entry.label}>
              {entry.area ? (
                <path
                  d={`${d} L${x(latestTime).toFixed(1)} ${y(min).toFixed(1)} L${Math.max(
                    0,
                    x(Math.max(start, times[0])),
                  ).toFixed(1)} ${y(min).toFixed(1)} Z`}
                  fill={entry.color}
                  fillOpacity={0.18}
                  stroke="none"
                />
              ) : null}
              <path
                d={d}
                fill="none"
                stroke={entry.color}
                strokeWidth={1.75}
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
              />
            </g>
          );
        })}
      </svg>
    </Box>
  );
};
