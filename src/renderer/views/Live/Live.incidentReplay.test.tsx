import React from 'react';
import '@testing-library/jest-dom';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CONSTANTS } from '@constants';
import { LiveIncidentFrame } from '@types';
import { LiveShell } from './LiveShell';
import { LiveIncidents } from './LiveIncidents';
import { useApi } from '../../providers/ApiContext';
import { REWATCH_OPENS_REPLAY_KEY } from '../../providers/LiveSessionContext';
import { useLiveSessionData } from '../../hooks/useLiveSessionData';
import { sendMessage } from '../../utils/postMessage';
import {
  LiveIncident,
  liveIncidentsFixture,
  liveStandingsFixture,
} from '../../components/Live/liveFixtures';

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

const frames = (startZ: number, speed: number): LiveIncidentFrame[] =>
  Array.from({ length: 31 }, (_, i) => {
    const t = Math.round((-1.5 + i * 0.1) * 10) / 10;
    return {
      t,
      x: 0,
      y: 2,
      z: startZ + speed * t,
      vx: 0,
      vy: 0,
      vz: speed,
      speed,
      yaw: 0,
      throttle: 1,
      brake: 0,
      steering: 0,
      lapDist: 100,
      pathLateral: 0,
      trackEdge: 5,
      flag: 0,
      sector: 1,
      lap: 2,
    };
  });

const base = liveIncidentsFixture[0];

/** An incident the app captured a window for. */
const WITH_TRACE: LiveIncident = {
  ...base,
  etSeconds: 500,
  hasTrace: true,
  drivers: base.drivers.map((driver, index) => ({
    ...driver,
    slotId: index + 1,
  })),
  traces: base.drivers.map((driver, index) => ({
    steamId: driver.steamId,
    displayName: driver.displayName,
    frames: frames(index === 0 ? -10 : 0, 40 + index * 5),
  })),
};

/** One that has none, as most incidents do. */
const WITHOUT_TRACE: LiveIncident = {
  ...WITH_TRACE,
  hasTrace: false,
  traces: undefined,
};

const STANDINGS = liveStandingsFixture.map((standing, index) => ({
  ...standing,
  slotId: index + 1,
}));

const poll = (incident: LiveIncident) => () =>
  ({
    data: {
      status: {
        state: 'live' as const,
        trackName: 'Bahrain',
        sessionType: 'RACE' as const,
      },
      drivers: [],
      incidents: [],
      battles: [],
    },
    standings: STANDINGS,
    incidents: [incident],
    sessionKey: 'bahrain|10|1700000000',
  }) as unknown as ReturnType<typeof useLiveSessionData>;

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () =>
      ({
        fillRect: jest.fn(),
        beginPath: jest.fn(),
        moveTo: jest.fn(),
        lineTo: jest.fn(),
        closePath: jest.fn(),
        stroke: jest.fn(),
        fill: jest.fn(),
        arc: jest.fn(),
        fillText: jest.fn(),
        save: jest.fn(),
        restore: jest.fn(),
      }) as never,
  );
  useApiMock.mockImplementation(
    () =>
      ({
        isConnected: true,
        hasApiStatusResponse: true,
        liveSessionStatus: { state: 'live' },
        isReplayActive: false,
        stewardDecisions: {},
        stewardActions: [],
        saveStewardDecision: jest.fn(),
        subscribeToApiChannel: () => () => {},
      }) as unknown as ReturnType<typeof useApi>,
  );
  useLiveSessionDataMock.mockImplementation(poll(WITH_TRACE));
});

