import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Typography, useTheme } from '@mui/material';
import { TelemetryLapData } from '@/shared/telemetryLab';
import {
  Domain,
  TelemetryAxis,
  axisValues,
  deltaToReference,
  formatDelta,
  nearestIndex,
  niceTicks,
  valueExtent,
} from '../../utils/telemetryMath';
import { TelemetryPanel } from '../../utils/telemetryPanels';

const WIDTH = 1000;
const LEFT = 58;
const RIGHT = 10;
const TOP = 6;
const BOTTOM = 6;
const PLOT = WIDTH - LEFT - RIGHT;
/** Points drawn per line at most; more than this is invisible at this width. */
const MAX_POINTS = 900;

const PRIMARY_COLOUR = '#4FC3F7';
const REFERENCE_COLOUR = '#FFB74D';

interface Line {
  id: string;
  label: string;
  colour: string;
  primary: number[];
  reference?: number[];
}

export interface Selection {
  from: number;
  to: number;
}

interface ChartProps {
  title: string;
  unit: string;
  places: number;
  lines: Line[];
  height: number;
  xsPrimary: number[];
  xsReference?: number[];
  domain: Domain;
  cursorIndex: number | null;
  selection: Selection | null;
  range?: { min: number; max: number };
  /** Shade the area between the line and zero, red above and green below. */
  asDelta?: boolean;
  onCursor: (x: number | null) => void;
  onDragStart: (x: number) => void;
  onDragMove: (x: number) => void;
  onDragEnd: () => void;
}

/** Where on the axis a pointer is, given the chart's box on the screen. */
export const pointerToAxis = (
  clientX: number,
  box: { left: number; width: number },
  domain: Domain,
): number => {
  if (box.width <= 0) {
    return domain.from;
  }
  const pixel = ((clientX - box.left) / box.width) * WIDTH;
  const share = Math.min(1, Math.max(0, (pixel - LEFT) / PLOT));
  return domain.from + share * (domain.to - domain.from);
};

const pathThrough = (
  xs: number[],
  ys: number[],
  domain: Domain,
  project: (x: number, y: number) => [number, number],
): string => {
  const last = Math.min(xs.length, ys.length) - 1;
  if (last < 1) {
    return '';
  }
  const first = Math.max(0, nearestIndex(xs, domain.from) - 1);
  const end = Math.min(last, nearestIndex(xs, domain.to) + 1);
  const stride = Math.max(1, Math.floor((end - first) / MAX_POINTS));
  const parts: string[] = [];
  for (let i = first; i <= end; i += stride) {
    const [px, py] = project(xs[i], ys[i]);
    parts.push(
      `${parts.length === 0 ? 'M' : 'L'}${px.toFixed(1)} ${py.toFixed(1)}`,
    );
  }
  return parts.join('');
};

const readout = (value: number | undefined, places: number): string =>
  value === undefined || Number.isNaN(value) ? '—' : value.toFixed(places);

