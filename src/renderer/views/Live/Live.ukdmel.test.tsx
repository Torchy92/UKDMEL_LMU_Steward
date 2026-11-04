import React from 'react';
import '@testing-library/jest-dom';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { CONSTANTS } from '@constants';
import { LiveShell } from './LiveShell';
import { LiveOverview } from './LiveOverview';
import { LiveTiming } from './LiveTiming';
import { LiveUkdmel } from './LiveUkdmel';
import { useApi } from '../../providers/ApiContext';
import {
  buildStandings,
  useLiveSessionData,
} from '../../hooks/useLiveSessionData';
import { sendMessage } from '../../utils/postMessage';
import { LiveCaptureDriver, LiveHazard } from '../../../../types';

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

const RADIUS = 400;
const LAP = 2 * Math.PI * RADIUS;

/** A closed loop the cars can sit on, driven in the direction the points run. */
const RACING_LINE = Array.from({ length: 96 }, (_, index) => {
  const angle = (index / 96) * Math.PI * 2;
  return {
    type: 0,
    x: RADIUS * Math.cos(angle),
    y: 0,
    z: RADIUS * Math.sin(angle),
  };
});

const car = (
  slotId: number,
  overrides: Partial<LiveCaptureDriver> = {},
): LiveCaptureDriver => {
  const fraction = (slotId - 1) / 8;
  const angle = fraction * Math.PI * 2;
  return {
    slotId,
    steamId: '0',
    driverName: `Driver ${slotId}`,
    vehicleName: `Team #${slotId}`,
    vehicleClass: 'Hyper',
    place: slotId,
    lapsCompleted: 5,
    lastLapTime: 90,
    bestLapTime: 89,
    timeBehindLeader: 0,
    lapsBehindLeader: 0,
    penalties: 0,
    inPits: false,
    control: 1,
    flag: 0,
    pitStops: 0,
    finishStatus: 0,
    posX: RADIUS * Math.cos(angle),
    posZ: RADIUS * Math.sin(angle),
    lapDist: fraction * LAP,
    carNumber: String(slotId * 10),
    ...overrides,
  };
};

const FIELD = Array.from({ length: 8 }, (_, i) => car(i + 1));

const HAZARD: LiveHazard = {
  id: 'h1',
  slotId: 3,
  driverName: 'Driver 3',
  carNumber: '30',
  kind: 'off-track',
  lapDist: 628,
  sector: 1,
  etStart: 312.4,
  active: true,
};

const pollResult = ({
  drivers = FIELD,
  hazards = [] as LiveHazard[],
  hazardLog = hazards,
  sectorFlagNames = ['UNKNOWN', 'UNKNOWN', 'UNKNOWN'],
}: {
  drivers?: LiveCaptureDriver[];
  hazards?: LiveHazard[];
  hazardLog?: LiveHazard[];
  sectorFlagNames?: string[];
} = {}) => ({
  data: {
    status: {
      state: 'live' as const,
      trackName: 'Test Circuit',
      sessionType: 'PRACTICE' as const,
      gamePhase: 5,
      trackLengthMetres: LAP,
      yellowFlagName: 'NONE',
      sectorFlagNames,
    },
    drivers,
    incidents: [],
    battles: [],
    hazards,
    hazardLog,
    sectorBoundaries: [800, 1700] as [number, number],
  },
  standings: buildStandings(drivers, [], 'PRACTICE'),
  incidents: [],
  sessionKey: 'test|1|1700000000',
});

let subscribers: Record<string, (payload: unknown) => void>;

const mockPoll = (result: ReturnType<typeof pollResult>) =>
  useLiveSessionDataMock.mockImplementation(
    () => result as unknown as ReturnType<typeof useLiveSessionData>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  subscribers = {};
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
  mockPoll(pollResult());
});

const renderLive = (at = '/live/ukdmel') =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route path="/live" element={<LiveShell />}>
          <Route index element={<LiveOverview />} />
          <Route path="timing" element={<LiveTiming />} />
          <Route path="ukdmel" element={<LiveUkdmel />} />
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

