import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { FieldCar, TrailPoint } from '../../utils/liveScene';
import { fitCamera } from '../../utils/track3d';
import {
  LiveSceneInput,
  Live3DScene,
  carScale,
  drawLiveScene,
  trailColour,
} from './Live3DScene';

const track = Array.from({ length: 60 }, (_, i) => ({
  x: 500 * Math.cos((i / 60) * 6.28),
  y: i / 4,
  z: 500 * Math.sin((i / 60) * 6.28),
}));

const car = (slotId: number, index: number, onTrack = true): FieldCar => ({
  slotId,
  label: String(slotId),
  carClass: 'HY',
  position: slotId,
  onTrack,
  state: {
    x: track[index].x,
    y: track[index].y,
    z: track[index].z,
    speed: 50,
    throttle: 0,
    brake: 0,
    steering: 0,
    heading: 0,
    lapDist: 0,
  },
});

const FIELD = [car(1, 0), car(2, 20), car(3, 40)];

const recordingContext = () => {
  const calls: Record<string, number> = {};
  const texts: string[] = [];
  const count = (name: string) =>
    jest.fn(() => {
      calls[name] = (calls[name] ?? 0) + 1;
    });
  return {
    calls,
    texts,
    ctx: {
      fillRect: count('fillRect'),
      beginPath: count('beginPath'),
      moveTo: count('moveTo'),
      lineTo: count('lineTo'),
      closePath: count('closePath'),
      stroke: count('stroke'),
      fill: count('fill'),
      fillText: jest.fn((text: string) => {
        texts.push(text);
      }),
      save: count('save'),
      restore: count('restore'),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      globalAlpha: 1,
      lineCap: 'butt',
      font: '',
      textAlign: 'left',
    } as never,
  };
};

const scene = (overrides: Partial<LiveSceneInput> = {}): LiveSceneInput => ({
  track,
  field: FIELD,
  trail: [],
  camera: fitCamera(track, 3, 0.6, 0.62),
  viewport: { width: 1000, height: 600 },
  exaggeration: 3,
  colourFor: () => '#4FC3F7',
  colours: { background: '#000', track: '#888', text: '#fff' },
  ...overrides,
});

describe('drawLiveScene', () => {
  it('should draw every car on the circuit', () => {
    const { ctx, calls } = recordingContext();

    drawLiveScene(ctx, scene());

    expect(calls.fill).toBe(3);
  });

  it('should only number a car that is not in focus', () => {
    const { ctx, texts } = recordingContext();

    drawLiveScene(ctx, scene());

    expect(texts).toEqual(expect.arrayContaining(['#1', '#2', '#3']));
    expect(texts.some((text) => text.includes('km/h'))).toBe(false);
  });

  it('should put the focused car’s speed and gear on it', () => {
    const { ctx, texts } = recordingContext();

    drawLiveScene(
      ctx,
      scene({ focusedSlotId: 2, focusReadout: { speedKph: 243.6, gear: 5 } }),
    );

    expect(texts).toContain('#2  P2  244 km/h · G5');
  });

  it('should name the focused car without a reading yet', () => {
    const { ctx, texts } = recordingContext();

    drawLiveScene(ctx, scene({ focusedSlotId: 2 }));

    expect(texts).toContain('#2  P2');
  });

  it('should write a gear of reverse and neutral as letters', () => {
    const reverse = recordingContext();
    const neutral = recordingContext();

    drawLiveScene(
      reverse.ctx,
      scene({ focusedSlotId: 1, focusReadout: { speedKph: 5, gear: -1 } }),
    );
    drawLiveScene(
      neutral.ctx,
      scene({ focusedSlotId: 1, focusReadout: { speedKph: 0, gear: 0 } }),
    );

    expect(reverse.texts.some((text) => text.endsWith('GR'))).toBe(true);
    expect(neutral.texts.some((text) => text.endsWith('GN'))).toBe(true);
  });

  it('should draw the trail behind the focused car', () => {
    const bare = recordingContext();
    const trailed = recordingContext();
    const trail: TrailPoint[] = Array.from({ length: 10 }, (_, i) => ({
      x: track[i].x,
      y: track[i].y,
      z: track[i].z,
      throttle: 1,
      brake: 0,
    }));

    drawLiveScene(bare.ctx, scene());
    drawLiveScene(trailed.ctx, scene({ trail }));

    expect(trailed.calls.stroke).toBeGreaterThan(bare.calls.stroke);
  });

  it('should say where every car landed on the screen', () => {
    const { ctx } = recordingContext();

    const landed = drawLiveScene(ctx, scene());

    expect(landed.map((entry) => entry.slotId).sort()).toEqual([1, 2, 3]);
    landed.forEach((entry) => {
      expect(Number.isFinite(entry.x)).toBe(true);
      expect(Number.isFinite(entry.y)).toBe(true);
    });
  });

  it('should draw nothing for the cars when there are none', () => {
    const { ctx, calls } = recordingContext();

    expect(drawLiveScene(ctx, scene({ field: [] }))).toEqual([]);
    expect(calls.fill ?? 0).toBe(0);
  });
});

