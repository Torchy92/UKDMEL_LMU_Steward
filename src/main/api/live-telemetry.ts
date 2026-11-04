import { CONSTANTS } from '@constants';
import { setSidecarWatch } from './live-capture';
import { telemetryBuffer } from './live-telemetry-buffer';

/**
 * Choose which car's telemetry is streamed. `slotId: null` stops it.
 *
 * No reply: a renderer that wants to know whether it worked looks at what comes
 * back from `getLiveTelemetry`, which is the only thing that can say.
 */
export const postTelemetryWatch = (
  _event: Electron.IpcMainEvent,
  payload: { slotId?: unknown } | undefined,
) => {
  const slot = payload?.slotId;
  setSidecarWatch(typeof slot === 'number' ? slot : undefined);
};

/**
 * Samples for the watched car newer than `since`.
 *
 * Answers with `watching` as well, so a renderer asking for a car that is no
 * longer the watched one — another window changed it, or the app restarted —
 * can see that and ask again rather than waiting on a stream that has moved.
 */
export const getLiveTelemetry = (
  event: Electron.IpcMainEvent,
  payload: { slotId?: unknown; since?: unknown } | undefined,
) => {
  const watching = telemetryBuffer.watched();
  const since = typeof payload?.since === 'number' ? payload.since : 0;
  const asked = payload?.slotId;

  event.reply(CONSTANTS.API.GET_LIVE_TELEMETRY, {
    status: 'success',
    data: {
      slotId: asked,
      watching,
      samples:
        typeof asked === 'number' && asked === watching
          ? telemetryBuffer.since(since)
          : [],
    },
  });
};
