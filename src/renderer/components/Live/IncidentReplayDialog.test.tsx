import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { LiveIncidentFrame } from '@types';
import { SceneCar } from '../../utils/incidentScene';
import { fitCamera } from '../../utils/track3d';
import {
  IncidentSceneInput,
  cameraFor,
  carFootprint,
  drawIncidentScene,
} from './IncidentScene3D';
import {
  IncidentReplayDialog,
  STEP_SECONDS,
  sceneCarsFor,
} from './IncidentReplayDialog';
import { LiveIncident, LiveIncidentTrace } from './liveFixtures';

const frames = (
  startZ: number,
  speed: number,
  x: number,
): LiveIncidentFrame[] =>
  Array.from({ length: 41 }, (_, i) => {
    const t = Math.round((-2 + i * 0.1) * 10) / 10;
    return {
      t,
      x,
      y: 3,
      z: startZ + speed * t,
      vx: 0,
      vy: 0,
      vz: speed,
      speed,
      yaw: 0,
      throttle: 0.8,
      brake: t > 0 ? 1 : 0,
      steering: 0.5,
      lapDist: 500 + speed * t,
      pathLateral: 0,
      trackEdge: 5,
      flag: 0,
      sector: 1,
      lap: 4,
    };
  });

const INCIDENT = {
  id: 'inc-1',
  etSeconds: 600,
  timestampLabel: '10:00',
  lapLabel: 'Lap 4',
  classification: 'CONTACT',
  drivers: [
    {
      steamId: 'a',
      slotId: 1,
      displayName: 'Driver A',
      carNumber: '7',
      carClass: 'HY',
    },
    {
      steamId: 'b',
      slotId: 2,
      displayName: 'Driver B',
      carNumber: '12',
      carClass: 'HY',
    },
  ],
  evidence: { cars: [], trackPositionLabel: 'S2 · 1,240 m' },
  hasTrace: true,
  state: 'NEW',
} as unknown as LiveIncident;

const TRACES: LiveIncidentTrace[] = [
  { steamId: 'a', displayName: 'Driver A', frames: frames(-20, 50, 0) },
  { steamId: 'b', displayName: 'Driver B', frames: frames(0, 40, 1.5) },
];

const recordingContext = () => {
  const calls: Record<string, number> = {};
  const count = (name: string) =>
    jest.fn(() => {
      calls[name] = (calls[name] ?? 0) + 1;
    });
  return {
    calls,
    ctx: {
      fillRect: count('fillRect'),
      beginPath: count('beginPath'),
      moveTo: count('moveTo'),
      lineTo: count('lineTo'),
      closePath: count('closePath'),
      stroke: count('stroke'),
      fill: count('fill'),
      arc: count('arc'),
      fillText: count('fillText'),
      save: count('save'),
      restore: count('restore'),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      globalAlpha: 1,
      font: '',
      textAlign: 'left',
      lineCap: 'butt',
    } as never,
  };
};

interface OpenOptions {
  traces?: LiveIncidentTrace[] | undefined;
  loading?: boolean;
  onClose?: () => void;
  onRewatch?: () => void;
}

const open = (options: OpenOptions = {}) =>
  render(
    <IncidentReplayDialog
      open
      incident={INCIDENT}
      traces={'traces' in options ? options.traces : TRACES}
      loading={options.loading ?? false}
      track={[]}
      onClose={options.onClose ?? jest.fn()}
      onRewatch={options.onRewatch}
    />,
  );

beforeEach(() => {
  jest
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation(() => recordingContext().ctx);
});

describe('sceneCarsFor', () => {
  it('should label each car by its number and colour them apart', () => {
    const cars = sceneCarsFor(INCIDENT, TRACES);

    expect(cars.map((car) => car.label)).toEqual(['#7', '#12']);
    expect(new Set(cars.map((car) => car.colour)).size).toBe(2);
  });

  it('should fall back to the driver’s name for a car that is not a listed party', () => {
    const cars = sceneCarsFor(INCIDENT, [
      { steamId: 'zz', displayName: 'Someone', frames: [] },
    ]);

    expect(cars[0].label).toBe('Someone');
  });
});

