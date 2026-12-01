import React, { useMemo } from 'react';
import { Box, Typography, useTheme } from '@mui/material';
import { TelemetryLapData } from '@/shared/telemetryLab';
import { inputColour, speedColour } from '../../utils/telemetryMath';

export type MapColouring = 'inputs' | 'speed';

interface TelemetryTrackMapProps {
  lap: TelemetryLapData;
  colouring: MapColouring;
  cursorIndex: number | null;
  onCursorIndex: (index: number | null) => void;
  /** A reference lap, and where its ghost is on it, drawn as a ring. */
  reference?: TelemetryLapData;
  ghostIndex?: number | null;
}

const SIZE = 400;
const PAD = 22;

/**
 * The racing line of one lap, drawn from the car's logged position and
 * coloured by what the driver was doing — green on the throttle, red on the
 * brakes, grey coasting — or by speed. The chart cursor shows as a dot on it,
 * and hovering the line moves the chart cursor to that spot, so a corner can be
 * found on the map and read off in the charts.
 */
export const TelemetryTrackMap: React.FC<TelemetryTrackMapProps> = ({
  lap,
  colouring,
  cursorIndex,
  onCursorIndex,
  reference,
  ghostIndex,
}) => {
  const theme = useTheme();
  const { x, y } = lap.path;
  const { throttle } = lap.channels;
  const { brake } = lap.channels;
  const { speed } = lap.channels;

  const projected = useMemo(() => {
    if (x.length < 2 || x.length !== y.length) {
      return null;
    }
    const minX = Math.min(...x);
    const maxX = Math.max(...x);
    const minY = Math.min(...y);
    const maxY = Math.max(...y);
    const scale = Math.min(
      (SIZE - 2 * PAD) / (maxX - minX || 1),
      (SIZE - 2 * PAD) / (maxY - minY || 1),
    );
    const offsetX = (SIZE - (maxX - minX) * scale) / 2;
    const offsetY = (SIZE - (maxY - minY) * scale) / 2;
    // North up: a larger latitude is further up the screen.
    const toScreen = (px: number, py: number): [number, number] => [
      offsetX + (px - minX) * scale,
      SIZE - (offsetY + (py - minY) * scale),
    ];
    return {
      toScreen,
      points: x.map((value, i): [number, number] => toScreen(value, y[i])),
    };
  }, [x, y]);

  const topSpeed = useMemo(() => Math.max(0, ...(speed ?? [])), [speed]);

  if (!projected) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
        This lap has no position data to draw a map from.
      </Typography>
    );
  }

  const { points, toScreen } = projected;
  const ghost =
    reference && ghostIndex !== null && ghostIndex !== undefined
      ? toScreen(
          reference.path.x[ghostIndex] ?? Number.NaN,
          reference.path.y[ghostIndex] ?? Number.NaN,
        )
      : null;
  const segments = points.slice(1).map((point, i) => {
    const [x1, y1] = points[i];
    const colour =
      colouring === 'speed'
        ? speedColour(speed?.[i] ?? 0, topSpeed)
        : inputColour(throttle?.[i] ?? 0, brake?.[i] ?? 0);
    return { x1, y1, x2: point[0], y2: point[1], colour, index: i };
  });
  const marker = cursorIndex === null ? null : points[cursorIndex];
  const start = points[0];

  return (
    <Box data-testid="telemetry-track-map">
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        width="100%"
        role="img"
        aria-label="Track map"
        style={{ display: 'block', maxHeight: 460 }}
        onPointerLeave={() => onCursorIndex(null)}
      >
        {/* A dark underlay so the coloured line reads on any theme. */}
        <polyline
          points={points
            .map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`)
            .join(' ')}
          fill="none"
          stroke={theme.palette.background.paper}
          strokeWidth={9}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {segments.map((segment) => (
          <line
            key={segment.index}
            data-testid="track-segment"
            x1={segment.x1}
            y1={segment.y1}
            x2={segment.x2}
            y2={segment.y2}
            stroke={segment.colour}
            strokeWidth={5}
            strokeLinecap="round"
            onPointerEnter={() => onCursorIndex(segment.index)}
          />
        ))}
        <circle
          cx={start[0]}
          cy={start[1]}
          r={6}
          fill="none"
          stroke={theme.palette.text.primary}
          strokeWidth={2}
        />
        {ghost && Number.isFinite(ghost[0]) && Number.isFinite(ghost[1]) ? (
          <circle
            data-testid="track-ghost"
            cx={ghost[0]}
            cy={ghost[1]}
            r={7}
            fill="none"
            stroke="#FFB74D"
            strokeWidth={3}
            strokeDasharray="3 2"
          />
        ) : null}
        {marker ? (
          <circle
            data-testid="track-cursor"
            cx={marker[0]}
            cy={marker[1]}
            r={7}
            fill={theme.palette.warning.main}
            stroke={theme.palette.common.white}
            strokeWidth={2}
          />
        ) : null}
      </svg>
      <Box sx={{ display: 'flex', gap: 2, px: 1, flexWrap: 'wrap' }}>
        {(colouring === 'inputs'
          ? [
              ['Throttle', inputColour(100, 0)],
              ['Brake', inputColour(0, 100)],
              ['Coasting', inputColour(0, 0)],
            ]
          : [
              ['Slow', speedColour(0, 1)],
              ['Fast', speedColour(1, 1)],
            ]
        ).map(([label, colour]) => (
          <Box
            key={label}
            sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}
          >
            <Box
              sx={{
                width: 14,
                height: 4,
                borderRadius: 2,
                backgroundColor: colour,
              }}
            />
            <Typography variant="caption">{label}</Typography>
          </Box>
        ))}
      </Box>
    </Box>
  );
};
