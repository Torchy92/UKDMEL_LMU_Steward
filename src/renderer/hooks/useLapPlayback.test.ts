import { act, renderHook } from '@testing-library/react';
import { useLapPlayback } from './useLapPlayback';

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useLapPlayback', () => {
  it('should start stopped at the beginning', () => {
    const { result } = renderHook(() => useLapPlayback(60));

    expect(result.current).toMatchObject({ time: 0, playing: false, rate: 1 });
  });

  it('should move on in real time while playing', () => {
    const { result } = renderHook(() => useLapPlayback(60));

    act(() => result.current.play());
    act(() => {
      jest.advanceTimersByTime(2000);
    });

    expect(result.current.time).toBeCloseTo(2, 0);
    expect(result.current.playing).toBe(true);
  });

  it('should hold still when paused', () => {
    const { result } = renderHook(() => useLapPlayback(60));
    act(() => result.current.play());
    act(() => {
      jest.advanceTimersByTime(1000);
    });

    act(() => result.current.pause());
    const held = result.current.time;
    act(() => {
      jest.advanceTimersByTime(3000);
    });

    expect(result.current.time).toBe(held);
  });

  it('should run faster at a higher rate', () => {
    const { result } = renderHook(() => useLapPlayback(600));
    act(() => result.current.setRate(4));
    act(() => result.current.play());

    act(() => {
      jest.advanceTimersByTime(2000);
    });

    expect(result.current.time).toBeCloseTo(8, 0);
  });

  it('should stop at the end of the lap', () => {
    const { result } = renderHook(() => useLapPlayback(3));
    act(() => result.current.play());

    act(() => {
      jest.advanceTimersByTime(10000);
    });

    expect(result.current.time).toBe(3);
    expect(result.current.playing).toBe(false);
  });

  it('should play again from the start once it has finished', () => {
    const { result } = renderHook(() => useLapPlayback(3));
    act(() => result.current.play());
    act(() => {
      jest.advanceTimersByTime(10000);
    });

    act(() => result.current.play());

    expect(result.current.time).toBe(0);
    expect(result.current.playing).toBe(true);
  });

  it('should jump to a time, within the lap', () => {
    const { result } = renderHook(() => useLapPlayback(60));

    act(() => result.current.seek(25));
    expect(result.current.time).toBe(25);

    act(() => result.current.seek(500));
    expect(result.current.time).toBe(60);

    act(() => result.current.seek(-5));
    expect(result.current.time).toBe(0);
  });

  it('should carry on from where it was jumped to', () => {
    const { result } = renderHook(() => useLapPlayback(60));
    act(() => result.current.seek(10));

    act(() => result.current.play());
    act(() => {
      jest.advanceTimersByTime(1000);
    });

    expect(result.current.time).toBeCloseTo(11, 0);
  });

  it('should start again, stopped, for a different lap', () => {
    const { result, rerender } = renderHook(
      ({ duration }) => useLapPlayback(duration),
      { initialProps: { duration: 60 } },
    );
    act(() => result.current.play());
    act(() => {
      jest.advanceTimersByTime(2000);
    });

    rerender({ duration: 80 });

    expect(result.current.time).toBe(0);
    expect(result.current.playing).toBe(false);
  });

  it('should not play a lap with no length', () => {
    const { result } = renderHook(() => useLapPlayback(0));

    act(() => result.current.play());

    expect(result.current.playing).toBe(false);
  });
});
