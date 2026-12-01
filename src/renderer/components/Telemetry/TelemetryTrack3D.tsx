import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, Slider, Stack, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { TelemetryLapData } from '@/shared/telemetryLab';
import {
  Camera,
  Vec3,
  Viewport,
  dolly,
  fitCamera,
  orbit,
  project,
} from '../../utils/track3d';
import { inputColour, speedColour } from '../../utils/telemetryMath';
import { MapColouring } from './TelemetryTrackMap';

const HEIGHT = 440;
const DEFAULT_WIDTH = 800;
const GHOST_COLOUR = '#FFB74D';
const CAR_COLOUR = '#4FC3F7';
/** Draw a drop line to the ground under every this-many points. */
const DROP_EVERY = 30;

export const worldPoints = (lap: TelemetryLapData): Vec3[] => {
  const { world } = lap;
  if (!world) {
    return [];
  }
  return world.x.map((x, i) => ({ x, y: world.y[i], z: world.z[i] }));
};

export interface SceneColours {
  background: string;
  shadow: string;
  start: string;
}

export interface SceneInput {
  lap: TelemetryLapData;
  reference?: TelemetryLapData;
  colouring: MapColouring;
  camera: Camera;
  viewport: Viewport;
  exaggeration: number;
  carIndex: number | null;
  ghostIndex: number | null;
  colours: SceneColours;
}

type Context2D = Pick<
  CanvasRenderingContext2D,
  | 'fillRect'
  | 'beginPath'
  | 'moveTo'
  | 'lineTo'
  | 'stroke'
  | 'arc'
  | 'fill'
  | 'save'
  | 'restore'
> & {
  fillStyle: CanvasRenderingContext2D['fillStyle'];
  strokeStyle: CanvasRenderingContext2D['strokeStyle'];
  lineWidth: CanvasRenderingContext2D['lineWidth'];
  globalAlpha: CanvasRenderingContext2D['globalAlpha'];
  lineCap: CanvasRenderingContext2D['lineCap'];
};

