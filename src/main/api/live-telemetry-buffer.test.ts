import {
  createTelemetryBuffer,
  parseTelemetrySample,
} from './live-telemetry-buffer';

/** A line as the sidecar writes it, for slot 5. */
const line = (overrides: Record<string, unknown> = {}) => ({
  type: 'telemetry',
  slotId: 5,
  et: 100,
  lap: 3,
  speedKph: 231.4,
  gear: 5,
  rpm: 8123,
  maxRpm: 9000,
  throttle: 1,
  brake: 0,
  steering: -0.12,
  clutch: 0,
  filteredThrottle: 1,
  filteredBrake: 0,
  waterTemp: 88,
  oilTemp: 101,
  fuel: 42.5,
  fuelCapacity: 90,
  absActive: false,
  tcActive: true,
  speedLimiter: false,
  abs: 2,
  absMax: 5,
  tc: 3,
  tcMax: 8,
  tcSlip: 1,
  tcCut: 1,
  brakeBias: 0.56,
  lapInvalidated: false,
  deltaBest: -0.21,
  soc: 0.7,
  virtualEnergy: 0.5,
  gLat: 1.4,
  gLong: -0.3,
  gapAhead: 1.2,
  gapBehind: 0.8,
  compoundFront: 'Medium',
  compoundRear: 'Medium',
  tyreTempsC: [
    [80, 90, 85],
    [81, 91, 86],
    [82, 92, 87],
    [83, 93, 88],
  ],
  tyrePressureKpa: [190, 191, 192, 193],
  tyreWear: [0.98, 0.98, 0.97, 0.97],
  brakeTempC: [450, 460, 380, 390],
  wheelDetached: [false, false, false, false],
  wheelFlat: [false, false, false, false],
  dents: [0, 0, 0, 0, 0, 0, 0, 0],
  lastImpactEt: 0,
  lastImpactMagnitude: 0,
  detached: false,
  overheating: false,
  ...overrides,
});

describe('parseTelemetrySample', () => {
  it('should read a complete line into a sample carrying the sequence number', () => {
    expect(parseTelemetrySample(line(), 7)).toMatchObject({
      n: 7,
      slotId: 5,
      et: 100,
      speedKph: 231.4,
      gear: 5,
      throttle: 1,
      tyreTempsC: [
        [80, 90, 85],
        [81, 91, 86],
        [82, 92, 87],
        [83, 93, 88],
      ],
    });
  });

  it('should refuse a line with no slot or no clock', () => {
    expect(
      parseTelemetrySample(line({ slotId: undefined }), 1),
    ).toBeUndefined();
    expect(parseTelemetrySample(line({ et: 'soon' }), 1)).toBeUndefined();
    expect(parseTelemetrySample(line({ et: Infinity }), 1)).toBeUndefined();
  });

  it.each([
    ['three wheels of tyre temperatures', { tyreTempsC: [[1, 2, 3]] }],
    [
      'a wheel with two tyre temperatures',
      {
        tyreTempsC: [
          [1, 2],
          [1, 2, 3],
          [1, 2, 3],
          [1, 2, 3],
        ],
      },
    ],
    ['three tyre pressures', { tyrePressureKpa: [1, 2, 3] }],
    ['no wear', { tyreWear: undefined }],
    ['seven dent zones', { dents: [0, 0, 0, 0, 0, 0, 0] }],
    ['no brake temperatures', { brakeTempC: undefined }],
  ])('should drop the whole sample rather than draw %s', (_name, overrides) => {
    expect(parseTelemetrySample(line(overrides), 1)).toBeUndefined();
  });

  it('should turn a non-number reading into zero rather than NaN', () => {
    const sample = parseTelemetrySample(
      line({ speedKph: 'fast', rpm: null }),
      1,
    );

    expect(sample?.speedKph).toBe(0);
    expect(sample?.rpm).toBe(0);
  });
});

describe('telemetry buffer', () => {
  it('should hold nothing until a car is watched', () => {
    const buffer = createTelemetryBuffer();

    buffer.push(line());

    expect(buffer.since(0)).toEqual([]);
  });

  it('should keep only the watched car', () => {
    const buffer = createTelemetryBuffer();
    buffer.watch(5);

    buffer.push(line({ slotId: 5, et: 1 }));
    buffer.push(line({ slotId: 6, et: 2 }));

    expect(buffer.since(0).map((sample) => sample.slotId)).toEqual([5]);
  });

  it('should hand back only what is newer than the last sample asked about', () => {
    const buffer = createTelemetryBuffer();
    buffer.watch(5);
    [1, 2, 3, 4].forEach((et) => buffer.push(line({ et })));

    const first = buffer.since(0);
    const rest = buffer.since(first[1].n);

    expect(first).toHaveLength(4);
    expect(rest.map((sample) => sample.et)).toEqual([3, 4]);
    expect(buffer.since(first[3].n)).toEqual([]);
  });

  it('should drop the old car’s trace when another is watched', () => {
    const buffer = createTelemetryBuffer();
    buffer.watch(5);
    buffer.push(line({ et: 1 }));

    buffer.watch(9);

    expect(buffer.since(0)).toEqual([]);
    expect(buffer.watched()).toBe(9);
  });

  it('should keep the trace when the same car is asked for again', () => {
    const buffer = createTelemetryBuffer();
    buffer.watch(5);
    buffer.push(line({ et: 1 }));

    buffer.watch(5);

    expect(buffer.since(0)).toHaveLength(1);
  });

  it('should keep numbering upward across a change of car, so a stale cursor cannot hide new samples', () => {
    const buffer = createTelemetryBuffer();
    buffer.watch(5);
    buffer.push(line({ et: 1 }));
    buffer.push(line({ et: 2 }));
    const staleCursor = buffer.since(0)[1].n;

    buffer.watch(9);
    buffer.push(line({ slotId: 9, et: 3 }));

    expect(buffer.since(staleCursor).map((sample) => sample.slotId)).toEqual([
      9,
    ]);
  });

  it('should hold only the most recent samples', () => {
    const buffer = createTelemetryBuffer(3);
    buffer.watch(5);
    [1, 2, 3, 4, 5].forEach((et) => buffer.push(line({ et })));

    expect(buffer.since(0).map((sample) => sample.et)).toEqual([3, 4, 5]);
  });

  it('should skip a malformed line without spending a sequence number', () => {
    const buffer = createTelemetryBuffer();
    buffer.watch(5);
    buffer.push(line({ et: 1 }));
    buffer.push(line({ dents: [] }));
    buffer.push(line({ et: 2 }));

    expect(buffer.since(0).map((sample) => sample.n)).toEqual([1, 2]);
  });

  it('should stop collecting when watching stops', () => {
    const buffer = createTelemetryBuffer();
    buffer.watch(5);
    buffer.watch(undefined);

    buffer.push(line());

    expect(buffer.since(0)).toEqual([]);
  });
});
