import { act, renderHook } from '@testing-library/react';
import { GREEN_FLASH_MS } from '../utils/liveFlagState';
import { NO_SECTOR_YELLOWS } from '../utils/liveSectorState';
import { useFlagFrameState } from './useFlagFrameState';

const inputs = (
  overrides: Partial<Parameters<typeof useFlagFrameState>[0]> = {},
) => ({
  phase: 'green' as const,
  yellowFlagName: 'NONE',
  sectorYellows: NO_SECTOR_YELLOWS,
  hazardCount: 0,
  ...overrides,
});

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useFlagFrameState', () => {
  it('should show nothing for a session that is simply green', () => {
    const { result } = renderHook(() => useFlagFrameState(inputs()));

    expect(result.current).toBe('none');
  });

  it('should not flash green at a view that opens mid-session', () => {
    const { result } = renderHook(() => useFlagFrameState(inputs()));

    act(() => {
      jest.advanceTimersByTime(GREEN_FLASH_MS * 2);
    });

    expect(result.current).toBe('none');
  });

  it('should show yellow while a car is in trouble', () => {
    const { result } = renderHook(() =>
      useFlagFrameState(inputs({ hazardCount: 1 })),
    );

    expect(result.current).toBe('yellow');
  });

  it('should show red while the session is stopped', () => {
    const { result } = renderHook(() =>
      useFlagFrameState(inputs({ phase: 'red' })),
    );

    expect(result.current).toBe('red');
  });

  it('should show green once a yellow clears, and then nothing', () => {
    const { result, rerender } = renderHook(
      (props) => useFlagFrameState(props),
      { initialProps: inputs({ hazardCount: 1 }) },
    );
    expect(result.current).toBe('yellow');

    rerender(inputs({ hazardCount: 0 }));
    expect(result.current).toBe('green');

    act(() => {
      jest.advanceTimersByTime(GREEN_FLASH_MS - 1);
    });
    expect(result.current).toBe('green');

    act(() => {
      jest.advanceTimersByTime(2);
    });
    expect(result.current).toBe('none');
  });

  it('should show green once a red clears', () => {
    const { result, rerender } = renderHook(
      (props) => useFlagFrameState(props),
      { initialProps: inputs({ phase: 'red' }) },
    );

    rerender(inputs({ phase: 'green' }));

    expect(result.current).toBe('green');
  });

  it('should go straight back to yellow if trouble returns during the green', () => {
    const { result, rerender } = renderHook(
      (props) => useFlagFrameState(props),
      { initialProps: inputs({ hazardCount: 1 }) },
    );
    rerender(inputs({ hazardCount: 0 }));
    expect(result.current).toBe('green');

    rerender(inputs({ hazardCount: 2 }));

    expect(result.current).toBe('yellow');
  });

  it('should not bring the green back after trouble returns and clears again the old timer', () => {
    const { result, rerender } = renderHook(
      (props) => useFlagFrameState(props),
      { initialProps: inputs({ hazardCount: 1 }) },
    );
    rerender(inputs({ hazardCount: 0 }));
    act(() => {
      jest.advanceTimersByTime(GREEN_FLASH_MS - 100);
    });

    rerender(inputs({ hazardCount: 1 }));
    rerender(inputs({ hazardCount: 0 }));
    act(() => {
      jest.advanceTimersByTime(200);
    });

    // A fresh green, not the previous one cut short by its own old timer.
    expect(result.current).toBe('green');
  });

  it('should go from red to yellow with no green between', () => {
    const { result, rerender } = renderHook(
      (props) => useFlagFrameState(props),
      { initialProps: inputs({ phase: 'red', hazardCount: 1 }) },
    );

    rerender(inputs({ phase: 'green', hazardCount: 1 }));

    expect(result.current).toBe('yellow');
  });
});
