import React from 'react';
import '@testing-library/jest-dom';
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
  };
};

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
    render(<TelemetryLabView />);

    expect(sendMessageMock).toHaveBeenCalledWith(
      CONSTANTS.API.GET_TELEMETRY_SESSIONS,
    );
  });

  it('should say what is wrong when the log folder cannot be found', () => {
    render(<TelemetryLabView />);

    reply(CONSTANTS.API.GET_TELEMETRY_SESSIONS, {
      status: 'error',
      message: 'The game’s LOG folder was not found.',
    });

    expect(screen.getByText(/LOG folder was not found/)).toBeInTheDocument();
  });

  it('should explain an empty folder rather than show an empty screen', () => {
    render(<TelemetryLabView />);

    reply(CONSTANTS.API.GET_TELEMETRY_SESSIONS, {
      status: 'success',
      data: [],
    });

    expect(screen.getByText(/No logged telemetry yet/)).toBeInTheDocument();
  });

  it('should open the newest session and ask for its laps', () => {
    render(<TelemetryLabView />);
    replySessions();

    expect(sendMessageMock).toHaveBeenCalledWith(
      CONSTANTS.API.GET_TELEMETRY_SESSION,
      { id: ID },
    );
  });

  it('should open on the best lap of the session', () => {
    render(<TelemetryLabView />);
    replySessions();
    replyDetail();

    expect(requestedLaps()).toEqual([2]);
  });

  it('should list each lap with its time, and say why one has none', () => {
    render(<TelemetryLabView />);
    replySessions();
    replyDetail();

    const table = screen.getByTestId('telemetry-lap-table');
    expect(table).toHaveTextContent('0:20.000');
    expect(table).toHaveTextContent('0:19.000');
    expect(table).toHaveTextContent('incomplete');
  });

  it('should not offer a lap with no data to open', () => {
    render(<TelemetryLabView />);
    replySessions();
    replyDetail();

    expect(screen.getByLabelText('Analyse lap 3')).toBeDisabled();
  });

  it('should draw the default channels once the lap arrives', () => {
    render(<TelemetryLabView />);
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
    render(<TelemetryLabView />);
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
    render(<TelemetryLabView />);
    replySessions();
    replyDetail();
    replyLap(2, 19, 240);

    fireEvent.click(screen.getByLabelText('Analyse lap 1'));
    fireEvent.click(screen.getByLabelText('Analyse lap 2'));
    fireEvent.click(screen.getByLabelText('Analyse lap 1'));

    expect(requestedLaps()).toEqual([2, 1]);
  });

  it('should compare with the best lap and show the gap between them', () => {
    render(<TelemetryLabView />);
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
    render(<TelemetryLabView />);
    replySessions();
    replyDetail();
    replyLap(2, 19, 240);

    expect(
      screen.queryByTestId('telemetry-chart-Delta to reference'),
    ).toBeNull();
  });

  it('should read the values at the cursor off every chart', () => {
    render(<TelemetryLabView />);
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
    render(<TelemetryLabView />);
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
    render(<TelemetryLabView />);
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
    render(<TelemetryLabView />);
    replySessions();
    replyDetail();
    replyLap(2, 19, 240);

    expect(screen.getByLabelText('Distance (m)')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Time'));

    expect(screen.getByLabelText('Time (s)')).toBeInTheDocument();
  });

  it('should show why a lap could not be drawn', () => {
    render(<TelemetryLabView />);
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
    render(<TelemetryLabView />);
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
