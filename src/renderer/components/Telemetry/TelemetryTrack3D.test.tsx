import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { TelemetryLapData } from '@/shared/telemetryLab';
import { fitCamera } from '../../utils/track3d';
import {
  SceneInput,
  TelemetryTrack3D,
  drawScene,
  worldPoints,
} from './TelemetryTrack3D';

const N = 90;

const lap = (hasElevation = true): TelemetryLapData => ({
  id: 'a.ld',
  lap: 1,
  lapTime: 60,
  step: 4,
  time: Array.from({ length: N }, (_, i) => i),
  channels: {
    speed: Array.from({ length: N }, (_, i) => 100 + i),
    throttle: Array.from({ length: N }, () => 100),
    brake: Array.from({ length: N }, () => 0),
  },
  path: { x: [], y: [] },
  world: {
    x: Array.from({ length: N }, (_, i) => 800 * Math.cos((i / N) * 6.28)),
    y: Array.from({ length: N }, (_, i) => (hasElevation ? i : 0)),
    z: Array.from({ length: N }, (_, i) => 500 * Math.sin((i / N) * 6.28)),
    hasElevation,
  },
});

const recordingContext = () => {
  const calls: Record<string, number> = {};
  const count = (name: string) =>
    jest.fn(() => {
      calls[name] = (calls[name] ?? 0) + 1;
    });
  const ctx = {
    fillRect: count('fillRect'),
    beginPath: count('beginPath'),
    moveTo: count('moveTo'),
    lineTo: count('lineTo'),
    stroke: count('stroke'),
    arc: count('arc'),
    fill: count('fill'),
    save: count('save'),
    restore: count('restore'),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    lineCap: 'butt',
  };
  return { ctx: ctx as never, calls };
};

const scene = (overrides: Partial<SceneInput> = {}): SceneInput => {
  const data = lap();
  return {
    lap: data,
    colouring: 'inputs',
    camera: fitCamera(worldPoints(data), 4),
    viewport: { width: 800, height: 500 },
    exaggeration: 4,
    carIndex: null,
    ghostIndex: null,
    colours: { background: '#000', shadow: '#888', start: '#fff' },
    ...overrides,
  };
};

describe('drawScene', () => {
  it('should clear the canvas to the background first', () => {
    const { ctx, calls } = recordingContext();

    drawScene(ctx, scene());

    expect(calls.fillRect).toBe(1);
  });

  it('should draw the racing line one piece at a time', () => {
    const { ctx, calls } = recordingContext();

    drawScene(ctx, scene());

    // The shadow stroke, the drop lines, and a stroke per piece of line.
    expect(calls.stroke).toBeGreaterThanOrEqual(N - 1);
  });

  it('should add posts down to the ground only when there is height to show', () => {
    const tall = recordingContext();
    const flat = recordingContext();

    drawScene(tall.ctx, scene());
    const flatLap = lap(false);
    drawScene(
      flat.ctx,
      scene({ lap: flatLap, camera: fitCamera(worldPoints(flatLap), 1) }),
    );

    expect(tall.calls.stroke).toBeGreaterThan(flat.calls.stroke);
  });

  it('should draw no car without a position for it', () => {
    const { ctx, calls } = recordingContext();

    drawScene(ctx, scene({ carIndex: null }));

    // Only the start-line dot.
    expect(calls.arc).toBe(1);
  });

  it('should draw the car on the line', () => {
    const { ctx, calls } = recordingContext();

    drawScene(ctx, scene({ carIndex: 10 }));

    expect(calls.arc).toBe(2);
  });

  it('should draw the ghost as well as the car', () => {
    const { ctx, calls } = recordingContext();

    drawScene(ctx, scene({ carIndex: 10, ghostIndex: 20, reference: lap() }));

    expect(calls.arc).toBe(3);
  });

  it('should draw no ghost when its index is off the lap', () => {
    const { ctx, calls } = recordingContext();

    drawScene(ctx, scene({ carIndex: 10, ghostIndex: 9999, reference: lap() }));

    expect(calls.arc).toBe(2);
  });

  it('should colour the line by speed when asked', () => {
    const { ctx } = recordingContext();
    const colours = new Set<string>();
    Object.defineProperty(ctx, 'strokeStyle', {
      set: (value: string) => {
        colours.add(value);
      },
      get: () => '',
    });

    drawScene(ctx, scene({ colouring: 'speed' }));

    expect(
      [...colours].filter((c) => c.startsWith('hsl')).length,
    ).toBeGreaterThan(3);
  });
});

