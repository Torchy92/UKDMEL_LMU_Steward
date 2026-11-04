import {
  extractVehicleManufacturers,
  getVehicleManufacturers,
  refreshVehicleCatalogueIfNeeded,
  resetVehicleCatalogue,
} from './vehicle-catalogue';

/** Entries shaped like the game's vehicle list, trimmed. */
const LIST = [
  { id: '13_26_13AU64749108', manufacturer: 'Corvette', team: '13 Autosport' },
  { id: '59_25_RSL_DF69FBFB', manufacturer: 'Aston Martin' },
  { id: 'no_make', manufacturer: '' },
  { id: 'padded', manufacturer: '  BMW ' },
  { manufacturer: 'Ferrari' },
  { id: 42, manufacturer: 'Porsche' },
  null,
];

/** Lets the promise chain the refresh started run to the end. */
const settle = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

beforeEach(() => {
  resetVehicleCatalogue();
});

describe('extractVehicleManufacturers', () => {
  it('should map each vehicle id to its make', () => {
    const found = extractVehicleManufacturers(LIST);

    expect(found.get('13_26_13AU64749108')).toBe('Corvette');
    expect(found.get('59_25_RSL_DF69FBFB')).toBe('Aston Martin');
  });

  it('should trim the make and skip entries missing either half', () => {
    const found = extractVehicleManufacturers(LIST);

    expect(found.get('padded')).toBe('BMW');
    expect(found.has('no_make')).toBe(false);
    expect([...found.keys()].sort()).toEqual([
      '13_26_13AU64749108',
      '59_25_RSL_DF69FBFB',
      'padded',
    ]);
  });

  it('should return nothing for an answer that is not a list', () => {
    expect(extractVehicleManufacturers({ error: 'nope' }).size).toBe(0);
    expect(extractVehicleManufacturers(undefined).size).toBe(0);
  });
});

describe('refreshVehicleCatalogueIfNeeded', () => {
  it('should fetch the list when a car on the grid is not in it', async () => {
    const fetcher = jest.fn().mockResolvedValue(LIST);

    refreshVehicleCatalogueIfNeeded(['13_26_13AU64749108'], 1000, fetcher);
    await settle();

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(getVehicleManufacturers().get('13_26_13AU64749108')).toBe(
      'Corvette',
    );
  });

  it('should not fetch when every car is already known', async () => {
    refreshVehicleCatalogueIfNeeded(
      ['13_26_13AU64749108'],
      1000,
      jest.fn().mockResolvedValue(LIST),
    );
    await settle();
    const fetcher = jest.fn().mockResolvedValue(LIST);

    refreshVehicleCatalogueIfNeeded(
      ['13_26_13AU64749108'],
      10_000_000,
      fetcher,
    );

    expect(fetcher).not.toHaveBeenCalled();
  });

  it('should not fetch for a car with no vehicle file', () => {
    const fetcher = jest.fn().mockResolvedValue(LIST);

    refreshVehicleCatalogueIfNeeded([undefined, ''], 1000, fetcher);

    expect(fetcher).not.toHaveBeenCalled();
  });

  it('should not start a second fetch while one is running', async () => {
    let finish: (value: unknown) => void = () => undefined;
    const fetcher = jest.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );

    refreshVehicleCatalogueIfNeeded(['x'], 1000, fetcher);
    refreshVehicleCatalogueIfNeeded(['x'], 999_999_999, fetcher);
    finish(LIST);
    await settle();

    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('should retry soon after a failure', async () => {
    const failing = jest.fn().mockRejectedValue(new Error('game not ready'));
    refreshVehicleCatalogueIfNeeded(['x'], 1000, failing);
    await settle();

    const retry = jest.fn().mockResolvedValue(LIST);
    refreshVehicleCatalogueIfNeeded(['x'], 1000 + 31_000, retry);

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('should not retry straight after a failure', async () => {
    refreshVehicleCatalogueIfNeeded(
      ['x'],
      1000,
      jest.fn().mockRejectedValue(new Error('down')),
    );
    await settle();
    const retry = jest.fn().mockResolvedValue(LIST);

    refreshVehicleCatalogueIfNeeded(['x'], 1000 + 5000, retry);

    expect(retry).not.toHaveBeenCalled();
  });

  it('should not re-fetch the whole list every few seconds for a car it does not know', async () => {
    refreshVehicleCatalogueIfNeeded(
      ['custom_livery'],
      1000,
      jest.fn().mockResolvedValue(LIST),
    );
    await settle();
    const again = jest.fn().mockResolvedValue(LIST);

    refreshVehicleCatalogueIfNeeded(['custom_livery'], 1000 + 60_000, again);
    expect(again).not.toHaveBeenCalled();

    refreshVehicleCatalogueIfNeeded(
      ['custom_livery'],
      1000 + 5 * 60_000 + 1,
      again,
    );
    expect(again).toHaveBeenCalledTimes(1);
  });

  it('should keep what it already knew when a later fetch fails', async () => {
    refreshVehicleCatalogueIfNeeded(
      ['13_26_13AU64749108'],
      1000,
      jest.fn().mockResolvedValue(LIST),
    );
    await settle();

    refreshVehicleCatalogueIfNeeded(
      ['new_car'],
      1000 + 6 * 60_000,
      jest.fn().mockRejectedValue(new Error('down')),
    );
    await settle();

    expect(getVehicleManufacturers().get('13_26_13AU64749108')).toBe(
      'Corvette',
    );
  });
});
