import React from 'react';
import '@testing-library/jest-dom';
import { act, render, screen } from '@testing-library/react';
import { CONSTANTS } from '@constants';
import { ManufacturerBadgeProvider } from '../../providers/ManufacturerBadgeContext';
import { useApi } from '../../providers/ApiContext';
import { sendMessage } from '../../utils/postMessage';
import { CarBadge } from './CarBadge';

jest.mock('../../providers/ApiContext', () => ({ useApi: jest.fn() }));
jest.mock('../../utils/postMessage', () => ({ sendMessage: jest.fn() }));

const useApiMock = useApi as jest.MockedFunction<typeof useApi>;
const sendMessageMock = sendMessage as jest.MockedFunction<typeof sendMessage>;

const BMW = 'data:image/svg+xml;base64,Qk1X';
const TOYOTA = 'data:image/svg+xml;base64,VE9ZT1RB';

let subscribers: Record<string, (payload: unknown) => void>;

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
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

afterEach(() => {
  jest.useRealTimers();
});

const badgeRequests = () =>
  sendMessageMock.mock.calls.filter(
    ([channel]) => channel === CONSTANTS.API.GET_MANUFACTURER_BADGES,
  ).length;

/** Main answering the request, as it does. */
const mainReplies = (data: unknown, status = 'success') =>
  act(() => {
    subscribers[CONSTANTS.API.GET_MANUFACTURER_BADGES]?.({ status, data });
  });

const withProvider = (brand?: string) =>
  render(
    <ManufacturerBadgeProvider>
      <CarBadge brand={brand} />
    </ManufacturerBadgeProvider>,
  );

describe('CarBadge', () => {
  it('should draw the make’s badge once the game’s badges have arrived', () => {
    withProvider('BMW');

    mainReplies({ BMW, Toyota: TOYOTA });

    const badge = screen.getByTestId('car-badge');
    expect(badge).toHaveAttribute('src', BMW);
    expect(badge).toHaveAttribute('data-brand', 'BMW');
  });

  it('should draw nothing before the badges have arrived', () => {
    withProvider('BMW');

    expect(screen.queryByTestId('car-badge')).not.toBeInTheDocument();
  });

  it('should draw nothing for a car with no known make', () => {
    withProvider(undefined);
    mainReplies({ BMW });

    expect(screen.queryByTestId('car-badge')).not.toBeInTheDocument();
  });

  it('should draw nothing for a make the game has no badge for', () => {
    withProvider('Ferrari');
    mainReplies({ BMW });

    expect(screen.queryByTestId('car-badge')).not.toBeInTheDocument();
  });

  it('should draw nothing where there is no provider at all', () => {
    render(<CarBadge brand="BMW" />);

    expect(screen.queryByTestId('car-badge')).not.toBeInTheDocument();
  });

  it('should be decorative, since the number beside it identifies the car', () => {
    withProvider('BMW');
    mainReplies({ BMW });

    expect(screen.getByTestId('car-badge')).toHaveAttribute('alt', '');
  });

  it('should show the make on hover', () => {
    withProvider('BMW');
    mainReplies({ BMW });

    expect(screen.getByTestId('car-badge')).toHaveAttribute('title', 'BMW');
  });
});

describe('ManufacturerBadgeProvider loading', () => {
  it('should ask main for the badges once on mount', () => {
    withProvider('BMW');

    expect(badgeRequests()).toBe(1);
  });

  it('should ask again later when the first answer had none', () => {
    withProvider('BMW');
    mainReplies({});

    act(() => {
      jest.advanceTimersByTime(30_000);
    });

    expect(badgeRequests()).toBe(2);
  });

  it('should treat a failed answer as none and ask again', () => {
    withProvider('BMW');
    mainReplies(undefined, 'error');

    act(() => {
      jest.advanceTimersByTime(30_000);
    });

    expect(badgeRequests()).toBe(2);
  });

  it('should stop asking once it has the badges', () => {
    withProvider('BMW');
    mainReplies({ BMW });

    act(() => {
      jest.advanceTimersByTime(10 * 60_000);
    });

    expect(badgeRequests()).toBe(1);
  });

  it('should give up after a few tries for a machine that has none', () => {
    withProvider('BMW');

    for (let i = 0; i < 10; i += 1) {
      mainReplies({});
      act(() => {
        jest.advanceTimersByTime(30_000);
      });
    }

    expect(badgeRequests()).toBe(5);
  });

  it('should pick the badges up when they arrive late', () => {
    withProvider('BMW');
    mainReplies({});
    act(() => {
      jest.advanceTimersByTime(30_000);
    });

    mainReplies({ BMW });

    expect(screen.getByTestId('car-badge')).toHaveAttribute('src', BMW);
  });
});