describe('UKDMEL section', () => {
  it('should be reachable from the live rail', () => {
    renderLive('/live');

    expect(
      within(screen.getByRole('navigation')).getByText('UKDMEL'),
    ).toBeInTheDocument();
  });

  it('should show the league and the full-course state', () => {
    renderLive();

    expect(screen.getByText('UK Defence Masters Esports League')).toBeVisible();
    expect(screen.getByLabelText('UKDMEL flag status')).toHaveTextContent(
      'NONE',
    );
  });

  it('should show every sector clear when nothing is flagged', () => {
    renderLive();

    [1, 2, 3].forEach((sector) =>
      expect(screen.getByTestId(`sector-chip-${sector}`)).not.toHaveStyle({
        backgroundColor: '#FFD400',
      }),
    );
    expect(screen.queryByText(/S\d YELLOW/)).not.toBeInTheDocument();
  });

  it('should call a sector yellow when the game flags it, and paint it on the map', () => {
    mockPoll(pollResult({ sectorFlagNames: ['UNKNOWN', 'YELLOW', 'UNKNOWN'] }));
    renderLive();
    deliverGeometry();

    expect(screen.getByText('S2 YELLOW')).toBeInTheDocument();
    expect(screen.getByTestId('track-map-yellow-sector-2')).toBeInTheDocument();
    expect(
      screen.queryByTestId('track-map-yellow-sector-1'),
    ).not.toBeInTheDocument();
  });

  it('should name a yellow sector even when the map cannot paint it yet', () => {
    mockPoll(pollResult({ sectorFlagNames: ['UNKNOWN', 'YELLOW', 'UNKNOWN'] }));
    renderLive();
    // No geometry delivered, so there is nothing to paint on.

    expect(screen.getByText('S2 YELLOW')).toBeInTheDocument();
  });

  it('should ring a car the app judges to be in trouble', () => {
    mockPoll(pollResult({ hazards: [HAZARD] }));
    renderLive();
    deliverGeometry();

    expect(screen.getByTestId('track-map-hazard-slot-3')).toBeInTheDocument();
    expect(screen.queryByTestId('track-map-hazard-slot-2')).toBeNull();
  });

  it('should paint a sector from a detected hazard, drawn as the app’s inference', () => {
    mockPoll(pollResult({ hazards: [HAZARD] }));
    renderLive();
    deliverGeometry();

    expect(screen.getByTestId('track-map-yellow-sector-1')).toHaveAttribute(
      'stroke-dasharray',
    );
  });
});

describe('flag frame', () => {
  it('should be clear while the session is quiet', () => {
    renderLive();

    expect(screen.getByTestId('flag-frame')).toHaveAttribute(
      'data-flag',
      'none',
    );
  });

  it('should go yellow while a car is in trouble', () => {
    mockPoll(pollResult({ hazards: [HAZARD] }));
    renderLive();

    expect(screen.getByTestId('flag-frame')).toHaveAttribute(
      'data-flag',
      'yellow',
    );
  });

  it('should go yellow when the game flags a sector', () => {
    mockPoll(pollResult({ sectorFlagNames: ['UNKNOWN', 'YELLOW', 'UNKNOWN'] }));
    renderLive();

    expect(screen.getByTestId('flag-frame')).toHaveAttribute(
      'data-flag',
      'yellow',
    );
  });

  it('should frame every live section, not only this one', () => {
    mockPoll(pollResult({ hazards: [HAZARD] }));
    renderLive('/live');

    expect(screen.getByTestId('flag-frame')).toHaveAttribute(
      'data-flag',
      'yellow',
    );
  });

  it('should go red when the game stops the session', () => {
    const stopped = pollResult();
    stopped.data.status.gamePhase = 7;
    mockPoll(stopped);
    renderLive();

    expect(screen.getByTestId('flag-frame')).toHaveAttribute(
      'data-flag',
      'red',
    );
  });
});

describe('hazard alerts', () => {
  it('should draw no alert while nobody is in trouble', () => {
    renderLive('/live');

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should alert on every section while a car is in trouble', () => {
    mockPoll(pollResult({ hazards: [HAZARD] }));
    renderLive('/live');

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Car in trouble');
    expect(alert).toHaveTextContent('#30');
    expect(alert).toHaveTextContent('Driver 3');
    expect(alert).toHaveTextContent('Off track');
  });

  it('should say where in metres until the turns have been worked out', () => {
    mockPoll(pollResult({ hazards: [HAZARD] }));
    renderLive('/live');

    expect(screen.getByRole('alert')).toHaveTextContent('628 m');
  });

  it('should point the game’s camera at the car from the alert', () => {
    mockPoll(pollResult({ hazards: [HAZARD] }));
    renderLive('/live');

    fireEvent.click(within(screen.getByRole('alert')).getByText('Watch'));

    expect(sendMessageMock).toHaveBeenCalledWith(
      CONSTANTS.API.PUT_REPLAY_COMMAND_FOCUS_CAR,
      '3',
    );
  });

  it('should rewind to just before it happened from the alert', () => {
    mockPoll(pollResult({ hazards: [HAZARD] }));
    renderLive('/live');

    fireEvent.click(within(screen.getByRole('alert')).getByText('Rewatch'));

    expect(sendMessageMock).toHaveBeenCalledWith(
      CONSTANTS.API.POST_REPLAY_REWATCH,
      { etSeconds: 312.4, slotId: 3 },
    );
  });

  it('should keep a cleared hazard in the log with its clear time', () => {
    const cleared: LiveHazard = {
      ...HAZARD,
      active: false,
      etEnd: 340,
    };
    mockPoll(pollResult({ hazards: [], hazardLog: [cleared] }));
    renderLive();

    const alerts = screen.getByLabelText('Alerts');
    expect(alerts).toHaveTextContent('Driver 3');
    expect(alerts).toHaveTextContent('cleared 5:40');
    // Resolved, so nothing is shouting about it any more.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should say so when nothing has happened', () => {
    renderLive();

    expect(screen.getByLabelText('Alerts')).toHaveTextContent(
      'No car has gone off or stopped on track.',
    );
  });
});

