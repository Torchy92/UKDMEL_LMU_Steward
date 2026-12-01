import React from 'react';
import '@testing-library/jest-dom';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { CONSTANTS } from '@constants';
import { LiveCaptureDriver } from '@types';
import { LiveShell } from './LiveShell';
import { Live3D } from './Live3D';
import { useApi } from '../../providers/ApiContext';
import {
  buildStandings,
  useLiveSessionData,
} from '../../hooks/useLiveSessionData';
import { sendMessage } from '../../utils/postMessage';
import { fitCamera, project } from '../../utils/track3d';

jest.mock('../../providers/ApiContext', () => ({ useApi: jest.fn() }));
jest.mock('../../hooks/useLiveSessionData', () => ({
  ...jest.requireActual('../../hooks/useLiveSessionData'),
  useLiveSessionData: jest.fn(),
}));
jest.mock('../../utils/postMessage', () => ({ sendMessage: jest.fn() }));

const useApiMock = useApi as jest.MockedFunction<typeof useApi>;
const useLiveSessionDataMock = useLiveSessionData as jest.MockedFunction<
  typeof useLiveSessionData
>;
const sendMessageMock = sendMessage as jest.MockedFunction<typeof sendMessage>;

/** A closed loop of world points, flat, long enough for the outline builder. */
const RACING_LINE = Array.from({ length: 48 }, (_, index) => {
  const angle = (index / 48) * Math.PI * 2;
  return {
    type: 0,
    x: Number((400 * Math.cos(angle)).toFixed(2)),
    y: 0,
    z: Number((400 * Math.sin(angle)).toFixed(2)),
  };
});

const captureDriver = (
  overrides: Partial<LiveCaptureDriver> & { slotId: number },
): LiveCaptureDriver => ({
  steamId: '0',
  driverName: `Driver ${overrides.slotId}`,
  vehicleName: `#${overrides.slotId} Car`,
  vehicleClass: 'Hyper',
  place: overrides.slotId,
  lapsCompleted: 12,
  lastLapTime: 77.233,
  bestLapTime: 76.9,
  timeBehindLeader: 0,
  lapsBehindLeader: 0,
  penalties: 0,
  inPits: false,
  control: 1,
  flag: 0,
  pitStops: 0,
  finishStatus: 0,
  ...overrides,
});

const FIELD: LiveCaptureDriver[] = [
  captureDriver({ slotId: 1, place: 1, posX: 400, posZ: 0 }),
  captureDriver({ slotId: 2, place: 2, posX: -400, posZ: 0 }),
  captureDriver({ slotId: 3, place: 3 }),
];

const pollResult = () => ({
  data: {
    status: {
      state: 'live' as const,
      trackName: 'WeatherTech Raceway Laguna Seca',
      sessionType: 'RACE' as const,
    },
    drivers: FIELD,
    incidents: [],
    battles: [],
  },
  standings: buildStandings(FIELD, [], 'RACE'),
  incidents: [],
  sessionKey: 'laguna|10|1700000000',
});

let subscribers: Record<string, (payload: unknown) => void>;

const fakeContext = () =>
  ({
    fillRect: jest.fn(),
    beginPath: jest.fn(),
    moveTo: jest.fn(),
    lineTo: jest.fn(),
    closePath: jest.fn(),
    stroke: jest.fn(),
    fill: jest.fn(),
    fillText: jest.fn(),
    save: jest.fn(),
    restore: jest.fn(),
  }) as never;

beforeEach(() => {
  jest.clearAllMocks();
  subscribers = {};
  jest
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation(() => fakeContext());
  useApiMock.mockReturnValue({
    isConnected: true,
    hasApiStatusResponse: true,
    liveSessionStatus: { state: 'live' },
    stewardDecisions: {},
    saveStewardDecision: jest.fn(),
    subscribeToApiChannel: jest.fn(
      (channel: string, callback: (payload: unknown) => void) => {
        subscribers[channel] = callback;
        return jest.fn();
      },
    ),
  } as unknown as ReturnType<typeof useApi>);
  useLiveSessionDataMock.mockImplementation(
    () => pollResult() as unknown as ReturnType<typeof useLiveSessionData>,
  );
});