describe('worldPoints', () => {
  it('should read the line out of a lap in the world', () => {
    expect(worldPoints(lap())).toHaveLength(N);
  });

  it('should give nothing for a lap with no world position', () => {
    const bare = { ...lap(), world: undefined };

    expect(worldPoints(bare)).toEqual([]);
  });
});

describe('TelemetryTrack3D', () => {
  let draws: jest.Mock;

  beforeEach(() => {
    draws = jest.fn();
    jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(() => {
        const { ctx } = recordingContext();
        draws();
        return ctx;
      });
  });

  it('should draw when it appears', () => {
    render(
      <TelemetryTrack3D
        lap={lap()}
        colouring="inputs"
        carIndex={3}
        ghostIndex={null}
      />,
    );

    expect(draws).toHaveBeenCalled();
    expect(screen.getByTestId('track-3d-canvas')).toBeInTheDocument();
  });

  it('should not warn about missing heights when it has them', () => {
    render(
      <TelemetryTrack3D
        lap={lap()}
        colouring="inputs"
        carIndex={null}
        ghostIndex={null}
      />,
    );

    expect(screen.queryByTestId('no-elevation-note')).toBeNull();
  });

  it('should say a circuit is drawn flat when its heights are not stored', () => {
    render(
      <TelemetryTrack3D
        lap={lap(false)}
        colouring="inputs"
        carIndex={null}
        ghostIndex={null}
      />,
    );

    expect(screen.getByTestId('no-elevation-note')).toHaveTextContent(
      /not stored yet/,
    );
    expect(screen.getByLabelText('Height exaggeration')).toBeDisabled();
  });

  it('should say so when the lap has no position at all', () => {
    render(
      <TelemetryTrack3D
        lap={{ ...lap(), world: undefined }}
        colouring="inputs"
        carIndex={null}
        ghostIndex={null}
      />,
    );

    expect(
      screen.getByText(/no position data to draw in 3D/),
    ).toBeInTheDocument();
  });

  it('should redraw when it is turned by dragging', () => {
    render(
      <TelemetryTrack3D
        lap={lap()}
        colouring="inputs"
        carIndex={null}
        ghostIndex={null}
      />,
    );
    const before = draws.mock.calls.length;
    const host = screen.getByTestId('track-3d-host');

    fireEvent(
      host,
      new MouseEvent('pointerdown', {
        bubbles: true,
        clientX: 100,
        clientY: 100,
      }),
    );
    fireEvent(
      host,
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 160,
        clientY: 120,
      }),
    );

    expect(draws.mock.calls.length).toBeGreaterThan(before);
  });

  it('should redraw when zoomed with the wheel, and not scroll the page', () => {
    render(
      <TelemetryTrack3D
        lap={lap()}
        colouring="inputs"
        carIndex={null}
        ghostIndex={null}
      />,
    );
    const before = draws.mock.calls.length;
    const wheel = new WheelEvent('wheel', {
      deltaY: 100,
      bubbles: true,
      cancelable: true,
    });

    act(() => {
      screen.getByTestId('track-3d-canvas').dispatchEvent(wheel);
    });

    expect(wheel.defaultPrevented).toBe(true);
    expect(draws.mock.calls.length).toBeGreaterThan(before);
  });

  it('should fill the height of the window when asked', () => {
    render(
      <TelemetryTrack3D
        fill
        lap={lap()}
        colouring="inputs"
        carIndex={null}
        ghostIndex={null}
      />,
    );

    expect(
      window.getComputedStyle(screen.getByTestId('track-3d-host')).height,
    ).toContain('100vh');
  });
});
