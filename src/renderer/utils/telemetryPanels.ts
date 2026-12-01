import { TelemetryChannelKey } from '@/shared/telemetryLab';

/** One chart on the analysis screen, and the channels drawn in it. */
export interface TelemetryPanel {
  id: string;
  label: string;
  unit: string;
  series: ReadonlyArray<{
    key: TelemetryChannelKey;
    label: string;
    /** Only set where several lines share a chart and must be told apart. */
    colour?: string;
  }>;
  /** Decimal places for the readout. */
  places: number;
  /** Shown when the screen first opens. */
  defaultOn: boolean;
  /** Fixed vertical range, where the quantity has one. */
  range?: { min: number; max: number };
}

const CORNER_COLOURS = {
  FL: '#4FC3F7',
  FR: '#81C784',
  RL: '#FFB74D',
  RR: '#E57373',
} as const;

const corners = (
  prefix: 'tyreTemp' | 'tyrePress' | 'brakeTemp' | 'susp',
): TelemetryPanel['series'] =>
  (['FL', 'FR', 'RL', 'RR'] as const).map((corner) => ({
    key: `${prefix}${corner}` as TelemetryChannelKey,
    label: corner,
    colour: CORNER_COLOURS[corner],
  }));

export const TELEMETRY_PANELS: readonly TelemetryPanel[] = [
  {
    id: 'speed',
    label: 'Speed',
    unit: 'km/h',
    series: [{ key: 'speed', label: 'Speed' }],
    places: 1,
    defaultOn: true,
  },
  {
    id: 'throttle',
    label: 'Throttle',
    unit: '%',
    series: [{ key: 'throttle', label: 'Throttle' }],
    places: 0,
    defaultOn: true,
    range: { min: -3, max: 103 },
  },
  {
    id: 'brake',
    label: 'Brake',
    unit: '%',
    series: [{ key: 'brake', label: 'Brake' }],
    places: 0,
    defaultOn: true,
    range: { min: -3, max: 103 },
  },
  {
    id: 'steering',
    label: 'Steering',
    unit: '%',
    series: [{ key: 'steering', label: 'Steering' }],
    places: 0,
    defaultOn: true,
    range: { min: -103, max: 103 },
  },
  {
    id: 'gear',
    label: 'Gear',
    unit: '',
    series: [{ key: 'gear', label: 'Gear' }],
    places: 0,
    defaultOn: true,
  },
  {
    id: 'rpm',
    label: 'Engine RPM',
    unit: 'rpm',
    series: [{ key: 'rpm', label: 'RPM' }],
    places: 0,
    defaultOn: false,
  },
  {
    id: 'gLat',
    label: 'Lateral G',
    unit: 'G',
    series: [{ key: 'gLat', label: 'Lat G' }],
    places: 2,
    defaultOn: false,
  },
  {
    id: 'gLong',
    label: 'Longitudinal G',
    unit: 'G',
    series: [{ key: 'gLong', label: 'Long G' }],
    places: 2,
    defaultOn: false,
  },
  {
    id: 'tyreTemp',
    label: 'Tyre temperature',
    unit: '°C',
    series: corners('tyreTemp'),
    places: 1,
    defaultOn: false,
  },
  {
    id: 'tyrePress',
    label: 'Tyre pressure',
    unit: 'kPa',
    series: corners('tyrePress'),
    places: 1,
    defaultOn: false,
  },
  {
    id: 'brakeTemp',
    label: 'Brake temperature',
    unit: '°C',
    series: corners('brakeTemp'),
    places: 0,
    defaultOn: false,
  },
  {
    id: 'susp',
    label: 'Suspension travel',
    unit: 'mm',
    series: corners('susp'),
    places: 1,
    defaultOn: false,
  },
  {
    id: 'fuel',
    label: 'Fuel',
    unit: 'l',
    series: [{ key: 'fuel', label: 'Fuel' }],
    places: 1,
    defaultOn: false,
  },
];
