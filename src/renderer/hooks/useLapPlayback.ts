import { useCallback, useEffect, useRef, useState } from 'react';

/** How often the playhead moves. 20 steps a second reads as smooth motion. */
const TICK_MS = 50;

export const PLAYBACK_RATES = [0.25, 0.5, 1, 2, 4] as const;

export interface LapPlayback {
  /** Seconds since the lap began. */
  time: number;
  playing: boolean;
  rate: number;
  play: () => void;
  pause: () => void;
  seek: (seconds: number) => void;
  setRate: (rate: number) => void;
}

/**
 * A playhead for replaying a lap in real time (or slower, or faster), which is
 * what puts the car — and the ghost — in motion on the map.
 *
 * `duration` is the length of the lap being studied; a different lap starts
 * again from the beginning, stopped. Playing from the end plays from the start.
 */
export const useLapPlayback = (duration: number): LapPlayback => {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const clock = useRef(0);

  useEffect(() => {
    clock.current = 0;
    setTime(0);
    setPlaying(false);
  }, [duration]);

  useEffect(() => {
    if (!playing) {
      return undefined;
    }
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      const next = clock.current + ((now - last) / 1000) * rate;
      last = now;
      if (next >= duration) {
        clock.current = duration;
        setTime(duration);
        setPlaying(false);
        return;
      }
      clock.current = next;
      setTime(next);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [playing, rate, duration]);

  const play = useCallback(() => {
    if (clock.current >= duration) {
      clock.current = 0;
      setTime(0);
    }
    setPlaying(duration > 0);
  }, [duration]);

  const pause = useCallback(() => setPlaying(false), []);

  const seek = useCallback(
    (seconds: number) => {
      const clamped = Math.min(duration, Math.max(0, seconds));
      clock.current = clamped;
      setTime(clamped);
    },
    [duration],
  );

  return { time, playing, rate, play, pause, seek, setRate };
};
