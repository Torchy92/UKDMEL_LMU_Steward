import { useEffect, useRef, useState } from 'react';
import { CONSTANTS } from '@constants';
import { LiveTelemetrySample } from '@types';
import { sendMessage } from '../utils/postMessage';
import { useApi } from '../providers/ApiContext';

/** How often the buffer in main is asked for anything new. */
const POLL_INTERVAL_MS = 200;

/** About a minute of trace at ten samples a second. */
export const TELEMETRY_WINDOW_SAMPLES = 600;

/** How long without a sample before the panel says the stream has stopped. */
const STALE_AFTER_MS = 3000;

/**
 * The longest the panel will wait before asking main to point the stream at its
 * car again. Several windows can share one stream, and two disagreeing about
 * whose it is must not turn into two of them re-asserting every poll.
 */
const REASSERT_INTERVAL_MS = 1000;

export type DriverTelemetryStatus =
  /** Nothing is being asked for: no car, or the view is not live. */
  | 'idle'
  /** Asked, and nothing has arrived — no session running, or the car is gone. */
  | 'waiting'
  | 'streaming';

export interface DriverTelemetry {
  samples: LiveTelemetrySample[];
  latest?: LiveTelemetrySample;
  status: DriverTelemetryStatus;
}

const IDLE: DriverTelemetry = { samples: [], status: 'idle' };

/**
 * Live telemetry for one car, from the sidecar's ten-a-second stream.
 *
 * Asking is what turns the stream on: the sidecar sends nothing for a car until
 * told to, so this tells main which car on mount and again on every change, and
 * tells it to stop on unmount. The samples then come back by polling — newer than
 * the last one held — like every other live channel here.
 *
 * **Holds the last minute and no more.** The trace is for reading what a car has
 * just done; anything older is a recording, which this does not claim to be.
 */
export const useDriverTelemetry = (
  slotId: number | undefined,
  enabled: boolean,
): DriverTelemetry => {
  const { subscribeToApiChannel } = useApi();
  const [state, setState] = useState<DriverTelemetry>(IDLE);

  /*
    The newest sample number held, read by the poll rather than closed over so a
    reply landing between renders is always judged against the latest.
  */
  const cursor = useRef(0);
  const lastSampleAt = useRef(0);
  const lastAssertAt = useRef(0);

  useEffect(() => {
    cursor.current = 0;
    lastSampleAt.current = 0;

    if (!enabled || slotId === undefined) {
      setState((previous) => (previous === IDLE ? previous : IDLE));
      return undefined;
    }

    setState({ samples: [], status: 'waiting' });
    sendMessage(CONSTANTS.API.POST_TELEMETRY_WATCH, { slotId });
    lastAssertAt.current = Date.now();

    const unsubscribe = subscribeToApiChannel(
      CONSTANTS.API.GET_LIVE_TELEMETRY,
      (payload: unknown) => {
        const response = payload as {
          status?: string;
          data?: {
            slotId?: number;
            watching?: number;
            samples?: LiveTelemetrySample[];
          };
        };

        // A reply to an earlier car, landing late, is not this car's.
        if (
          response?.status !== 'success' ||
          response.data?.slotId !== slotId
        ) {
          return;
        }

        if (response.data.watching !== slotId) {
          // The stream is pointing somewhere else — another window, or the
          // sidecar restarted. Take it back, but not on every poll.
          if (Date.now() - lastAssertAt.current >= REASSERT_INTERVAL_MS) {
            lastAssertAt.current = Date.now();
            sendMessage(CONSTANTS.API.POST_TELEMETRY_WATCH, { slotId });
          }
          return;
        }

        const incoming = response.data.samples ?? [];
        if (incoming.length === 0) {
          return;
        }

        cursor.current = incoming[incoming.length - 1].n;
        lastSampleAt.current = Date.now();
        setState((previous) => {
          const samples = [...previous.samples, ...incoming].slice(
            -TELEMETRY_WINDOW_SAMPLES,
          );
          return {
            samples,
            latest: samples[samples.length - 1],
            status: 'streaming',
          };
        });
      },
    );

    const poll = () =>
      sendMessage(CONSTANTS.API.GET_LIVE_TELEMETRY, {
        slotId,
        since: cursor.current,
      });
    poll();
    const pollId = setInterval(poll, POLL_INTERVAL_MS);

    // A stream that stops is a session paused or ended, and the panel should say
    // so rather than hold the last frame as though it were current.
    const staleId = setInterval(() => {
      if (
        lastSampleAt.current > 0 &&
        Date.now() - lastSampleAt.current > STALE_AFTER_MS
      ) {
        setState((previous) =>
          previous.status === 'waiting'
            ? previous
            : { ...previous, status: 'waiting' },
        );
      }
    }, 1000);

    return () => {
      clearInterval(pollId);
      clearInterval(staleId);
      unsubscribe?.();
      sendMessage(CONSTANTS.API.POST_TELEMETRY_WATCH, { slotId: null });
    };
  }, [enabled, slotId, subscribeToApiChannel]);

  return state;
};
