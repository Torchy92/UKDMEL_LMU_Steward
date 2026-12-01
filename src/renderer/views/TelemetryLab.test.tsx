import React from 'react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { CONSTANTS } from '@constants';
import {
  TelemetryLapData,
  TelemetrySessionDetail,
  TelemetrySessionSummary,
} from '@/shared/telemetryLab';
import { useApi } from '../providers/ApiContext';
import { sendMessage } from '../utils/postMessage';
import { TelemetryLabView, defaultLap, sessionLabel } from './TelemetryLab';

jest.mock('../providers/ApiContext', () => ({ useApi: jest.fn() }));
jest.mock('../utils/postMessage', () => ({ sendMessage: jest.fn() }));

const useApiMock = useApi as jest.MockedFunction<typeof useApi>;
const sendMessageMock = sendMessage as jest.MockedFunction<typeof sendMessage>;

const ID = '2026-11-30 - 21-37-31 - Circuit de Spa-Francorchamps - P1.ld';

const SESSION: TelemetrySessionSummary = {
  id: ID,
  track: 'Circuit de Spa-Francorchamps',
  sessionCode: 'P1',
  startedAt: '2026-11-30T21:37:31',
  sizeBytes: 4_000_000,
};

const DETAIL: TelemetrySessionDetail = {
  id: ID,
  track: SESSION.track,
  sessionCode: 'P1',
  bestLap: 19,
  laps: [
    { lap: 1, lapTime: 20, pit: false, complete: true },
    { lap: 2, lapTime: 19, pit: false, complete: true },
    { lap: 3, lapTime: null, pit: false, complete: false },
  ],
};

const lapData = (
  lap: number,
  lapTime: number,
  speed: number,
): TelemetryLapData => {
  const n = 40;
  return {
    id: ID,
    lap,
    lapTime,
    step: 4,
    time: Array.from({ length: n }, (_, i) => (i * lapTime) / (n - 1)),
    channels: {
      speed: Array.from({ length: n }, () => speed),
      throttle: Array.from({ length: n }, () => 80),
      brake: Array.from({ length: n }, () => 0),
      steering: Array.from({ length: n }, () => 0),
      gear: Array.from({ length: n }, () => 4),
      rpm: Array.from({ length: n }, () => 7000),
    },
    path: {
      x: Array.from({ length: n }, (_, i) => Math.cos((i / n) * 6.28)),
      y: Array.from({ length: n }, (_, i) => Math.sin((i / n) * 6.28)),
    },
    world: {
      x: Array.from({ length: n }, (_, i) => 500 * Math.cos((i / n) * 6.28)),
      y: Array.from({ length: n }, (_, i) => i),
      z: Array.from({ length: n }, (_, i) => 500 * Math.sin((i / n) * 6.28)),
      hasElevation: true,
    },
  };
};

const renderView = (at = '/telemetry') =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <TelemetryLabView />
    </MemoryRouter>,
  );

/** A canvas context that remembers nothing: enough for the drawing to run. */
const fakeContext = () =>
  ({
    fillRect: jest.fn(),
    beginPath: jest.fn(),
    moveTo: jest.fn(),
    lineTo: jest.fn(),
    stroke: jest.fn(),
    arc: jest.fn(),
    fill: jest.fn(),
    save: jest.fn(),
    restore: jest.fn(),
  }) as unknown as CanvasRenderingContext2D;

let subscribers: Record<string, (payload: unknown) => void>;

const reply = (channel: string, payload: unknown) =>
  act(() => {
    subscribers[channel]?.(payload);
  });

const replySessions = () =>
  reply(CONSTANTS.API.GET_TELEMETRY_SESSIONS, {
    status: 'success',
    data: [SESSION],
  });
const replyDetail = () =>
  reply(CONSTANTS.API.GET_TELEMETRY_SESSION, {
    status: 'success',
    id: ID,
    data: DETAIL,
  });
const replyLap = (lap: number, time: number, speed: number) =>
  reply(CONSTANTS.API.GET_TELEMETRY_LAP, {
    status: 'success',
    id: ID,
    lap,
    data: lapData(lap, time, speed),
  });