const renderLive = () =>
  render(
    <MemoryRouter initialEntries={['/live/3d']}>
      <Routes>
        <Route path="/live" element={<LiveShell />}>
          <Route path="3d" element={<Live3D />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

const deliverGeometry = () =>
  act(() =>
    subscribers[CONSTANTS.API.GET_LIVE_TRACK_MAP]?.({
      status: 'success',
      data: RACING_LINE,
    }),
  );

/** Where car 1 is on the screen with the camera that frames the circuit. */
const car1OnScreen = () => {
  const line = RACING_LINE.map(({ x, y, z }) => ({ x, y, z }));
  const camera = fitCamera(line, 3, 0.6, 0.62);
  const at = project(
    { x: 400, y: 0, z: 0 },
    camera,
    { width: 1000, height: 600 },
    3,
  )!;
  return { x: at.x, y: at.y };
};

describe('the live 3D section', () => {
  it('should wait for the circuit before drawing anything', () => {
    renderLive();

    expect(screen.getByTestId('live-3d-message')).toHaveTextContent(
      /Waiting for the game to publish/,
    );
  });

  it('should draw the field once the circuit arrives', () => {
    renderLive();
    deliverGeometry();

    expect(screen.getByTestId('live-3d-canvas')).toBeInTheDocument();
    expect(
      within(screen.getByLabelText('Live 3D map')).getByText(/2 cars placed/),
    ).toBeInTheDocument();
  });

  it('should leave a car with no position off, as the 2D map does', () => {
    renderLive();
    deliverGeometry();

    expect(screen.getByText(/2 cars placed/)).toBeInTheDocument();
  });

  it('should tell you to pick a car while none is in focus', () => {
    renderLive();
    deliverGeometry();

    expect(screen.getByTestId('live-3d-hint')).toHaveTextContent(/Click a car/);
    expect(screen.queryByTestId('live-3d-hud')).toBeNull();
  });

  it('should focus a car when it is clicked, and put its telemetry on it', () => {
    renderLive();
    deliverGeometry();
    const host = screen.getByTestId('live-3d-host');
    host.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 1000, height: 600 }) as DOMRect;
    const { x, y } = car1OnScreen();

    fireEvent(
      host,
      new MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y }),
    );
    fireEvent(
      host,
      new MouseEvent('pointerup', { bubbles: true, clientX: x, clientY: y }),
    );

    expect(sendMessageMock).toHaveBeenCalledWith(
      CONSTANTS.API.PUT_REPLAY_COMMAND_FOCUS_CAR,
      '1',
    );
    expect(screen.getByTestId('live-3d-hud')).toHaveTextContent('Driver 1');
  });

  it('should ask for the focused car’s telemetry stream', () => {
    renderLive();
    deliverGeometry();
    const host = screen.getByTestId('live-3d-host');
    host.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 1000, height: 600 }) as DOMRect;
    const { x, y } = car1OnScreen();

    fireEvent(
      host,
      new MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y }),
    );
    fireEvent(
      host,
      new MouseEvent('pointerup', { bubbles: true, clientX: x, clientY: y }),
    );

    expect(sendMessageMock).toHaveBeenCalledWith(
      CONSTANTS.API.POST_TELEMETRY_WATCH,
      { slotId: 1 },
    );
  });

  it('should say it is waiting for telemetry until the stream arrives', () => {
    renderLive();
    deliverGeometry();
    const host = screen.getByTestId('live-3d-host');
    host.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 1000, height: 600 }) as DOMRect;
    const { x, y } = car1OnScreen();

    fireEvent(
      host,
      new MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y }),
    );
    fireEvent(
      host,
      new MouseEvent('pointerup', { bubbles: true, clientX: x, clientY: y }),
    );

    expect(screen.getByTestId('live-3d-hud')).toHaveTextContent(
      /Waiting for this car’s telemetry/,
    );
  });

  it('should offer the cameras', () => {
    renderLive();
    deliverGeometry();

    const cameras = within(screen.getByRole('group', { name: 'Camera' }));
    ['Follow', 'Chase', 'Top', 'Circuit'].forEach((label) => {
      expect(cameras.getByText(label)).toBeInTheDocument();
    });
  });

  it('should switch camera', () => {
    renderLive();
    deliverGeometry();

    fireEvent.click(screen.getByText('Top'));

    expect(screen.getByText('Top').closest('button')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('should be in the live rail', () => {
    renderLive();

    expect(
      within(
        screen.getByRole('navigation', { name: 'Live session sections' }),
      ).getByText('3D'),
    ).toBeInTheDocument();
  });
});
