/**
 * @jest-environment node
 */
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { buildStint } from './ldFixture';
import {
  isSafeSessionId,
  listSessions,
  parseSessionFileName,
  readLapData,
  readSessionDetail,
  resetSessionCacheForTests,
} from './sessions';

const NAME = '2026-11-30 - 21-37-31 - Circuit de Spa-Francorchamps - P1.ld';

let directory: string;

beforeEach(() => {
  resetSessionCacheForTests();
  directory = mkdtempSync(path.join(os.tmpdir(), 'lmu-ld-'));
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

/** Big enough to count as a stint, small enough to be quick. */
const bigFile = () => Buffer.concat([buildStint(), Buffer.alloc(60 * 1024)]);

describe('parseSessionFileName', () => {
  it('should read the start, the track and the session from the name', () => {
    expect(parseSessionFileName(NAME)).toEqual({
      id: NAME,
      track: 'Circuit de Spa-Francorchamps',
      sessionCode: 'P1',
      startedAt: '2026-11-30T21:37:31',
    });
  });

  it('should keep a track name that itself has a dash', () => {
    expect(
      parseSessionFileName(
        '2026-01-02 - 03-04-05 - Mount Panorama - Bathurst - R1.ld',
      )?.track,
    ).toBe('Mount Panorama - Bathurst');
  });

  it('should not understand a name that is not in the game’s pattern', () => {
    expect(parseSessionFileName('notes.ld')).toBeNull();
  });
});

describe('isSafeSessionId', () => {
  it('should accept a plain .ld file name', () => {
    expect(isSafeSessionId(NAME)).toBe(true);
  });

  it.each([
    '../secret.ld',
    '..\\secret.ld',
    'sub/file.ld',
    'C:\\x\\file.ld',
    'file.txt',
    '',
    '..',
    42,
    undefined,
  ])(
    'should refuse %p, which could leave the folder or is not a stint',
    (id) => {
      expect(isSafeSessionId(id)).toBe(false);
    },
  );
});

describe('listSessions', () => {
  it('should list stints newest first', async () => {
    writeFileSync(
      path.join(directory, '2026-11-01 - 10-00-00 - Monza - P1.ld'),
      bigFile(),
    );
    writeFileSync(path.join(directory, NAME), bigFile());

    const list = await listSessions(directory);

    expect(list.map((session) => session.track)).toEqual([
      'Circuit de Spa-Francorchamps',
      'Monza',
    ]);
  });

  it('should leave out a file too small to hold a lap', async () => {
    writeFileSync(path.join(directory, NAME), Buffer.alloc(2000));

    expect(await listSessions(directory)).toEqual([]);
  });

  it('should leave out files that are not stints', async () => {
    writeFileSync(path.join(directory, 'readme.txt'), bigFile());
    writeFileSync(path.join(directory, 'odd.ld'), bigFile());
    writeFileSync(path.join(directory, NAME.replace('.ld', '.ldx')), bigFile());

    expect(await listSessions(directory)).toEqual([]);
  });

  it('should report each file’s size', async () => {
    writeFileSync(path.join(directory, NAME), bigFile());

    expect((await listSessions(directory))[0].sizeBytes).toBeGreaterThan(60000);
  });
});

describe('readSessionDetail', () => {
  it('should list the laps with the best of them', async () => {
    writeFileSync(path.join(directory, NAME), bigFile());

    const detail = await readSessionDetail(directory, NAME);

    expect(detail?.laps.map((lap) => lap.lap)).toEqual([1, 2, 3]);
    expect(detail?.bestLap).toBe(19);
    expect(detail?.track).toBe('Circuit de Spa-Francorchamps');
  });

  it('should answer nothing for a file that is not telemetry', async () => {
    writeFileSync(path.join(directory, NAME), Buffer.alloc(70 * 1024));

    expect(await readSessionDetail(directory, NAME)).toBeNull();
  });

  it('should see laps added to a file the game is still writing', async () => {
    writeFileSync(path.join(directory, NAME), bigFile());
    await readSessionDetail(directory, NAME);

    // The same name, now longer: the cached read must not be reused.
    writeFileSync(
      path.join(directory, NAME),
      Buffer.concat([bigFile(), Buffer.alloc(10)]),
    );

    const again = await readSessionDetail(directory, NAME);

    expect(again?.laps).toHaveLength(3);
  });
});

describe('readLapData', () => {
  it('should give one lap on the distance grid', async () => {
    writeFileSync(path.join(directory, NAME), bigFile());

    const data = await readLapData(directory, NAME, 2);

    expect(data).toMatchObject({ id: NAME, lap: 2, lapTime: 19, step: 4 });
  });

  it('should answer nothing for a lap that is not there', async () => {
    writeFileSync(path.join(directory, NAME), bigFile());

    expect(await readLapData(directory, NAME, 40)).toBeNull();
  });
});
