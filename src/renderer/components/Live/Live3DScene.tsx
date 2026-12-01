import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { FieldCar, TrailPoint } from '../../utils/liveScene';
import {
  Camera,
  Vec3,
  Viewport,
  dolly,
  fitCamera,
  orbit,
  project,
} from '../../utils/track3d';
import { CameraMode, cameraFor, carFootprint } from './IncidentScene3D';

/** Metres from the car for the follow and chase views. */
export const FOLLOW_DISTANCE = 240;
const DROP_EVERY = 25;
/** A click this close to a car picks it, in pixels. */
const PICK_RADIUS = 22;
/** A pointer that moved further than this between down and up was a drag. */
const DRAG_THRESHOLD = 4;

type Context2D = Pick<
  CanvasRenderingContext2D,
  | 'fillRect'
  | 'beginPath'
  | 'moveTo'
  | 'lineTo'
  | 'closePath'
  | 'stroke'
  | 'fill'
  | 'fillText'
  | 'save'
  | 'restore'
> & {
  fillStyle: CanvasRenderingContext2D['fillStyle'];
  strokeStyle: CanvasRenderingContext2D['strokeStyle'];
  lineWidth: CanvasRenderingContext2D['lineWidth'];
  globalAlpha: CanvasRenderingContext2D['globalAlpha'];
  lineCap: CanvasRenderingContext2D['lineCap'];
  font: CanvasRenderingContext2D['font'];
  textAlign: CanvasRenderingContext2D['textAlign'];
};

export interface FocusReadout {
  speedKph: number;
  gear: number;
}

export interface LiveSceneInput {
  track: Vec3[];
  field: FieldCar[];
  focusedSlotId?: number;
  focusReadout?: FocusReadout;
  trail: TrailPoint[];
  camera: Camera;
  viewport: Viewport;
  exaggeration: number;
  colourFor: (carClass: string) => string;
  colours: { background: string; track: string; text: string };
}

/** Where each car landed on the screen, for picking one with a click. */
export interface ScreenCar {
  slotId: number;
  x: number;
  y: number;
}

/** How much bigger than life a car is drawn, so a field is visible at all. */
export const carScale = (cameraDistance: number): number =>
  Math.min(16, Math.max(1, cameraDistance / 130));

const gearText = (gear: number): string =>
  gear < 0 ? 'R' : gear === 0 ? 'N' : `${gear}`;

/** Throttle green, brake red, neither grey. */
export const trailColour = (throttle: number, brake: number): string => {
  if (brake > 0.05) {
    return '#EF5350';
  }
  if (throttle > 0.05) {
    return '#66BB6A';
  }
  return '#9E9E9E';
};

/**
 * One frame of the live field: the circuit with its real heights, every car on
 * it as a translucent ghost, and the car in focus solid, with its speed and gear
 * on it and a trail behind it coloured by throttle and brake. Returns where each
 * car landed on screen. Exported so it can be tested against a recording
 * context.
 */
