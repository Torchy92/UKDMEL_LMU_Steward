import { LiveHazard } from '@types';
import {
  anySectorYellow,
  deriveSectorYellows,
  NO_SECTOR_YELLOWS,
} from './liveSectorState';

const hazard = (sector: 1 | 2 | 3 | undefined): LiveHazard => ({
  id: `h-${sector}`,
  slotId: 4,
  driverName: 'Driver Four',
  carNumber: '4',
  kind: 'off-track',
  lapDist: 1000,
  sector,
  etStart: 100,
  active: true,
});

describe('deriveSectorYellows', () => {
  it('should report every sector clear when the game is at rest and nobody is in trouble', () => {
    const yellows = deriveSectorYellows(['UNKNOWN', 'UNKNOWN', 'UNKNOWN'], []);

    expect(yellows).toEqual(NO_SECTOR_YELLOWS);
    expect(anySectorYellow(yellows)).toBe(false);
  });

  it('should treat the game resting values as clear whatever their case', () => {
    expect(
      deriveSectorYellows(['none', 'Green', 'clear'], []).every(
        (entry) => entry === undefined,
      ),
    ).toBe(true);
  });

  it('should call a sector yellow on the game’s word when its flag is not at rest', () => {
    const [one, two, three] = deriveSectorYellows(
      ['UNKNOWN', 'YELLOW', 'UNKNOWN'],
      [],
    );

    expect(one).toBeUndefined();
    expect(two).toMatchObject({ sector: 2, source: 'game' });
    expect(three).toBeUndefined();
  });

  it('should call a sector yellow on detected hazards when the game says nothing', () => {
    const [, , three] = deriveSectorYellows(
      ['UNKNOWN', 'UNKNOWN', 'UNKNOWN'],
      [hazard(3)],
    );

    expect(three).toMatchObject({ sector: 3, source: 'detected' });
    expect(three?.hazards).toHaveLength(1);
  });

  it('should prefer the game’s flag over detection, and keep the hazards that explain it', () => {
    const [, two] = deriveSectorYellows(
      ['UNKNOWN', 'YELLOW', 'UNKNOWN'],
      [hazard(2)],
    );

    expect(two?.source).toBe('game');
    expect(two?.hazards).toHaveLength(1);
  });

  it('should work from hazards alone when the game gave no flag state at all', () => {
    const [one] = deriveSectorYellows(undefined, [hazard(1)]);

    expect(one).toMatchObject({ sector: 1, source: 'detected' });
  });

  it('should leave a hazard with no known sector out of the sectors', () => {
    expect(deriveSectorYellows(undefined, [hazard(undefined)])).toEqual(
      NO_SECTOR_YELLOWS,
    );
  });
});
