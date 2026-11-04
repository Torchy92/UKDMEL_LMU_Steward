import { LiveHazard } from '@types';
import { deriveActiveFlag } from './liveFlagState';
import { NO_SECTOR_YELLOWS, deriveSectorYellows } from './liveSectorState';

const hazard: LiveHazard = {
  id: 'h',
  slotId: 4,
  driverName: 'Driver Four',
  carNumber: '4',
  kind: 'off-track',
  lapDist: 900,
  sector: 2,
  etStart: 100,
  active: true,
};

const quiet = {
  phase: 'green' as const,
  yellowFlagName: 'NONE',
  sectorYellows: NO_SECTOR_YELLOWS,
  hazardCount: 0,
};

describe('deriveActiveFlag', () => {
  it('should show nothing when the track is clear', () => {
    expect(deriveActiveFlag(quiet)).toBe('none');
  });

  it('should show nothing when the game has reported nothing yet', () => {
    expect(deriveActiveFlag({ ...quiet, yellowFlagName: undefined })).toBe(
      'none',
    );
  });

  it('should show red when the session is stopped', () => {
    expect(deriveActiveFlag({ ...quiet, phase: 'red' })).toBe('red');
  });

  it('should show nothing when the session is over', () => {
    expect(deriveActiveFlag({ ...quiet, phase: 'finished' })).toBe('none');
  });

  it('should show yellow for a full-course state other than none, whatever it is called', () => {
    expect(deriveActiveFlag({ ...quiet, yellowFlagName: 'PITS_CLOSED' })).toBe(
      'yellow',
    );
  });

  it('should treat the game’s resting names as nothing, in any case', () => {
    ['none', ' NONE ', 'UNKNOWN', ''].forEach((name) =>
      expect(deriveActiveFlag({ ...quiet, yellowFlagName: name })).toBe('none'),
    );
  });

  it('should show yellow when the game flags a sector', () => {
    expect(
      deriveActiveFlag({
        ...quiet,
        sectorYellows: deriveSectorYellows(
          ['UNKNOWN', 'YELLOW', 'UNKNOWN'],
          [],
        ),
      }),
    ).toBe('yellow');
  });

  it('should show yellow when the app has found a car stranded in a sector', () => {
    expect(
      deriveActiveFlag({
        ...quiet,
        sectorYellows: deriveSectorYellows(undefined, [hazard]),
      }),
    ).toBe('yellow');
  });

  it('should show yellow for a car in trouble even when its sector is not known', () => {
    expect(deriveActiveFlag({ ...quiet, hazardCount: 1 })).toBe('yellow');
  });

  it('should show red over yellow when both apply', () => {
    expect(deriveActiveFlag({ ...quiet, phase: 'red', hazardCount: 3 })).toBe(
      'red',
    );
  });
});