describe('trailColour and carScale', () => {
  it('should colour braking, throttle and coasting apart', () => {
    expect(
      new Set([trailColour(0, 1), trailColour(1, 0), trailColour(0, 0)]).size,
    ).toBe(3);
  });

  it('should call it braking even with some throttle held', () => {
    expect(trailColour(0.5, 0.8)).toBe(trailColour(0, 0.8));
  });

  it('should draw a car larger the further the camera is, within limits', () => {
    expect(carScale(100)).toBe(1);
    expect(carScale(1300)).toBeCloseTo(10, 5);
    expect(carScale(1_000_000)).toBe(16);
  });
});

describe('Live3DScene', () => {
  beforeEach(() => {
    jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(() => recordingContext().ctx);
  });

  const renderScene = (
    props: Partial<React.ComponentProps<typeof Live3DScene>> = {},
  ) => {
    const onPick = jest.fn();
    render(
      <Live3DScene
        track={track}
        field={FIELD}
        trail={[]}
        mode="follow"
        exaggeration={3}
        colourFor={() => '#4FC3F7'}
        onPick={onPick}
        focusedSlotId={props.focusedSlotId}
      />,
    );
    const host = screen.getByTestId('live-3d-host');
    host.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 1000, height: 600 }) as DOMRect;
    return { onPick, host };
  };

  const click = (host: Element, x: number, y: number) => {
    fireEvent(
      host,
      new MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y }),
    );
    fireEvent(
      host,
      new MouseEvent('pointerup', { bubbles: true, clientX: x, clientY: y }),
    );
  };

  it('should pick the focused car when clicked, which the camera keeps at the middle', () => {
    const { onPick, host } = renderScene({ focusedSlotId: 2 });

    click(host, 500, 300);

    expect(onPick).toHaveBeenCalledWith(2);
  });

  it('should pick nothing when the click is nowhere near a car', () => {
    const { onPick, host } = renderScene({ focusedSlotId: 2 });

    click(host, 20, 20);

    expect(onPick).not.toHaveBeenCalled();
  });

  it('should not pick after a drag', () => {
    const { onPick, host } = renderScene({ focusedSlotId: 2 });

    fireEvent(
      host,
      new MouseEvent('pointerdown', {
        bubbles: true,
        clientX: 500,
        clientY: 300,
      }),
    );
    fireEvent(
      host,
      new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 540,
        clientY: 330,
      }),
    );
    fireEvent(
      host,
      new MouseEvent('pointerup', {
        bubbles: true,
        clientX: 540,
        clientY: 330,
      }),
    );

    expect(onPick).not.toHaveBeenCalled();
  });

  it('should draw its canvas', () => {
    renderScene();

    expect(screen.getByTestId('live-3d-canvas')).toBeInTheDocument();
  });
});