describe('IncidentReplayDialog', () => {
  it('should open on the moment of contact', () => {
    open();

    expect(screen.getByTestId('incident-time')).toHaveTextContent('+0.00 s');
  });

  it('should show each car’s speed at the playhead', () => {
    open();

    expect(screen.getByTestId('incident-speed-a')).toHaveTextContent(
      '180 km/h',
    );
    expect(screen.getByTestId('incident-speed-b')).toHaveTextContent(
      '144 km/h',
    );
  });

  it('should show the gap between the cars, and that one is closing on the other', () => {
    open();

    expect(screen.getByTestId('incident-gap')).toHaveTextContent('m apart');
    expect(screen.getByTestId('incident-closing')).toHaveTextContent(
      'Closing at 36 km/h',
    );
  });

  it('should say how close the cars came and when', () => {
    open();

    expect(screen.getByTestId('incident-closest')).toHaveTextContent(/Closest/);
  });

  it('should step a tenth of a second at a time', () => {
    open();

    fireEvent.click(screen.getByLabelText('Forward one step'));
    expect(screen.getByTestId('incident-time')).toHaveTextContent(
      `+${STEP_SECONDS.toFixed(2)} s`,
    );

    fireEvent.click(screen.getByLabelText('Back one step'));
    fireEvent.click(screen.getByLabelText('Back one step'));
    expect(screen.getByTestId('incident-time')).toHaveTextContent(
      `−${STEP_SECONDS.toFixed(2)} s`,
    );
  });

  it('should jump back to the contact', () => {
    open();
    fireEvent.click(screen.getByLabelText('Forward one step'));
    fireEvent.click(screen.getByLabelText('Forward one step'));

    fireEvent.click(screen.getByRole('button', { name: 'Contact' }));

    expect(screen.getByTestId('incident-time')).toHaveTextContent('+0.00 s');
  });

  it('should step with the arrow keys and play with space', () => {
    open();

    fireEvent.keyDown(screen.getByTestId('incident-replay'), {
      key: 'ArrowRight',
    });
    expect(screen.getByTestId('incident-time')).toHaveTextContent('+0.10 s');

    fireEvent.keyDown(screen.getByTestId('incident-replay'), { key: ' ' });
    expect(screen.getByLabelText('Pause incident')).toBeInTheDocument();
  });

  it('should play, moving the playhead, and pause', () => {
    jest.useFakeTimers();
    open();

    fireEvent.click(screen.getByLabelText('Play incident'));
    act(() => {
      jest.advanceTimersByTime(1000);
    });

    expect(screen.getByTestId('incident-time')).toHaveTextContent('+1.0');
    fireEvent.click(screen.getByLabelText('Pause incident'));
    expect(screen.getByLabelText('Play incident')).toBeInTheDocument();
    jest.useRealTimers();
  });

  it('should jump to where the timeline is clicked', () => {
    open();
    const timeline = screen.getByTestId('incident-timeline');
    timeline.getBoundingClientRect = () =>
      ({ left: 0, width: 1000, top: 0, height: 64 }) as DOMRect;

    fireEvent.click(timeline, { clientX: 0 });

    // The far left of the window is two seconds before the contact.
    expect(screen.getByTestId('incident-time')).toHaveTextContent('−2.00 s');
  });

  it('should mark the contact and the playhead on the timeline', () => {
    open();

    expect(screen.getByTestId('timeline-contact')).toBeInTheDocument();
    expect(screen.getByTestId('timeline-playhead')).toBeInTheDocument();
  });

  it('should show the steering wheel for each car', () => {
    open();

    // Half lock to the right is 90 degrees.
    expect(
      screen.getByTestId('incident-wheel-a').getAttribute('transform'),
    ).toBe('rotate(90)');
  });

  it('should offer the camera, and which car to follow only when following', () => {
    open();

    expect(screen.queryByLabelText('Car to follow')).toBeNull();

    fireEvent.click(screen.getByText('Follow'));

    expect(screen.getByLabelText('Car to follow')).toBeInTheDocument();
  });

  it('should close', () => {
    const onClose = jest.fn();
    open({ onClose });

    fireEvent.click(screen.getByLabelText('Close 3D replay'));

    expect(onClose).toHaveBeenCalled();
  });

  it('should rewatch in the game when it can', () => {
    const onRewatch = jest.fn();
    open({ onRewatch });

    fireEvent.click(screen.getByText('Rewatch in game'));

    expect(onRewatch).toHaveBeenCalled();
  });

  it('should not offer to rewatch in the game when it cannot', () => {
    open();

    expect(screen.queryByText('Rewatch in game')).toBeNull();
  });

  it('should say it is loading while the captured window is fetched', () => {
    open({ traces: undefined, loading: true });

    expect(screen.getByTestId('incident-empty')).toHaveTextContent(/Loading/);
  });

  it('should say when an incident has no captured window', () => {
    open({ traces: undefined, loading: false });

    expect(screen.getByTestId('incident-empty')).toHaveTextContent(
      /No captured window/,
    );
  });
});