const renderLive = () =>
  render(
    <MemoryRouter initialEntries={['/live/incidents']}>
      <Routes>
        <Route path="/live" element={<LiveShell />}>
          <Route path="incidents" element={<LiveIncidents />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

const openTheDossier = () =>
  fireEvent.click(screen.getByText(WITH_TRACE.drivers[0].displayName));

const rewatches = () =>
  sendMessageMock.mock.calls.filter(
    ([channel]) => channel === CONSTANTS.API.POST_REPLAY_REWATCH,
  );

describe('3D incident replay in the live view', () => {
  it('should open from its own button, without moving the game', () => {
    renderLive();
    openTheDossier();

    fireEvent.click(screen.getByText('3D replay'));

    expect(screen.getByTestId('incident-replay')).toBeInTheDocument();
    expect(rewatches()).toHaveLength(0);
  });

  it('should open on the contact', () => {
    renderLive();
    openTheDossier();

    fireEvent.click(screen.getByText('3D replay'));

    expect(screen.getByTestId('incident-time')).toHaveTextContent('+0.00 s');
  });

  it('should also open when Rewatch is pressed, and still rewind the game', () => {
    renderLive();
    openTheDossier();

    fireEvent.click(screen.getByText('Rewatch'));

    expect(screen.getByTestId('incident-replay')).toBeInTheDocument();
    expect(rewatches()).toHaveLength(1);
  });

  it('should leave the 3D replay shut on Rewatch once that is switched off', () => {
    renderLive();
    openTheDossier();

    fireEvent.click(screen.getByLabelText('3D with Rewatch'));
    fireEvent.click(screen.getByText('Rewatch'));

    expect(screen.queryByTestId('incident-replay')).toBeNull();
    expect(rewatches()).toHaveLength(1);
  });

  it('should remember that choice for next time', () => {
    renderLive();
    openTheDossier();

    fireEvent.click(screen.getByLabelText('3D with Rewatch'));

    expect(window.localStorage.getItem(REWATCH_OPENS_REPLAY_KEY)).toBe('off');
  });

  it('should start with Rewatch not opening it when that was the last choice', () => {
    window.localStorage.setItem(REWATCH_OPENS_REPLAY_KEY, 'off');
    renderLive();
    openTheDossier();

    fireEvent.click(screen.getByText('Rewatch'));

    expect(screen.queryByTestId('incident-replay')).toBeNull();
  });

  it('should still open from its own button when Rewatch has it switched off', () => {
    window.localStorage.setItem(REWATCH_OPENS_REPLAY_KEY, 'off');
    renderLive();
    openTheDossier();

    fireEvent.click(screen.getByText('3D replay'));

    expect(screen.getByTestId('incident-replay')).toBeInTheDocument();
  });

  it('should close, and keep its picture while it fades out', async () => {
    renderLive();
    openTheDossier();
    fireEvent.click(screen.getByText('3D replay'));

    fireEvent.click(screen.getByLabelText('Close 3D replay'));

    // Not the "no captured window" message flashing up as it goes.
    expect(screen.queryByTestId('incident-empty')).toBeNull();
    await waitFor(() =>
      expect(screen.queryByTestId('incident-replay')).toBeNull(),
    );
  });

  it('should offer nothing for an incident with no captured window', () => {
    useLiveSessionDataMock.mockImplementation(poll(WITHOUT_TRACE));
    renderLive();
    openTheDossier();

    expect(screen.queryByText('3D replay')).toBeNull();
  });

  it('should not open on Rewatch when there is no captured window to show', () => {
    useLiveSessionDataMock.mockImplementation(poll(WITHOUT_TRACE));
    renderLive();
    openTheDossier();

    fireEvent.click(screen.getByText('Rewatch'));

    expect(screen.queryByTestId('incident-replay')).toBeNull();
    expect(rewatches()).toHaveLength(1);
  });

  it('should rewatch in the game from inside the 3D replay', () => {
    renderLive();
    openTheDossier();
    fireEvent.click(screen.getByText('3D replay'));

    fireEvent.click(screen.getByText('Rewatch in game'));

    expect(rewatches()).toHaveLength(1);
  });
});

describe('the live rail', () => {
  it('should have the telemetry and 3D replay sections', () => {
    renderLive();

    const rail = screen.getByRole('navigation', {
      name: 'Live session sections',
    });
    expect(rail).toHaveTextContent('Telemetry');
    expect(rail).toHaveTextContent('3D Replay');
  });
});