const marker = (
  ctx: Context2D,
  points: Vec3[],
  index: number | null,
  scene: SceneInput,
  colour: string,
  ghost: boolean,
) => {
  if (index === null || index < 0 || index >= points.length) {
    return;
  }
  const { camera, viewport, exaggeration } = scene;
  const at = project(points[index], camera, viewport, exaggeration);
  const ground = project(
    { ...points[index], y: 0 },
    camera,
    viewport,
    exaggeration,
  );
  if (!at) {
    return;
  }
  const radius = Math.min(14, Math.max(5, at.scale * 9));

  if (ground) {
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(at.x, at.y);
    ctx.lineTo(ground.x, ground.y);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.globalAlpha = ghost ? 0.7 : 1;
  ctx.fillStyle = colour;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(at.x, at.y, radius, 0, Math.PI * 2);
  ctx.fill();
  if (!ghost) {
    ctx.stroke();
  }
  ctx.restore();
};

/**
 * Draw one frame: the ground shadow of the line, the line itself coloured by
 * what the driver did, and the car — and the reference lap's ghost — on it.
 * Exported so it can be tested against a recording context.
 */
export const drawScene = (ctx: Context2D, scene: SceneInput): void => {
  const { lap, camera, viewport, exaggeration, colouring, colours } = scene;
  const points = worldPoints(lap);

  ctx.fillStyle = colours.background;
  ctx.fillRect(0, 0, viewport.width, viewport.height);

  const screen = points.map((point) =>
    project(point, camera, viewport, exaggeration),
  );
  const shadow = points.map((point) =>
    project({ ...point, y: 0 }, camera, viewport, exaggeration),
  );

  // The line's shadow on the ground, and a post down from every so often:
  // without them a raised line floats and its height cannot be judged.
  ctx.save();
  ctx.globalAlpha = 0.3;
  ctx.strokeStyle = colours.shadow;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  let pen = false;
  shadow.forEach((at) => {
    if (!at) {
      pen = false;
      return;
    }
    if (pen) {
      ctx.lineTo(at.x, at.y);
    } else {
      ctx.moveTo(at.x, at.y);
      pen = true;
    }
  });
  ctx.stroke();
  if (lap.world?.hasElevation) {
    ctx.globalAlpha = 0.15;
    for (let i = 0; i < screen.length; i += DROP_EVERY) {
      const top = screen[i];
      const bottom = shadow[i];
      if (top && bottom) {
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(bottom.x, bottom.y);
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  const { throttle, brake, speed } = lap.channels;
  const topSpeed = Math.max(0, ...(speed ?? []));
  ctx.lineCap = 'round';
  for (let i = 1; i < screen.length; i += 1) {
    const from = screen[i - 1];
    const to = screen[i];
    if (from && to) {
      ctx.strokeStyle =
        colouring === 'speed'
          ? speedColour(speed?.[i] ?? 0, topSpeed)
          : inputColour(throttle?.[i] ?? 0, brake?.[i] ?? 0);
      ctx.lineWidth = Math.min(6, Math.max(1.5, to.scale * 7));
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    }
  }

  const start = screen[0];
  if (start) {
    ctx.fillStyle = colours.start;
    ctx.beginPath();
    ctx.arc(start.x, start.y, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  if (scene.reference?.world) {
    marker(
      ctx,
      worldPoints(scene.reference),
      scene.ghostIndex,
      scene,
      GHOST_COLOUR,
      true,
    );
  }
  marker(ctx, points, scene.carIndex, scene, CAR_COLOUR, false);
};

interface TelemetryTrack3DProps {
  lap: TelemetryLapData;
  reference?: TelemetryLapData;
  colouring: MapColouring;
  /** Where the car is on `lap`. */
  carIndex: number | null;
  /** Where the ghost is on `reference`. */
  ghostIndex: number | null;
  /** Take the height of the window rather than a fixed strip. */
  fill?: boolean;
}

/**
 * The lap in three dimensions: the racing line at its real height, coloured by
 * what the driver was doing, with the car — and a ghost of the reference lap —
 * placed on it. Drag to turn it, wheel to move in and out.
 *
 * Drawn on a plain 2D canvas through a small camera of our own rather than
 * with a 3D library: it is one line and two markers, and that keeps the
 * installer, and the number of things that can break, as they were.
 */
export const TelemetryTrack3D: React.FC<TelemetryTrack3DProps> = ({
  lap,
  reference,
  colouring,
  carIndex,
  ghostIndex,
  fill = false,
}) => {
  const theme = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<{ x: number; y: number } | null>(null);
  const hasElevation = lap.world?.hasElevation ?? false;

  const [size, setSize] = useState({ width: DEFAULT_WIDTH, height: HEIGHT });
  const [exaggeration, setExaggeration] = useState(hasElevation ? 4 : 1);
  const points = useMemo(() => worldPoints(lap), [lap]);
  const [camera, setCamera] = useState<Camera>(() =>
    fitCamera(points, hasElevation ? 4 : 1),
  );

  // A different lap is a different circuit as far as the framing goes.
  useEffect(() => {
    const stretch = lap.world?.hasElevation ? 4 : 1;
    setExaggeration(stretch);
    setCamera(fitCamera(points, stretch));
  }, [lap, points]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const observer = new ResizeObserver(() => {
      if (host.clientWidth > 0 && host.clientHeight > 0) {
        setSize({ width: host.clientWidth, height: host.clientHeight });
      }
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) {
      return;
    }
    drawScene(ctx, {
      lap,
      reference,
      colouring,
      camera,
      viewport: size,
      exaggeration,
      carIndex,
      ghostIndex,
      colours: {
        background: theme.palette.background.default,
        shadow: theme.palette.text.secondary,
        start: theme.palette.text.primary,
      },
    });
  }, [
    lap,
    reference,
    colouring,
    camera,
    size,
    exaggeration,
    carIndex,
    ghostIndex,
    theme,
  ]);

  // The wheel needs a non-passive listener to stop the page scrolling under it.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return undefined;
    }
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setCamera((current) =>
        dolly(current, event.deltaY > 0 ? 1.12 : 1 / 1.12, 80, 60000),
      );
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  const reset = () => setCamera(fitCamera(points, exaggeration));

  if (points.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
        This lap has no position data to draw in 3D.
      </Typography>
    );
  }

  return (
    <Box data-testid="telemetry-track-3d">
      {!hasElevation ? (
        <Alert severity="info" sx={{ mb: 1 }} data-testid="no-elevation-note">
          This circuit’s heights are not stored yet, so it is drawn flat. Open
          the live view with the game running at this circuit once and its
          heights are kept for good.
        </Alert>
      ) : null}
      {/*
        The handlers sit on the box round the canvas, not on the canvas, which
        is an image as far as assistive technology is concerned.
      */}
      <Box
        ref={hostRef}
        data-testid="track-3d-host"
        sx={{
          width: '100%',
          height: fill ? 'calc(100vh - 340px)' : HEIGHT,
          minHeight: fill ? 420 : undefined,
          cursor: 'grab',
          touchAction: 'none',
          overflow: 'hidden',
          borderRadius: 1,
        }}
        onPointerDown={(event) => {
          dragging.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={(event) => {
          const last = dragging.current;
          if (!last) {
            return;
          }
          dragging.current = { x: event.clientX, y: event.clientY };
          setCamera((current) =>
            orbit(current, event.clientX - last.x, event.clientY - last.y),
          );
        }}
        onPointerUp={() => {
          dragging.current = null;
        }}
        onPointerLeave={() => {
          dragging.current = null;
        }}
        onDoubleClick={reset}
      >
        <canvas
          ref={canvasRef}
          width={size.width}
          height={size.height}
          data-testid="track-3d-canvas"
          aria-label="3D track view"
          style={{ width: '100%', height: '100%', display: 'block' }}
        />
      </Box>
      <Stack
        direction="row"
        spacing={2}
        alignItems="center"
        sx={{ px: 1, pt: 0.5 }}
      >
        <Typography variant="caption" sx={{ whiteSpace: 'nowrap' }}>
          Height ×{exaggeration}
        </Typography>
        <Slider
          size="small"
          min={1}
          max={10}
          step={1}
          value={exaggeration}
          disabled={!hasElevation}
          onChange={(_, value) => setExaggeration(value as number)}
          aria-label="Height exaggeration"
          sx={{ maxWidth: 220 }}
        />
        <Button size="small" onClick={reset}>
          Reset view
        </Button>
        <Typography variant="caption" color="text.secondary">
          Drag to turn · wheel to zoom
        </Typography>
      </Stack>
    </Box>
  );
};