/**
 * jsdom has no PointerEvent, so `fireEvent.pointerMove` would lose its
 * coordinates. A mouse event under the pointer event's name carries them.
 */
const pointer = (target: Element, type: string, clientX: number) =>
  fireEvent(target, new MouseEvent(type, { bubbles: true, clientX }));

const requestedLaps = () =>
  sendMessageMock.mock.calls
    .filter(([channel]) => channel === CONSTANTS.API.GET_TELEMETRY_LAP)
    .map(([, data]) => (data as { lap: number }).lap);

beforeEach(() => {
  jest.clearAllMocks();
  // jsdom has no canvas; the 3D view still has to be able to draw.
  jest
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation(() => fakeContext() as never);
  subscribers = {};
  useApiMock.mockReturnValue({
    subscribeToApiChannel: jest.fn(
      (channel: string, callback: (payload: unknown) => void) => {
        subscribers[channel] = callback;
        return jest.fn();
      },
    ),
  } as unknown as ReturnType<typeof useApi>);
});

describe('TelemetryLabView', () => {
  it('should ask for the logged sessions when it opens', () => {
    renderView();

    expect(sendMessageMock).toHaveBeenCalledWith(
      CONSTANTS.API.GET_TELEMETRY_SESSIONS,
    );
  });

  it('should say what is wrong when the log folder cannot be found', () => {
    renderView();

    reply(CONSTANTS.API.GET_TELEMETRY_SESSIONS, {
      status: 'error',
      message: 'The game’s LOG folder was not found.',
    });

    expect(screen.getByText(/LOG folder was not found/)).toBeInTheDocument();
  });

  it('should explain an empty folder rather than show an empty screen', () => {
    renderView();

    reply(CONSTANTS.API.GET_TELEMETRY_SESSIONS, {
      status: 'success',
      data: [],
    });

    expect(screen.getByText(/No logged telemetry yet/)).toBeInTheDocument();
  });

  it('should open the newest session and ask for its laps', () => {
    renderView();
    replySessions();

    expect(sendMessageMock).toHaveBeenCalledWith(
      CONSTANTS.API.GET_TELEMETRY_SESSION,
      { id: ID },
    );
  });

  it('should open on the best lap of the session', () => {
    renderView();
    replySessions();
    replyDetail();

    expect(requestedLaps()).toEqual([2]);
  });

  it('should list each lap with its time, and say why one has none', () => {
    renderView();
    replySessions();
    replyDetail();

    const table = screen.getByTestId('telemetry-lap-table');
    expect(table).toHaveTextContent('0:20.000');
    expect(table).toHaveTextContent('0:19.000');
    expect(table).toHaveTextContent('incomplete');
  });

  it('should not offer a lap with no data to open', () => {
    renderView();
    replySessions();
    replyDetail();

    expect(screen.getByLabelText('Analyse lap 3')).toBeDisabled();
  });

  it('should draw the default channels once the lap arrives', () => {
    renderView();
    replySessions();
    replyDetail();
    replyLap(2, 19, 240);

    expect(screen.getByTestId('telemetry-summary')).toHaveTextContent(
      'Lap 2 · 0:19.000',
    );
    expect(screen.getByTestId('telemetry-chart-Speed')).toBeInTheDocument();
    expect(screen.getByTestId('telemetry-chart-Throttle')).toBeInTheDocument();
    expect(screen.getByTestId('telemetry-track-map')).toBeInTheDocument();
  });

  it('should not draw a channel until it is switched on, and then should', () => {
    renderView();
    replySessions();
    replyDetail();
    replyLap(2, 19, 240);

    expect(screen.queryByTestId('telemetry-chart-Engine RPM')).toBeNull();

    fireEvent.click(screen.getByText('Engine RPM'));

    expect(
      screen.getByTestId('telemetry-chart-Engine RPM'),
    ).toBeInTheDocument();
  });

  it('should ask for another lap when it is picked, and only once', () => {
    renderView();
    replySessions();
    replyDetail();
    replyLap(2, 19, 240);

    fireEvent.click(screen.getByLabelText('Analyse lap 1'));
    fireEvent.click(screen.getByLabelText('Analyse lap 2'));
    fireEvent.click(screen.getByLabelText('Analyse lap 1'));

    expect(requestedLaps()).toEqual([2, 1]);
  });

  it('should compare with the best lap and show the gap between them', () => {
    renderView();
    replySessions();
    replyDetail();
    replyLap(2, 19, 240);
    fireEvent.click(screen.getByLabelText('Analyse lap 1'));
    replyLap(1, 20, 230);
    fireEvent.click(screen.getByText('Compare with best lap'));

    expect(screen.getByTestId('telemetry-summary')).toHaveTextContent(
      'Lap 1 · 0:20.000 vs lap 2 · 0:19.000 (+1.000 s)',
    );
    expect(
      screen.getByTestId('telemetry-chart-Delta to reference'),
    ).toBeInTheDocument();
  });

  it('should show no delta chart without a reference', () => {
    renderView();
    replySessions();
    replyDetail();
    replyLap(2, 19, 240);

    expect(
      screen.queryByTestId('telemetry-chart-Delta to reference'),
    ).toBeNull();
  });

  it('should read the values at the cursor off every chart', () => {
    renderView();
    replySessions();
    replyDetail();
    replyLap(2, 19, 240);
    const svg = screen.getByLabelText('Speed chart');
    svg.getBoundingClientRect = () =>
      ({ left: 0, width: 1000, top: 0, height: 100 }) as DOMRect;

    pointer(svg, 'pointermove', 500);

    expect(screen.getByTestId('readout-speed-speed')).toHaveTextContent(
      '240.0',
    );
    expect(screen.getByTestId('readout-throttle-throttle')).toHaveTextContent(
      '80',
    );
    expect(screen.getAllByTestId('telemetry-cursor').length).toBeGreaterThan(1);
  });

  it('should zoom to a dragged stretch and reset again', () => {
    renderView();
    replySessions();
    replyDetail();
    replyLap(2, 19, 240);
    const svg = screen.getByLabelText('Speed chart');
    svg.getBoundingClientRect = () =>
      ({ left: 0, width: 1000, top: 0, height: 100 }) as DOMRect;
    const reset = screen.getByText('Reset zoom');
    expect(reset).toBeDisabled();

    pointer(svg, 'pointerdown', 200);
    pointer(svg, 'pointermove', 500);
    pointer(svg, 'pointerup', 500);

    expect(reset).toBeEnabled();

    fireEvent.click(reset);

    expect(reset).toBeDisabled();
  });

  it('should not zoom on a plain click', () => {
    renderView();
    replySessions();
    replyDetail();
    replyLap(2, 19, 240);
    const svg = screen.getByLabelText('Speed chart');
    svg.getBoundingClientRect = () =>
      ({ left: 0, width: 1000, top: 0, height: 100 }) as DOMRect;

    pointer(svg, 'pointerdown', 300);
    pointer(svg, 'pointerup', 300);

    expect(screen.getByText('Reset zoom')).toBeDisabled();
  });

  it('should switch the horizontal axis to time', () => {
    renderView();
    replySessions();
    replyDetail();
    replyLap(2, 19, 240);

    expect(screen.getByLabelText('Distance (m)')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Time'));

    expect(screen.getByLabelText('Time (s)')).toBeInTheDocument();
  });

  it('should show why a lap could not be drawn', () => {
    renderView();
    replySessions();
    replyDetail();
    reply(CONSTANTS.API.GET_TELEMETRY_LAP, {
      status: 'error',
      id: ID,
      lap: 2,
      message: 'That lap has no data.',
    });

    expect(screen.getByText('That lap has no data.')).toBeInTheDocument();
  });

  it('should ask again for everything on rescan', () => {
    renderView();
    replySessions();
    replyDetail();
    sendMessageMock.mockClear();

    fireEvent.click(screen.getByText('Rescan'));

    expect(sendMessageMock).toHaveBeenCalledWith(
      CONSTANTS.API.GET_TELEMETRY_SESSIONS,
    );
  });
});

describe('sessionLabel and defaultLap', () => {
  it('should label a session by when, where and what', () => {
    expect(sessionLabel(SESSION)).toBe(
      '2026-11-30 21:37 · Circuit de Spa-Francorchamps · P1',
    );
  });

  it('should default to the fastest lap', () => {
    expect(defaultLap(DETAIL)?.lap).toBe(2);
  });

  it('should fall back to a complete lap when none is timed', () => {
    expect(
      defaultLap({
        ...DETAIL,
        bestLap: null,
        laps: [
          { lap: 1, lapTime: null, pit: true, complete: false },
          { lap: 2, lapTime: null, pit: true, complete: true },
        ],
      })?.lap,
    ).toBe(2);
  });
});

describe('the 3D replay tab', () => {
  const openReplay = () => {
    renderView('/telemetry/3d');
    replySessions();
    replyDetail();
    replyLap(2, 19, 240);
  };

  it('should open on its own tab with a large 3D view of the best lap', () => {
    openReplay();

    expect(screen.getByTestId('three-d-replay')).toBeInTheDocument();
    expect(screen.getByTestId('telemetry-track-3d')).toBeInTheDocument();
    expect(screen.queryByTestId('telemetry-lab-grid')).toBeNull();
  });

  it('should keep the chosen lap when switching between the tabs', () => {
    openReplay();

    fireEvent.click(screen.getByRole('tab', { name: 'Analysis' }));

    expect(screen.getByTestId('telemetry-summary')).toHaveTextContent('Lap 2');
    expect(screen.queryByTestId('three-d-replay')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: '3D replay & ghost' }));

    expect(screen.getByTestId('three-d-replay')).toBeInTheDocument();
  });

  it('should open the 3D tab from the analysis tab', () => {
    renderView();
    replySessions();
    replyDetail();
    replyLap(2, 19, 240);

    fireEvent.click(screen.getByText('Open in 3D'));

    expect(screen.getByTestId('three-d-replay')).toBeInTheDocument();
  });

  it('should show no ghost until a reference lap is chosen', () => {
    openReplay();

    expect(screen.queryByTestId('replay-gap')).toBeNull();
  });

  it('should show the gap to the ghost once there is one', () => {
    openReplay();
    fireEvent.click(screen.getByText('Ghost = best lap'));
    replyLap(2, 19, 240);

    // The lap and its ghost are the same lap here, so the gap is nil.
    expect(screen.getByTestId('replay-gap')).toHaveTextContent('+0.000');
  });

  it('should run the replay and move the cursor with it', () => {
    jest.useFakeTimers();
    openReplay();

    fireEvent.click(screen.getByLabelText('Play 3D replay'));
    act(() => {
      jest.advanceTimersByTime(5000);
    });

    expect(screen.getByLabelText('Pause 3D replay')).toBeInTheDocument();
    // The chart cursor follows the playhead, five seconds into a 19 s lap.
    expect(screen.getAllByTestId('telemetry-cursor').length).toBeGreaterThan(0);
    jest.useRealTimers();
  });

  it('should pause the replay', () => {
    jest.useFakeTimers();
    openReplay();
    fireEvent.click(screen.getByLabelText('Play 3D replay'));

    fireEvent.click(screen.getByLabelText('Pause 3D replay'));

    expect(screen.getByLabelText('Play 3D replay')).toBeInTheDocument();
    jest.useRealTimers();
  });

  it('should draw the steering wheel from the logged wheel angle', () => {
    renderView('/telemetry/3d');
    replySessions();
    replyDetail();
    const lap = lapData(2, 19, 240);
    lap.channels.wheelAngle = lap.time.map(() => 90);
    reply(CONSTANTS.API.GET_TELEMETRY_LAP, {
      status: 'success',
      id: ID,
      lap: 2,
      data: lap,
    });

    expect(screen.getByTestId('replay-wheel').getAttribute('transform')).toBe(
      'rotate(90)',
    );
  });

  it('should say when a lap has no position to draw in 3D', () => {
    renderView('/telemetry/3d');
    replySessions();
    replyDetail();
    const lap = lapData(2, 19, 240);
    delete lap.world;
    reply(CONSTANTS.API.GET_TELEMETRY_LAP, {
      status: 'success',
      id: ID,
      lap: 2,
      data: lap,
    });

    expect(screen.queryByTestId('telemetry-track-3d')).toBeNull();
  });
});