describe('drawIncidentScene', () => {
  const cars: SceneCar[] = sceneCarsFor(INCIDENT, TRACES);
  const scene = (
    overrides: Partial<IncidentSceneInput> = {},
  ): IncidentSceneInput => ({
    cars,
    time: 0,
    track: [],
    floor: 3,
    camera: fitCamera(
      cars.flatMap((car) =>
        car.frames.map((f) => ({ x: f.x, y: f.y - 3, z: f.z })),
      ),
      1,
      0.7,
      0.6,
    ),
    viewport: { width: 900, height: 520 },
    colours: { background: '#000', track: '#888', text: '#fff' },
    ...overrides,
  });

  it('should draw a footprint for each car, and label it', () => {
    const { ctx, calls } = recordingContext();

    drawIncidentScene(ctx, scene());

    expect(calls.fill).toBe(2);
    // One speed label per car and the gap between them.
    expect(calls.fillText).toBe(3);
  });

  it('should draw the circuit only when there is one', () => {
    const without = recordingContext();
    const withTrack = recordingContext();

    drawIncidentScene(without.ctx, scene());
    drawIncidentScene(
      withTrack.ctx,
      scene({
        track: Array.from({ length: 20 }, (_, i) => ({
          x: i * 10,
          y: 3,
          z: 0,
        })),
      }),
    );

    expect(withTrack.calls.stroke).toBeGreaterThan(without.calls.stroke);
  });

  it('should draw no gap line for an incident with one car', () => {
    const { ctx, calls } = recordingContext();

    drawIncidentScene(ctx, scene({ cars: [cars[0]] }));

    expect(calls.fillText).toBe(1);
  });

  it('should draw nothing for a car with no frames', () => {
    const { ctx, calls } = recordingContext();

    drawIncidentScene(
      ctx,
      scene({ cars: [{ ...cars[0], frames: [] }, cars[1]] }),
    );

    expect(calls.fill).toBe(1);
  });
});

describe('carFootprint and cameraFor', () => {
  const state = {
    x: 10,
    y: 5,
    z: 20,
    speed: 30,
    throttle: 0,
    brake: 0,
    steering: 0,
    heading: 0,
    lapDist: 0,
  };

  it('should put the nose ahead of the car, in the way it faces', () => {
    const [nose] = carFootprint(state, 0);

    expect(nose.z).toBeGreaterThan(state.z);
    expect(nose.x).toBeCloseTo(state.x, 5);
  });

  it('should turn with the heading', () => {
    const [nose] = carFootprint({ ...state, heading: Math.PI / 2 }, 0);

    expect(nose.x).toBeGreaterThan(state.x);
  });

  it('should lower the car onto the ground', () => {
    expect(carFootprint(state, 5)[0].y).toBe(0);
  });

  const base = fitCamera([
    { x: 0, y: 0, z: 0 },
    { x: 50, y: 0, z: 50 },
  ]);
  const contact = { x: 1, y: 2, z: 3 };
  const followed = { x: 40, y: 8, z: 60, heading: 1 };

  it('should look at the contact in the free and top views', () => {
    expect(cameraFor(base, 'free', contact, followed, 3).target).toEqual(
      contact,
    );
    expect(cameraFor(base, 'top', contact, followed, 3).target).toEqual(
      contact,
    );
  });

  it('should look straight down from the top view', () => {
    expect(cameraFor(base, 'top', contact, null, 0).pitch).toBeGreaterThan(1.5);
  });

  it('should stay with the followed car', () => {
    expect(cameraFor(base, 'follow', contact, followed, 3).target).toEqual({
      x: 40,
      y: 5,
      z: 60,
    });
  });

  it('should face the way the chased car is going', () => {
    expect(cameraFor(base, 'chase', contact, followed, 3).yaw).toBeCloseTo(
      -1,
      5,
    );
  });

  it('should fall back to the contact when there is no car to follow', () => {
    expect(cameraFor(base, 'follow', contact, null, 3).target).toEqual(contact);
  });
});