describe('car state', () => {
  it('should list only the cars with something to show', () => {
    mockPoll(
      pollResult({
        drivers: FIELD.map((entry) =>
          entry.slotId === 4 ? { ...entry, lapInvalidated: true } : entry,
        ),
      }),
    );
    renderLive();

    const table = screen.getByLabelText('Car state');
    expect(within(table).getByText('INVALID LAP')).toBeInTheDocument();
    expect(within(table).getByText('Driver 4')).toBeInTheDocument();
    expect(within(table).queryByText('Driver 5')).not.toBeInTheDocument();
  });

  it('should list the whole field on request', () => {
    renderLive();

    const table = screen.getByLabelText('Car state');
    expect(within(table).queryByText('Driver 5')).not.toBeInTheDocument();

    fireEvent.click(within(table).getByRole('switch'));

    expect(within(table).getByText('Driver 5')).toBeInTheDocument();
    expect(table).toHaveTextContent('8 cars');
  });

  it('should show the real car number from scoring', () => {
    renderLive();
    fireEvent.click(
      within(screen.getByLabelText('Car state')).getByRole('switch'),
    );

    expect(screen.getByLabelText('Car state')).toHaveTextContent('#40');
  });

  it('should show a car’s damage, track-limit steps and impact', () => {
    mockPoll(
      pollResult({
        drivers: FIELD.map((entry) =>
          entry.slotId === 2
            ? {
                ...entry,
                dentSeverity: 2,
                trackLimitSteps: 3,
                lastImpactMagnitude: 1450,
              }
            : entry,
        ),
      }),
    );
    renderLive();

    const row = screen.getByTestId('car-state-row-slot-2');
    expect(row).toHaveTextContent('DAMAGED');
    expect(row).toHaveTextContent('3');
    expect(row).toHaveTextContent('1450');
  });

  it('should say whether every car is on track, in the pit lane or in its garage', () => {
    mockPoll(
      pollResult({
        drivers: FIELD.map((entry) => {
          if (entry.slotId === 2) {
            return { ...entry, inPits: true };
          }
          return entry.slotId === 3 ? { ...entry, inGarageStall: true } : entry;
        }),
      }),
    );
    renderLive();
    fireEvent.click(
      within(screen.getByLabelText('Car state')).getByRole('switch'),
    );

    expect(screen.getByTestId('car-location-slot-1')).toHaveTextContent('TRK');
    expect(screen.getByTestId('car-location-slot-2')).toHaveTextContent('PIT');
    expect(screen.getByTestId('car-location-slot-3')).toHaveTextContent('GAR');
    // One marker per car in the field, none missing.
    expect(screen.getAllByTestId(/^car-location-/)).toHaveLength(8);
  });

  it('should no longer print the raw lap-counting text in the table', () => {
    mockPoll(
      pollResult({
        drivers: FIELD.map((entry) => ({
          ...entry,
          countLapFlag: 'COUNT_LAP_AND_TIME',
        })),
      }),
    );
    renderLive();
    fireEvent.click(
      within(screen.getByLabelText('Car state')).getByRole('switch'),
    );

    expect(
      within(screen.getByLabelText('Car state')).queryByText(
        'COUNT_LAP_AND_TIME',
      ),
    ).not.toBeInTheDocument();
  });

  it('should focus the car when its row is clicked', () => {
    mockPoll(
      pollResult({
        drivers: FIELD.map((entry) =>
          entry.slotId === 4 ? { ...entry, lapInvalidated: true } : entry,
        ),
      }),
    );
    renderLive();

    fireEvent.click(screen.getByTestId('car-state-row-slot-4'));

    expect(sendMessageMock).toHaveBeenCalledWith(
      CONSTANTS.API.PUT_REPLAY_COMMAND_FOCUS_CAR,
      '4',
    );
  });
});
