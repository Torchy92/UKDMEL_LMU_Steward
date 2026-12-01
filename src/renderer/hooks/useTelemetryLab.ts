import { useCallback, useEffect, useRef, useState } from 'react';
import { CONSTANTS } from '@constants';
import {
  TelemetryLapData,
  TelemetrySessionDetail,
  TelemetrySessionSummary,
} from '@/shared/telemetryLab';
import { useApi } from '../providers/ApiContext';
import { sendMessage } from '../utils/postMessage';

export type Loadable<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'error'; message: string };

interface Reply<T> {
  status?: string;
  id?: unknown;
  lap?: unknown;
  data?: T;
  message?: string;
}

export const lapKey = (id: string, lap: number): string => `${id}|${lap}`;

/**
 * The logged telemetry, asked for as the screen needs it: the list of stints
 * once, one stint's laps when it is picked, and a lap's data when it is put on
 * a chart.
 *
 * Laps are kept once loaded, so putting a lap back on the chart is instant, and
 * a lap from a different stint — or a different day — can sit beside the one
 * being studied.
 */
export const useTelemetryLab = () => {
  const { subscribeToApiChannel } = useApi();
  const [sessions, setSessions] = useState<Loadable<TelemetrySessionSummary[]>>(
    { status: 'loading' },
  );
  const [details, setDetails] = useState<
    Record<string, Loadable<TelemetrySessionDetail>>
  >({});
  const [laps, setLaps] = useState<Record<string, Loadable<TelemetryLapData>>>(
    {},
  );
  // What has been asked for already, so a re-render does not ask again.
  const asked = useRef(new Set<string>());

  useEffect(() => {
    const unsubscribeSessions = subscribeToApiChannel(
      CONSTANTS.API.GET_TELEMETRY_SESSIONS,
      (payload: unknown) => {
        const reply = payload as Reply<TelemetrySessionSummary[]>;
        setSessions(
          reply?.status === 'success' && Array.isArray(reply.data)
            ? { status: 'ready', data: reply.data }
            : {
                status: 'error',
                message: reply?.message ?? 'Unable to read telemetry.',
              },
        );
      },
    );

    const unsubscribeSession = subscribeToApiChannel(
      CONSTANTS.API.GET_TELEMETRY_SESSION,
      (payload: unknown) => {
        const reply = payload as Reply<TelemetrySessionDetail>;
        if (typeof reply?.id !== 'string') {
          return;
        }
        const { id } = reply;
        setDetails((current) => ({
          ...current,
          [id]:
            reply.status === 'success' && reply.data
              ? { status: 'ready', data: reply.data }
              : {
                  status: 'error',
                  message: reply.message ?? 'That file could not be read.',
                },
        }));
      },
    );

    const unsubscribeLap = subscribeToApiChannel(
      CONSTANTS.API.GET_TELEMETRY_LAP,
      (payload: unknown) => {
        const reply = payload as Reply<TelemetryLapData>;
        if (typeof reply?.id !== 'string' || typeof reply.lap !== 'number') {
          return;
        }
        const key = lapKey(reply.id, reply.lap);
        setLaps((current) => ({
          ...current,
          [key]:
            reply.status === 'success' && reply.data
              ? { status: 'ready', data: reply.data }
              : {
                  status: 'error',
                  message: reply.message ?? 'That lap has no data.',
                },
        }));
      },
    );

    sendMessage(CONSTANTS.API.GET_TELEMETRY_SESSIONS);

    return () => {
      unsubscribeSessions?.();
      unsubscribeSession?.();
      unsubscribeLap?.();
    };
  }, [subscribeToApiChannel]);

  const refresh = useCallback(() => {
    asked.current.clear();
    setDetails({});
    setLaps({});
    setSessions({ status: 'loading' });
    sendMessage(CONSTANTS.API.GET_TELEMETRY_SESSIONS);
  }, []);

  const loadSession = useCallback((id: string) => {
    const key = `session|${id}`;
    if (asked.current.has(key)) {
      return;
    }
    asked.current.add(key);
    setDetails((current) => ({ ...current, [id]: { status: 'loading' } }));
    sendMessage(CONSTANTS.API.GET_TELEMETRY_SESSION, { id });
  }, []);

  const loadLap = useCallback((id: string, lap: number) => {
    const key = lapKey(id, lap);
    if (asked.current.has(key)) {
      return;
    }
    asked.current.add(key);
    setLaps((current) => ({ ...current, [key]: { status: 'loading' } }));
    sendMessage(CONSTANTS.API.GET_TELEMETRY_LAP, { id, lap });
  }, []);

  return { sessions, details, laps, refresh, loadSession, loadLap };
};
