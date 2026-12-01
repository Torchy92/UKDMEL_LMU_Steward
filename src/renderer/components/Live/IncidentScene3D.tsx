import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import {
  CarState,
  SceneCar,
  carAt,
  groundLevel,
  scenePoints,
  separation,
} from '../../utils/incidentScene';
import {
  Camera,
  Vec3,
  Viewport,
  dolly,
  fitCamera,
  orbit,
  project,
} from '../../utils/track3d';

export type CameraMode = 'free' | 'top' | 'follow' | 'chase';

/** Metres of nose and half-width of the car shape drawn on the ground. */
const NOSE = 4.5;
const TAIL = 2;
const HALF_WIDTH = 1;
/** The track outline is only drawn this far from the action, to stay legible. */
const TRACK_RADIUS = 400;
const MIN_DISTANCE = 12;
const MAX_DISTANCE = 4000;

type Context2D = Pick<
  CanvasRenderingContext2D,
  | 'fillRect'
  | 'beginPath'
  | 'moveTo'
  | 'lineTo'
  | 'closePath'
  | 'stroke'
  | 'fill'
  | 'arc'
  | 'fillText'
  | 'save'
  | 'restore'
> & {
  fillStyle: CanvasRenderingContext2D['fillStyle'];
  strokeStyle: CanvasRenderingContext2D['strokeStyle'];
  lineWidth: CanvasRenderingContext2D['lineWidth'];
  globalAlpha: CanvasRenderingContext2D['globalAlpha'];
  font: CanvasRenderingContext2D['font'];
  textAlign: CanvasRenderingContext2D['textAlign'];
  lineCap: CanvasRenderingContext2D['lineCap'];
};

export interface IncidentSceneInput {
  cars: SceneCar[];
  /** Seconds relative to the contact. */
  time: number;
  /** The circuit's racing line, for context; may be empty. */
  track: Vec3[];
  /** Height to treat as the ground. */
  floor: number;
  camera: Camera;
  viewport: Viewport;
  colours: { background: string; track: string; text: string };
}

/** The footprint of a car on the ground, as four points, facing its heading. */
export const carFootprint = (
  state: CarState,
  floor: number,
  /** How much larger than life to draw it; 1 is true size. */
  scale = 1,
): Vec3[] => {
  const forward = { x: Math.sin(state.heading), z: Math.cos(state.heading) };
  const side = { x: forward.z, z: -forward.x };
  const base = { x: state.x, y: state.y - floor, z: state.z };
  const at = (ahead: number, across: number): Vec3 => ({
    x: base.x + (forward.x * ahead + side.x * across) * scale,
    y: base.y,
    z: base.z + (forward.z * ahead + side.z * across) * scale,
  });
  return [
    at(NOSE, 0),
    at(-TAIL, HALF_WIDTH),
    at(-TAIL * 0.4, 0),
    at(-TAIL, -HALF_WIDTH),
  ];
};