export const drawLiveScene = (
  ctx: Context2D,
  scene: LiveSceneInput,
): ScreenCar[] => {
  const { track, field, camera, viewport, exaggeration, colours } = scene;
  const to2d = (point: Vec3) => project(point, camera, viewport, exaggeration);

  ctx.fillStyle = colours.background;
  ctx.fillRect(0, 0, viewport.width, viewport.height);

  const line = track.map(to2d);
  const shadow = track.map((point) => to2d({ ...point, y: 0 }));

  // The circuit's shadow on the ground, and posts down from it now and then, so
  // a raised line does not float and the hills can be read.
  ctx.save();
  ctx.strokeStyle = colours.track;
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.18;
  ctx.lineWidth = 2;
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
  if (exaggeration > 0) {
    ctx.globalAlpha = 0.1;
    for (let i = 0; i < line.length; i += DROP_EVERY) {
      const top = line[i];
      const bottom = shadow[i];
      if (top && bottom) {
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(bottom.x, bottom.y);
        ctx.stroke();
      }
    }
  }

  // The circuit itself.
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 5;
  ctx.beginPath();
  pen = false;
  line.forEach((at) => {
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
  ctx.restore();

  // The focused car's trail, coloured by what the driver was doing.
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = 4;
  for (let i = 1; i < scene.trail.length; i += 1) {
    const from = to2d(scene.trail[i - 1]);
    const to = to2d(scene.trail[i]);
    if (from && to) {
      ctx.strokeStyle = trailColour(
        scene.trail[i].throttle,
        scene.trail[i].brake,
      );
      ctx.globalAlpha = 0.25 + 0.75 * (i / scene.trail.length);
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    }
  }
  ctx.restore();

  const scale = carScale(camera.distance);
  const landed: ScreenCar[] = [];
  const drawOrder = [...field].sort(
    (a, b) =>
      Number(a.slotId === scene.focusedSlotId) -
      Number(b.slotId === scene.focusedSlotId),
  );

  drawOrder.forEach((car) => {
    const focused = car.slotId === scene.focusedSlotId;
    const { state } = car;
    const at = to2d({ x: state.x, y: state.y, z: state.z });
    if (!at) {
      return;
    }
    landed.push({ slotId: car.slotId, x: at.x, y: at.y });

    const outline = carFootprint(state, 0, scale).map(to2d);
    if (outline.every((corner) => corner !== null)) {
      ctx.save();
      ctx.globalAlpha = focused ? 1 : car.onTrack ? 0.55 : 0.3;
      ctx.fillStyle = scene.colourFor(car.carClass);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = focused ? 3 : 1;
      ctx.beginPath();
      outline.forEach((corner, i) => {
        if (i === 0) {
          ctx.moveTo(corner!.x, corner!.y);
        } else {
          ctx.lineTo(corner!.x, corner!.y);
        }
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    const label = to2d({
      x: state.x,
      y: state.y + 7 * scale,
      z: state.z,
    });
    if (label) {
      ctx.save();
      ctx.fillStyle = colours.text;
      ctx.textAlign = 'center';
      if (focused) {
        ctx.font = 'bold 14px sans-serif';
        const readout = scene.focusReadout;
        ctx.fillText(
          readout
            ? `#${car.label}  P${car.position}  ${Math.round(readout.speedKph)} km/h · G${gearText(readout.gear)}`
            : `#${car.label}  P${car.position}`,
          label.x,
          label.y,
        );
      } else {
        ctx.font = '11px sans-serif';
        ctx.globalAlpha = 0.8;
        ctx.fillText(`#${car.label}`, label.x, label.y);
      }
      ctx.restore();
    }
  });

  return landed;
};

interface Live3DSceneProps {
  track: Vec3[];
  field: FieldCar[];
  focusedSlotId?: number;
  focusReadout?: FocusReadout;
  trail: TrailPoint[];
  mode: CameraMode;
  exaggeration: number;
  colourFor: (carClass: string) => string;
  onPick: (slotId: number) => void;
  children?: React.ReactNode;
}

/**
 * The live field in 3D. Drag to turn the view, wheel to move in and out, click a
 * car to put the camera and the telemetry on it. The camera modes follow the
 * focused car (from behind, above, or free) or look over the whole circuit.
 */
export const Live3DScene: React.FC<Live3DSceneProps> = ({
  track,
  field,
  focusedSlotId,
  focusReadout,
  trail,
  mode,
  exaggeration,
  colourFor,
  onPick,
  children,
}) => {
  const theme = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<{ x: number; y: number; moved: number } | null>(null);
  const landed = useRef<ScreenCar[]>([]);
  const [size, setSize] = useState({ width: 1000, height: 600 });

  const fitted = useMemo(
    () => fitCamera(track, exaggeration, 0.6, 0.62),
    [track, exaggeration],
  );
  const [view, setView] = useState<Camera>(fitted);

  const focused = field.find((car) => car.slotId === focusedSlotId);

  // Reframe when the circuit changes, the camera mode does, or a car comes into
  // or goes out of focus. Follow and chase only move in close when there is a
  // car to be close to; with none, they show the whole circuit.
  const hasFocus = focused !== undefined;
  useEffect(() => {
    const following = (mode === 'follow' || mode === 'chase') && hasFocus;
    setView((current) => ({
      ...current,
      distance: following ? FOLLOW_DISTANCE : fitted.distance,
    }));
  }, [mode, hasFocus, fitted.distance]);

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
        dolly(current, event.deltaY > 0 ? 1.12 : 1 / 1.12, 30, 60000),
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
    landed.current = drawLiveScene(ctx, {
      track,
      field,
      focusedSlotId,
      focusReadout,
      trail,
      camera: cameraFor(
        view,
        mode,
        fitted.target,
        focused ? { ...focused.state } : null,
        0,
      ),
      viewport: size,
      exaggeration,
      colourFor,
      colours: {
        background: theme.palette.background.default,
        track: theme.palette.text.secondary,
        text: theme.palette.text.primary,
      },
    });
  }, [
    track,
    field,
    focusedSlotId,
    focusReadout,
    trail,
    view,
    mode,
    fitted.target,
    focused,
    size,
    exaggeration,
    colourFor,
    theme,
  ]);

  return (
    <Box
      ref={hostRef}
      data-testid="live-3d-host"
      sx={{
        position: 'relative',
        width: '100%',
        height: '100%',
        minHeight: 360,
        cursor: 'grab',
        touchAction: 'none',
        overflow: 'hidden',
        borderRadius: 1,
      }}
      onPointerDown={(event) => {
        dragging.current = { x: event.clientX, y: event.clientY, moved: 0 };
      }}
      onPointerMove={(event) => {
        const last = dragging.current;
        if (!last) {
          return;
        }
        const dx = event.clientX - last.x;
        const dy = event.clientY - last.y;
        dragging.current = {
          x: event.clientX,
          y: event.clientY,
          moved: last.moved + Math.abs(dx) + Math.abs(dy),
        };
        setView((current) => orbit(current, dx, dy));
      }}
      onPointerUp={(event) => {
        const last = dragging.current;
        dragging.current = null;
        if (!last || last.moved > DRAG_THRESHOLD) {
          return;
        }
        // A click, not a drag: pick the nearest car under it.
        const box = event.currentTarget.getBoundingClientRect();
        const x = event.clientX - box.left;
        const y = event.clientY - box.top;
        let best: ScreenCar | undefined;
        let bestDistance = PICK_RADIUS;
        landed.current.forEach((car) => {
          const distance = Math.hypot(car.x - x, car.y - y);
          if (distance <= bestDistance) {
            best = car;
            bestDistance = distance;
          }
        });
        if (best) {
          onPick(best.slotId);
        }
      }}
      onPointerLeave={() => {
        dragging.current = null;
      }}
    >
      <canvas
        ref={canvasRef}
        width={size.width}
        height={size.height}
        data-testid="live-3d-canvas"
        aria-label="Live 3D map of the field"
        style={{ width: '100%', height: '100%', display: 'block' }}
      />
      {/* Overlays take no clicks of their own, so dragging under them works. */}
      <Box sx={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        {children}
      </Box>
    </Box>
  );
};