const Chart: React.FC<ChartProps> = ({
  title,
  unit,
  places,
  lines,
  height,
  xsPrimary,
  xsReference,
  domain,
  cursorIndex,
  selection,
  range,
  asDelta = false,
  onCursor,
  onDragStart,
  onDragMove,
  onDragEnd,
}) => {
  const theme = useTheme();
  const svgRef = useRef<SVGSVGElement>(null);

  const first = Math.max(0, nearestIndex(xsPrimary, domain.from));
  const last = Math.min(
    xsPrimary.length - 1,
    nearestIndex(xsPrimary, domain.to),
  );
  const fitted = valueExtent(
    lines.flatMap((line) => [line.primary, line.reference]),
    first,
    last,
  );
  const { min, max } = range ?? fitted;
  const span = max - min || 1;

  const projectX = (x: number): number =>
    LEFT + ((x - domain.from) / (domain.to - domain.from || 1)) * PLOT;
  const projectY = (y: number): number =>
    TOP + (1 - (y - min) / span) * (height - TOP - BOTTOM);
  const project = (x: number, y: number): [number, number] => [
    projectX(x),
    projectY(y),
  ];

  const toAxis = (clientX: number): number => {
    const box = svgRef.current?.getBoundingClientRect();
    return pointerToAxis(
      clientX,
      { left: box?.left ?? 0, width: box?.width ?? 0 },
      domain,
    );
  };

  const cursorX = cursorIndex === null ? null : xsPrimary[cursorIndex];
  const referenceIndex =
    cursorX !== null && xsReference ? nearestIndex(xsReference, cursorX) : null;

  const yTicks = niceTicks(min, max, Math.max(2, Math.floor(height / 40)));

  return (
    <Box data-testid={`telemetry-chart-${title}`} sx={{ mb: 0.5 }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'baseline',
          gap: 1.5,
          flexWrap: 'wrap',
          px: 1,
        }}
      >
        <Typography variant="caption" sx={{ fontWeight: 700 }}>
          {title}
          {unit ? ` (${unit})` : ''}
        </Typography>
        {lines.map((line) => (
          <Typography
            key={line.id}
            variant="caption"
            sx={{ color: line.colour, fontVariantNumeric: 'tabular-nums' }}
          >
            {lines.length > 1 ? `${line.label} ` : ''}
            <span data-testid={`readout-${line.id}`}>
              {cursorIndex === null
                ? '—'
                : readout(line.primary[cursorIndex], places)}
            </span>
            {line.reference ? (
              <Box
                component="span"
                sx={{ color: 'text.secondary', ml: 0.75 }}
                data-testid={`readout-${line.id}-reference`}
              >
                {referenceIndex === null
                  ? '—'
                  : readout(line.reference[referenceIndex], places)}
              </Box>
            ) : null}
          </Typography>
        ))}
      </Box>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${WIDTH} ${height}`}
        width="100%"
        role="img"
        aria-label={`${title} chart`}
        style={{ display: 'block', touchAction: 'none', cursor: 'crosshair' }}
        onPointerMove={(event) => {
          const x = toAxis(event.clientX);
          onCursor(x);
          onDragMove(x);
        }}
        onPointerLeave={() => onCursor(null)}
        onPointerDown={(event) => onDragStart(toAxis(event.clientX))}
        onPointerUp={onDragEnd}
      >
        <rect
          x={LEFT}
          y={TOP}
          width={PLOT}
          height={height - TOP - BOTTOM}
          fill={theme.palette.action.hover}
        />
        {yTicks.map((tick) => (
          <g key={tick}>
            <line
              x1={LEFT}
              x2={LEFT + PLOT}
              y1={projectY(tick)}
              y2={projectY(tick)}
              stroke={theme.palette.divider}
              strokeWidth={1}
            />
            <text
              x={LEFT - 6}
              y={projectY(tick) + 3.5}
              textAnchor="end"
              fontSize={11}
              fill={theme.palette.text.secondary}
            >
              {Number.isInteger(tick) ? tick : tick.toFixed(1)}
            </text>
          </g>
        ))}
        {asDelta && min < 0 && max > 0 ? (
          <line
            x1={LEFT}
            x2={LEFT + PLOT}
            y1={projectY(0)}
            y2={projectY(0)}
            stroke={theme.palette.text.secondary}
            strokeWidth={1}
          />
        ) : null}
        {lines.map((line) => (
          <g key={line.id}>
            {line.reference && xsReference ? (
              <path
                d={pathThrough(xsReference, line.reference, domain, project)}
                fill="none"
                stroke={
                  line.colour === PRIMARY_COLOUR
                    ? REFERENCE_COLOUR
                    : line.colour
                }
                strokeWidth={1.4}
                strokeDasharray="5 3"
                opacity={0.85}
              />
            ) : null}
            <path
              d={pathThrough(xsPrimary, line.primary, domain, project)}
              fill="none"
              stroke={line.colour}
              strokeWidth={1.6}
            />
          </g>
        ))}
        {selection ? (
          <rect
            x={projectX(Math.min(selection.from, selection.to))}
            y={TOP}
            width={Math.abs(projectX(selection.to) - projectX(selection.from))}
            height={height - TOP - BOTTOM}
            fill={theme.palette.primary.main}
            opacity={0.25}
          />
        ) : null}
        {cursorX !== null && cursorX >= domain.from && cursorX <= domain.to ? (
          <line
            data-testid="telemetry-cursor"
            x1={projectX(cursorX)}
            x2={projectX(cursorX)}
            y1={TOP}
            y2={height - BOTTOM}
            stroke={theme.palette.text.primary}
            strokeWidth={1}
            opacity={0.7}
          />
        ) : null}
      </svg>
    </Box>
  );
};

interface AxisProps {
  domain: Domain;
  axis: TelemetryAxis;
}

const AxisBar: React.FC<AxisProps> = ({ domain, axis }) => {
  const theme = useTheme();
  const ticks = niceTicks(domain.from, domain.to, 8);
  const label = axis === 'distance' ? 'Distance (m)' : 'Time (s)';
  return (
    <svg
      viewBox={`0 0 ${WIDTH} 26`}
      width="100%"
      role="img"
      aria-label={label}
      style={{ display: 'block' }}
    >
      {ticks.map((tick) => {
        const x =
          LEFT + ((tick - domain.from) / (domain.to - domain.from || 1)) * PLOT;
        return (
          <text
            key={tick}
            x={x}
            y={14}
            textAnchor="middle"
            fontSize={11}
            fill={theme.palette.text.secondary}
          >
            {tick}
          </text>
        );
      })}
      <text
        x={WIDTH - RIGHT}
        y={25}
        textAnchor="end"
        fontSize={10}
        fill={theme.palette.text.secondary}
      >
        {label}
      </text>
    </svg>
  );
};

export interface TelemetryChartStackProps {
  primary: TelemetryLapData;
  reference?: TelemetryLapData;
  axis: TelemetryAxis;
  panels: readonly TelemetryPanel[];
  domain: Domain;
  onDomainChange: (domain: Domain) => void;
  cursorIndex: number | null;
  onCursorIndex: (index: number | null) => void;
}

/**
 * The chosen channels, one chart each, stacked on one shared horizontal axis.
 *
 * Moving over any chart puts a cursor on all of them and reads the values off
 * at that point. Dragging across one selects a stretch and zooms to it. With a
 * reference lap its lines are drawn dashed under the lap being studied, and a
 * delta chart shows where on the lap the time was gained or lost.
 */
export const TelemetryChartStack: React.FC<TelemetryChartStackProps> = ({
  primary,
  reference,
  axis,
  panels,
  domain,
  onDomainChange,
  cursorIndex,
  onCursorIndex,
}) => {
  const xsPrimary = axisValues(primary, axis);
  const xsReference = reference ? axisValues(reference, axis) : undefined;
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragTo, setDragTo] = useState<number | null>(null);

  const moveCursor = useCallback(
    (x: number | null) => {
      onCursorIndex(x === null ? null : nearestIndex(xsPrimary, x));
    },
    [onCursorIndex, xsPrimary],
  );

  const endDrag = useCallback(() => {
    if (dragFrom !== null && dragTo !== null) {
      const from = Math.min(dragFrom, dragTo);
      const to = Math.max(dragFrom, dragTo);
      // A click is not a selection.
      if ((to - from) / (domain.to - domain.from || 1) > 0.01) {
        onDomainChange({ from, to });
      }
    }
    setDragFrom(null);
    setDragTo(null);
  }, [dragFrom, dragTo, domain, onDomainChange]);

  // A drag that ends off the chart still ends.
  useEffect(() => {
    if (dragFrom === null) {
      return undefined;
    }
    window.addEventListener('pointerup', endDrag);
    return () => window.removeEventListener('pointerup', endDrag);
  }, [dragFrom, endDrag]);

  const selection =
    dragFrom !== null && dragTo !== null
      ? { from: dragFrom, to: dragTo }
      : null;

  const shared = {
    xsPrimary,
    xsReference,
    domain,
    cursorIndex,
    selection,
    onCursor: moveCursor,
    onDragStart: (x: number) => {
      setDragFrom(x);
      setDragTo(x);
    },
    onDragMove: (x: number) => {
      if (dragFrom !== null) {
        setDragTo(x);
      }
    },
    onDragEnd: endDrag,
  };

  const delta = reference ? deltaToReference(primary, reference) : null;

  return (
    <Box data-testid="telemetry-chart-stack">
      {delta ? (
        <Chart
          title="Delta to reference"
          unit="s"
          places={3}
          height={110}
          asDelta
          lines={[
            { id: 'delta', label: 'Δ', colour: '#CE93D8', primary: delta },
          ]}
          xsPrimary={xsPrimary}
          xsReference={undefined}
          domain={domain}
          cursorIndex={cursorIndex}
          selection={selection}
          onCursor={shared.onCursor}
          onDragStart={shared.onDragStart}
          onDragMove={shared.onDragMove}
          onDragEnd={shared.onDragEnd}
        />
      ) : null}
      {delta && cursorIndex !== null && delta[cursorIndex] !== undefined ? (
        <Typography
          variant="caption"
          data-testid="delta-readout"
          sx={{ px: 1, color: 'text.secondary' }}
        >
          {`Gap at cursor ${formatDelta(delta[cursorIndex])} s (positive: behind the reference)`}
        </Typography>
      ) : null}
      {panels.map((panel) => (
        <Chart
          key={panel.id}
          title={panel.label}
          unit={panel.unit}
          places={panel.places}
          height={panel.series.length > 1 ? 130 : 100}
          range={panel.range}
          lines={panel.series.flatMap((series) => {
            const values = primary.channels[series.key];
            if (!values) {
              return [];
            }
            return [
              {
                id: `${panel.id}-${series.key}`,
                label: series.label,
                colour: series.colour ?? PRIMARY_COLOUR,
                primary: values,
                reference: reference?.channels[series.key],
              },
            ];
          })}
          xsPrimary={xsPrimary}
          xsReference={xsReference}
          domain={domain}
          cursorIndex={cursorIndex}
          selection={selection}
          onCursor={shared.onCursor}
          onDragStart={shared.onDragStart}
          onDragMove={shared.onDragMove}
          onDragEnd={shared.onDragEnd}
        />
      ))}
      <AxisBar domain={domain} axis={axis} />
    </Box>
  );
};