const lines = (
  ctx: Context2D,
  points: Array<{ x: number; y: number } | null>,
): void => {
  ctx.beginPath();
  let pen = false;
  points.forEach((at) => {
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
};

/**
 * One frame of an incident: the circuit near it, each car's path (bright where
 * it has been, faint where it is yet to go), the cars themselves facing the way
 * they travel, the contact point, and the gap between the first two cars.
 * Exported so it can be tested against a recording context.
 */
export const drawIncidentScene = (
  ctx: Context2D,
  scene: IncidentSceneInput,
): void => {
  const { cars, time, track, floor, camera, viewport, colours } = scene;
  const to2d = (point: Vec3) => project(point, camera, viewport);

  ctx.fillStyle = colours.background;
  ctx.fillRect(0, 0, viewport.width, viewport.height);

  // The circuit, only near the incident.
  const focus = carAt(cars[0]?.frames ?? [], 0);
  if (track.length > 1 && focus) {
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = colours.track;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    lines(
      ctx,
      track.map((point) =>
        Math.hypot(point.x - focus.x, point.z - focus.z) <= TRACK_RADIUS
          ? to2d({ ...point, y: point.y - floor })
          : null,
      ),
    );
    ctx.restore();
  }

  cars.forEach((car) => {
    const now = carAt(car.frames, time);
    if (!now) {
      return;
    }
    const path = car.frames.map((frame) =>
      to2d({ x: frame.x, y: frame.y - floor, z: frame.z }),
    );
    const passed = car.frames.filter((frame) => frame.t <= time).length;

    ctx.save();
    ctx.strokeStyle = car.colour;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.25;
    lines(ctx, path);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 3;
    lines(ctx, path.slice(0, Math.max(0, passed)));
    ctx.restore();

    const outline = carFootprint(now, floor).map(to2d);
    if (outline.every((point) => point !== null)) {
      ctx.save();
      ctx.fillStyle = car.colour;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      outline.forEach((point, index) => {
        if (index === 0) {
          ctx.moveTo(point!.x, point!.y);
        } else {
          ctx.lineTo(point!.x, point!.y);
        }
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    const label = to2d({ x: now.x, y: now.y - floor + 3, z: now.z });
    if (label) {
      ctx.save();
      ctx.fillStyle = colours.text;
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        `${car.label}  ${Math.round(now.speed * 3.6)} km/h`,
        label.x,
        label.y,
      );
      ctx.restore();
    }
  });

  // Where contact happened, always shown, so a scrub can be judged against it.
  const first = cars[0] ? carAt(cars[0].frames, 0) : null;
  const second = cars[1] ? carAt(cars[1].frames, 0) : null;
  if (first) {
    const contact = second
      ? {
          x: (first.x + second.x) / 2,
          y: (first.y + second.y) / 2 - floor,
          z: (first.z + second.z) / 2,
        }
      : { x: first.x, y: first.y - floor, z: first.z };
    const at = to2d(contact);
    if (at) {
      ctx.save();
      ctx.strokeStyle = time >= 0 ? '#EF5350' : '#FFFFFF';
      ctx.lineWidth = time >= 0 ? 3 : 1.5;
      ctx.globalAlpha = time >= 0 ? 1 : 0.6;
      ctx.beginPath();
      ctx.arc(at.x, at.y, Math.max(8, at.scale * 3), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // The gap between the first two cars, as a line with its length.
  const a = cars[0] ? carAt(cars[0].frames, time) : null;
  const b = cars[1] ? carAt(cars[1].frames, time) : null;
  if (a && b) {
    const from = to2d({ x: a.x, y: a.y - floor + 0.5, z: a.z });
    const end = to2d({ x: b.x, y: b.y - floor + 0.5, z: b.z });
    if (from && end) {
      const gap = separation(a, b);
      ctx.save();
      ctx.strokeStyle = gap < 2 ? '#EF5350' : '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.8;
      lines(ctx, [from, end]);
      ctx.fillStyle = colours.text;
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        `${gap.toFixed(1)} m`,
        (from.x + end.x) / 2,
        (from.y + end.y) / 2 - 6,
      );
      ctx.restore();
    }
  }
};

/**
 * The camera for a mode. Free and top look at the contact; follow and chase are
 * tied to a car and move with it — chase also turns to face the way it goes.
 */
export const cameraFor = (
  base: Camera,
  mode: CameraMode,
  contact: Vec3,
  followed: { x: number; y: number; z: number; heading: number } | null,
  floor: number,
): Camera => {
  if (mode === 'top') {
    return { ...base, yaw: 0, pitch: (88 * Math.PI) / 180, target: contact };
  }
  if ((mode === 'follow' || mode === 'chase') && followed) {
    const target = { x: followed.x, y: followed.y - floor, z: followed.z };
    return mode === 'chase'
      ? { ...base, target, yaw: -followed.heading, pitch: (18 * Math.PI) / 180 }
      : { ...base, target };
  }
  return { ...base, target: contact };
};

interface IncidentScene3DProps {
  cars: SceneCar[];
  time: number;
  track: Vec3[];
  mode: CameraMode;
  /** Which car follow and chase stay with. */
  followIndex: number;
}

/**
 * The incident in 3D. Drag to turn the view, wheel to move in and out; the
 * camera mode picks between a free view of the contact, straight down, and
 * following or chasing one of the cars.
 */
export const IncidentScene3D: React.FC<IncidentScene3DProps> = ({
  cars,
  time,
  track,
  mode,
  followIndex,
}) => {
  const theme = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<{ x: number; y: number } | null>(null);
  const [size, setSize] = useState({ width: 900, height: 520 });

  const floor = useMemo(() => groundLevel(cars), [cars]);
  const contact = useMemo<Vec3>(() => {
    const first = cars[0] ? carAt(cars[0].frames, 0) : null;
    const second = cars[1] ? carAt(cars[1].frames, 0) : null;
    if (!first) {
      return { x: 0, y: 0, z: 0 };
    }
    const other = second ?? first;
    return {
      x: (first.x + other.x) / 2,
      y: (first.y + other.y) / 2 - floor,
      z: (first.z + other.z) / 2,
    };
  }, [cars, floor]);

  const [view, setView] = useState<Camera>(() => {
    const fitted = fitCamera(scenePoints(cars, floor), 1, 0.7, 0.6);
    return { ...fitted, distance: Math.max(MIN_DISTANCE * 3, fitted.distance) };
  });

  // A different incident is framed afresh.
  useEffect(() => {
    const fitted = fitCamera(scenePoints(cars, floor), 1, 0.7, 0.6);
    setView({
      ...fitted,
      distance: Math.max(MIN_DISTANCE * 3, fitted.distance),
    });
  }, [cars, floor]);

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
    const canvas = canvasRef.current;
    if (!canvas) {
      return undefined;
    }
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setView((current) =>
        dolly(
          current,
          event.deltaY > 0 ? 1.12 : 1 / 1.12,
          MIN_DISTANCE,
          MAX_DISTANCE,
        ),
      );
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) {
      return;
    }
    const followed = cars[followIndex]
      ? carAt(cars[followIndex].frames, time)
      : null;
    drawIncidentScene(ctx, {
      cars,
      time,
      track,
      floor,
      camera: cameraFor(view, mode, contact, followed, floor),
      viewport: size,
      colours: {
        background: theme.palette.background.default,
        track: theme.palette.text.secondary,
        text: theme.palette.text.primary,
      },
    });
  }, [cars, time, track, floor, view, mode, contact, followIndex, size, theme]);

  return (
    <Box
      ref={hostRef}
      data-testid="incident-scene-host"
      sx={{
        width: '100%',
        height: '100%',
        minHeight: 320,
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
        setView((current) =>
          orbit(current, event.clientX - last.x, event.clientY - last.y),
        );
      }}
      onPointerUp={() => {
        dragging.current = null;
      }}
      onPointerLeave={() => {
        dragging.current = null;
      }}
    >
      <canvas
        ref={canvasRef}
        width={size.width}
        height={size.height}
        data-testid="incident-scene-canvas"
        aria-label="3D view of the incident"
        style={{ width: '100%', height: '100%', display: 'block' }}
      />
    </Box>
  );
};
