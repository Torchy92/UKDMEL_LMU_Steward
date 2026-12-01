import { existsSync } from 'fs';
import path from 'path';
import { app } from 'electron';
import { CONSTANTS } from '@constants';
import { TrackHeightPoint } from '@/shared/telemetryLab';
import { getConfiguredLmuExecutablePath } from '../lmu-launch';
import { withWorldPath } from './elevation';
import {
  isSafeSessionId,
  listSessions,
  parseSessionFileName,
  readLapData,
  readSessionDetail,
} from './sessions';
import { captureTrackHeights, loadTrackHeights } from './track-heights';

const heightsDirectory = (): string =>
  path.join(app.getPath('userData'), 'track-heights');

/** Heights already read this run, so paging through laps does not reread disk. */
const heightsInMemory = new Map<string, TrackHeightPoint[]>();

/**
 * The stored height profile for a circuit, asking the running game for it if
 * this is the first time it has been needed. `null` when there is none and the
 * game cannot supply it; the lap is then drawn flat.
 */
const heightsFor = async (
  trackName: string,
): Promise<TrackHeightPoint[] | null> => {
  const key = trackName.toLowerCase();
  const remembered = heightsInMemory.get(key);
  if (remembered) {
    return remembered;
  }

  let stored = await loadTrackHeights(heightsDirectory(), trackName);
  if (!stored) {
    const captured = await captureTrackHeights(
      heightsDirectory(),
      CONSTANTS.LMU_API_BASE_URL,
    );
    // Only the track the game has loaded can be captured: it may not be this one.
    if (captured && captured.toLowerCase() === key) {
      stored = await loadTrackHeights(heightsDirectory(), trackName);
    }
  }
  if (stored) {
    heightsInMemory.set(key, stored);
  }
  return stored;
};

/**
 * IPC for the telemetry analysis screen.
 *
 * The folder is `LOG` beside the game's executable. Every reply echoes the
 * request it answers — the screen can have two laps in flight at once, and a
 * reply that did not say which it was for would be guesswork.
 */

const MISSING_LOG_MESSAGE =
  'The game’s LOG folder was not found. Set the LMU executable path in Settings.';

const logDirectory = async (): Promise<string | null> => {
  const executable = await getConfiguredLmuExecutablePath();
  if (!executable) {
    return null;
  }
  const directory = path.join(path.dirname(executable), 'LOG');
  return existsSync(directory) ? directory : null;
};

const toMessage = (error: unknown): string =>
  error instanceof Error ? error.message : 'Unable to read telemetry.';

export const getTelemetrySessions = async (event: Electron.IpcMainEvent) => {
  try {
    const directory = await logDirectory();
    if (!directory) {
      event.reply(CONSTANTS.API.GET_TELEMETRY_SESSIONS, {
        status: 'error',
        message: MISSING_LOG_MESSAGE,
      });
      return;
    }
    event.reply(CONSTANTS.API.GET_TELEMETRY_SESSIONS, {
      status: 'success',
      data: await listSessions(directory),
    });
  } catch (error: unknown) {
    event.reply(CONSTANTS.API.GET_TELEMETRY_SESSIONS, {
      status: 'error',
      message: toMessage(error),
    });
  }
};

export const getTelemetrySession = async (
  event: Electron.IpcMainEvent,
  request?: { id?: unknown },
) => {
  const id = request?.id;
  try {
    const directory = await logDirectory();
    if (!directory || !isSafeSessionId(id)) {
      event.reply(CONSTANTS.API.GET_TELEMETRY_SESSION, {
        status: 'error',
        id,
        message: directory
          ? 'That is not a telemetry file.'
          : MISSING_LOG_MESSAGE,
      });
      return;
    }
    const detail = await readSessionDetail(directory, id);
    event.reply(
      CONSTANTS.API.GET_TELEMETRY_SESSION,
      detail
        ? { status: 'success', id, data: detail }
        : { status: 'error', id, message: 'That file could not be read.' },
    );
  } catch (error: unknown) {
    event.reply(CONSTANTS.API.GET_TELEMETRY_SESSION, {
      status: 'error',
      id,
      message: toMessage(error),
    });
  }
};

export const getTelemetryLap = async (
  event: Electron.IpcMainEvent,
  request?: { id?: unknown; lap?: unknown },
) => {
  const id = request?.id;
  const lap = request?.lap;
  try {
    const directory = await logDirectory();
    if (!directory || !isSafeSessionId(id) || typeof lap !== 'number') {
      event.reply(CONSTANTS.API.GET_TELEMETRY_LAP, {
        status: 'error',
        id,
        lap,
        message: directory
          ? 'That lap was not understood.'
          : MISSING_LOG_MESSAGE,
      });
      return;
    }
    const lapData = await readLapData(directory, id, lap);
    const track = parseSessionFileName(id)?.track;
    const data = lapData
      ? withWorldPath(lapData, track ? await heightsFor(track) : null)
      : null;
    event.reply(
      CONSTANTS.API.GET_TELEMETRY_LAP,
      data
        ? { status: 'success', id, lap, data }
        : { status: 'error', id, lap, message: 'That lap has no data.' },
    );
  } catch (error: unknown) {
    event.reply(CONSTANTS.API.GET_TELEMETRY_LAP, {
      status: 'error',
      id,
      lap,
      message: toMessage(error),
    });
  }
};
