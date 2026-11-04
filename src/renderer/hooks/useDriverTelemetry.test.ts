import { act, renderHook } from '@testing-library/react';
import { CONSTANTS } from '@constants';
import { LiveTelemetrySample } from '@types';
import { useApi } from '../providers/ApiContext';
import { sendMessage } from '../utils/postMessage';
import {
  TELEMETRY_WINDOW_SAMPLES,
  useDriverTelemetry,
} from './useDriverTelemetry';

jest.mock('../providers/ApiContext', () => ({ useApi: jest.fn() }));
jest.mock('../utils/postMessage', () => ({ sendMessage: jest.fn() }));

const useApiMock = useApi as jest.MockedFunction<typeof useApi>;
const sendMessageMock = sendMessage as jest.MockedFunction<typeof sendMessage>;

let subscribers: Record<string, (payload: unknown) => void>;
const unsubscribe = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  subscribers = {};
  useApiMock.mockReturnValue({
    subscribeToApiChannel: jest.fn(
      (channel: string, callback: (payload: unknown) => void) => {
        subscribers[channel] = callback;
        return unsubscribe;
      },
    ),
  } as unknown as ReturnType<typeof useApi>);
});

afterEach(() => {
  jest.useRealTimers();
});

const sample = (n: number, slotId = 5): LiveTelemetrySample =>
  ({ n, slotId, et: n / 10, speedKph: 100 + n }) as LiveTelemetrySample;

const reply = (
  data: { slotId: number; watching?: number; samples?: LiveTelemetrySample[] },
  status = 'success',
) =>
  act(() => {
    subscribers[CONSTANTS.API.GET_LIVE_TELEMETRY]?.({
      status,
      data: { watching: data.slotId, samples: [], ...data },
    });
  });

const watchCalls = () =>
  sendMessageMock.mock.calls.filter(
    ([channel]) => channel === CONSTANTS.API.POST_TELEMETRY_WATCH,
  );

describe('useDriverTelemetry', () => {
  it('should do nothing while there is no car to follow', () => {
    const { result } = renderHook(() => useDriverTelemetry(undefined, true));

    expect(result.current.status).toBe('idle');
    expect(sendMessageMock).not.toHaveBeenCalled();
  });

  it('should do nothing when the view is not live', () => {
    const { result } = renderHook(() => useDriverTelemetry(5, false));

    expect(result.current.status).toBe('idle');
    expect(sendMessageMock).not.toHaveBeenCalled();
  });

  it('should ask for the car and then wait for it', () => {
    const { result } = renderHook(() => useDriverTelemetry(5, true));

    expect(watchCalls()).toEqual([
      [CONSTANTS.API.POST_TELEMETRY_WATCH, { slotId: 5 }],
    ]);
    expect(result.current.status).toBe('waiting');
  });

  it('should poll for anything newer than the last sample it holds', () => {
    renderHook(() => useDriverTelemetry(5, true));
    reply({ slotId: 5, samples: [sample(1), sample(2), sample(3)] });
    sendMessageMock.mockClear();

    act(() => {
      jest.advanceTimersByTime(250);
    });

    expect(sendMessageMock).toHaveBeenCalledWith(
      CONSTANTS.API.GET_LIVE_TELEMETRY,
      { slotId: 5, since: 3 },
    );
  });

  it('should collect samples and report the newest as the latest', () => {
    const { result } = renderHook(() => useDriverTelemetry(5, true));

    reply({ slotId: 5, samples: [sample(1), sample(2)] });
    reply({ slotId: 5, samples: [sample(3)] });

    expect(result.current.status).toBe('streaming');
    expect(result.current.samples.map((entry) => entry.n)).toEqual([1, 2, 3]);
    expect(result.current.latest?.n).toBe(3);
  });

  it('should keep only the last minute', () => {
    const { result } = renderHook(() => useDriverTelemetry(5, true));
    const many = Array.from({ length: TELEMETRY_WINDOW_SAMPLES + 50 }, (_, i) =>
      sample(i + 1),
    );

    reply({ slotId: 5, samples: many });

    expect(result.current.samples).toHaveLength(TELEMETRY_WINDOW_SAMPLES);
    expect(result.current.samples[0].n).toBe(51);
  });

  it('should ignore a reply about a car it is no longer following', () => {
    const { result, rerender } = renderHook(
      ({ slot }) => useDriverTelemetry(slot, true),
      { initialProps: { slot: 5 } },
    );
    rerender({ slot: 9 });

    reply({ slotId: 5, samples: [sample(1, 5)] });

    expect(result.current.samples).toEqual([]);
  });

  it('should start a fresh trace for a new car', () => {
    const { result, rerender } = renderHook(
      ({ slot }) => useDriverTelemetry(slot, true),
      { initialProps: { slot: 5 } },
    );
    reply({ slotId: 5, samples: [sample(1)] });

    rerender({ slot: 9 });

    expect(result.current.samples).toEqual([]);
    expect(result.current.status).toBe('waiting');
    expect(watchCalls().at(-1)).toEqual([
      CONSTANTS.API.POST_TELEMETRY_WATCH,
      { slotId: 9 },
    ]);
  });

  it('should ask main to stop the stream when it unmounts', () => {
    const { unmount } = renderHook(() => useDriverTelemetry(5, true));

    unmount();

    expect(watchCalls().at(-1)).toEqual([
      CONSTANTS.API.POST_TELEMETRY_WATCH,
      { slotId: null },
    ]);
    expect(unsubscribe).toHaveBeenCalled();
  });

  it('should ask main to stop the stream when the view stops being live', () => {
    const { rerender } = renderHook(({ live }) => useDriverTelemetry(5, live), {
      initialProps: { live: true },
    });

    rerender({ live: false });

    expect(watchCalls().at(-1)).toEqual([
      CONSTANTS.API.POST_TELEMETRY_WATCH,
      { slotId: null },
    ]);
  });

  it('should take the stream back when it is pointing at another car', () => {
    renderHook(() => useDriverTelemetry(5, true));
    jest.advanceTimersByTime(1500);
    watchCalls().length = 0;
    sendMessageMock.mockClear();

    reply({ slotId: 5, watching: 9 });

    expect(watchCalls()).toEqual([
      [CONSTANTS.API.POST_TELEMETRY_WATCH, { slotId: 5 }],
    ]);
  });

  it('should not re-assert on every poll when another window keeps changing it', () => {
    renderHook(() => useDriverTelemetry(5, true));
    jest.advanceTimersByTime(1500);
    sendMessageMock.mockClear();

    reply({ slotId: 5, watching: 9 });
    reply({ slotId: 5, watching: 9 });
    reply({ slotId: 5, watching: 9 });

    expect(watchCalls()).toHaveLength(1);
  });

  it('should say the stream has stopped when samples stop arriving', () => {
    const { result } = renderHook(() => useDriverTelemetry(5, true));
    reply({ slotId: 5, samples: [sample(1)] });
    expect(result.current.status).toBe('streaming');

    act(() => {
      jest.advanceTimersByTime(5000);
    });

    expect(result.current.status).toBe('waiting');
    // The last readings are kept to read, not thrown away.
    expect(result.current.latest?.n).toBe(1);
  });

  it('should ignore a failed reply', () => {
    const { result } = renderHook(() => useDriverTelemetry(5, true));

    reply({ slotId: 5, samples: [sample(1)] }, 'error');

    expect(result.current.samples).toEqual([]);
  });
});
