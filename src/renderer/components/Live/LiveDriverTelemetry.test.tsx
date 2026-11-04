import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { LiveTelemetrySample } from '@types';
import { DriverTelemetry } from '../../hooks/useDriverTelemetry';
import { LiveDriverTelemetry } from './LiveDriverTelemetry';
import { LiveIncident, LiveStanding } from './liveFixtures';

const standing = {
  steamId: 'slot-5',
  slotId: 5,
  position: 3,
  displayName: 'Mike Conway',
  carNumber: '7',
  carClass: 'HY',
} as LiveStanding;

const sample = (overrides: Partial<LiveTelemetrySample> = {}) =>
  ({
    n: 1,
    slotId: 5,
    et: 100,
    lap: 4,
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
    soc: 0,
    virtualEnergy: 0,
    gLat: 1.4,
    gLong: -0.3,
    gapAhead: 1.2,
    gapBehind: 0,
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
  }) as LiveTelemetrySample;

const streaming = (
  overrides: Partial<LiveTelemetrySample> = {},
): DriverTelemetry => {
  const samples = [1, 2, 3].map((n) =>
    sample({ n, et: 100 + n, ...overrides }),
  );
  return { samples, latest: samples[2], status: 'streaming' };
};

const incident = (id: string, overrides: Partial<LiveIncident> = {}) =>
  ({
    id,
    timestampLabel: '12:04',
    lapLabel: 'L4',
    classification: 'contact',
    contactMagnitude: 1450,
    drivers: [
      { steamId: 'slot-5', displayName: 'Mike Conway', carNumber: '7' },
      { steamId: 'slot-9', displayName: 'Sam Okonkwo', carNumber: '34' },
    ],
    ...overrides,
  }) as LiveIncident;

const panel = (
  overrides: Partial<React.ComponentProps<typeof LiveDriverTelemetry>> = {},
) => {
  // Merged as an object, with the props then written out: an `undefined` in the
  // overrides has to win over the default, which is how a test says "absent".
  const props = {
    standing,
    telemetry: streaming(),
    incidents: [] as LiveIncident[],
    canWatch: true,
    onRewatchIncident: jest.fn(),
    onOpenIncident: jest.fn() as ((id: string) => void) | undefined,
    ...overrides,
  };

  return render(
    <LiveDriverTelemetry
      standing={props.standing}
      telemetry={props.telemetry}
      incidents={props.incidents}
      canWatch={props.canWatch}
      onRewatchIncident={props.onRewatchIncident}
      onOpenIncident={props.onOpenIncident}
    />,
  );
};

describe('live tab', () => {
  it('should name the car on show', () => {
    panel();

    const card = screen.getByLabelText('Driver telemetry');
    expect(card).toHaveTextContent('Mike Conway');
    expect(card).toHaveTextContent('#7');
  });

  it('should show the headline readings', () => {
    panel();

    const card = screen.getByLabelText('Driver telemetry');
    expect(card).toHaveTextContent('231 km/h');
    expect(card).toHaveTextContent('8123');
    expect(card).toHaveTextContent('-0.21');
  });

  it('should write the gear as a letter for reverse and neutral', () => {
    const { rerender } = panel({ telemetry: streaming({ gear: -1 }) });
    expect(screen.getByLabelText('Driver telemetry')).toHaveTextContent('R');

    rerender(
      <LiveDriverTelemetry
        standing={standing}
        telemetry={streaming({ gear: 0 })}
        incidents={[]}
        canWatch
        onRewatchIncident={jest.fn()}
      />,
    );
    expect(screen.getByLabelText('Driver telemetry')).toHaveTextContent('N');
  });

  it('should draw the speed, pedal and steering traces', () => {
    panel();

    expect(screen.getByLabelText(/Speed trace/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Throttle · Brake trace/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Steering trace/)).toBeInTheDocument();
  });

  it('should show all four tyres and brakes', () => {
    panel();

    const card = screen.getByLabelText('Driver telemetry');
    ['FL', 'FR', 'RL', 'RR'].forEach((wheel) =>
      expect(card).toHaveTextContent(wheel),
    );
    expect(card).toHaveTextContent('90°C');
    expect(card).toHaveTextContent('193 kPa');
    expect(card).toHaveTextContent('460°C');
  });

  it('should show wear as the game reports it, not as a percentage', () => {
    panel();

    const card = screen.getByLabelText('Driver telemetry');
    expect(card).toHaveTextContent('0.98');
    expect(card).not.toHaveTextContent('98%');
  });

  it('should show which assists are working', () => {
    panel();

    expect(screen.getByText('TC 3/8')).toBeInTheDocument();
    expect(screen.getByText('ABS 2/5')).toBeInTheDocument();
  });

  it('should flag a puncture and a detached wheel on the tyre it is on', () => {
    panel({
      telemetry: streaming({
        wheelFlat: [false, true, false, false],
        wheelDetached: [false, false, false, true],
      }),
    });

    expect(screen.getByText('FLAT')).toBeInTheDocument();
    expect(screen.getByText('OFF')).toBeInTheDocument();
  });

  it('should say there is no damage when there is none', () => {
    panel();

    expect(screen.getByText('None reported.')).toBeInTheDocument();
  });

  it('should list damage when there is some', () => {
    panel({
      telemetry: streaming({
        dents: [0, 2, 0, 0, 0, 0, 0, 0],
        detached: true,
        lastImpactMagnitude: 1450,
        lastImpactEt: 95,
      }),
    });

    expect(screen.getByText('Heavy body damage')).toBeInTheDocument();
    expect(screen.getByText('Part lost')).toBeInTheDocument();
    expect(screen.getByText(/Last impact 1450/)).toBeInTheDocument();
  });

  it('should show a time gap only when there is a car there', () => {
    panel();

    const card = screen.getByLabelText('Driver telemetry');
    expect(card).toHaveTextContent('1.2 s');
    // gapBehind is 0: nobody there, and a zero would claim a car is touching.
    expect(card).not.toHaveTextContent('0.0 s');
  });

  it('should not claim which way the steering went', () => {
    panel();

    expect(screen.getByLabelText('Driver telemetry')).not.toHaveTextContent(
      /\b(left|right)\b/i,
    );
  });

  it('should invite a click when no driver is chosen', () => {
    panel({
      standing: undefined,
      telemetry: { samples: [], status: 'idle' },
    });

    expect(
      screen.getByText('Click a driver to see their telemetry.'),
    ).toBeInTheDocument();
  });

  it('should say it is waiting when the game has sent nothing yet', () => {
    panel({ telemetry: { samples: [], status: 'waiting' } });

    expect(screen.getByText(/Waiting for the game/)).toBeInTheDocument();
  });

  it('should warn that the stream has stopped but keep the last readings', () => {
    panel({ telemetry: { ...streaming(), status: 'waiting' } });

    const card = screen.getByLabelText('Driver telemetry');
    expect(card).toHaveTextContent('The stream has stopped');
    expect(card).toHaveTextContent('231 km/h');
  });

  it('should mark itself live only while samples are arriving', () => {
    const { rerender } = panel();
    expect(screen.getByText('Live', { selector: 'span' })).toBeInTheDocument();

    rerender(
      <LiveDriverTelemetry
        standing={standing}
        telemetry={{ ...streaming(), status: 'waiting' }}
        incidents={[]}
        canWatch
        onRewatchIncident={jest.fn()}
      />,
    );
    expect(
      screen.queryByText('Live', { selector: 'span.MuiChip-label' }),
    ).not.toBeInTheDocument();
  });
});

describe('incidents tab', () => {
  const open = () =>
    fireEvent.click(screen.getByRole('tab', { name: /Incidents/ }));

  it('should count the driver’s incidents in the tab', () => {
    panel({ incidents: [incident('a'), incident('b')] });

    expect(
      screen.getByRole('tab', { name: 'Incidents (2)' }),
    ).toBeInTheDocument();
  });

  it('should list each incident with who was in it', () => {
    panel({ incidents: [incident('a')] });
    open();

    const row = screen.getByTestId('telemetry-incident-a');
    expect(row).toHaveTextContent('Contact');
    expect(row).toHaveTextContent('1450 magnitude');
    expect(row).toHaveTextContent('#7 Mike Conway');
    expect(row).toHaveTextContent('#34 Sam Okonkwo');
  });

  it('should say so when the driver has not been in one', () => {
    panel({ incidents: [] });
    open();

    expect(
      screen.getByText('Mike Conway has not been in an incident.'),
    ).toBeInTheDocument();
  });

  it('should open the dossier, where the trace is, from View trace', () => {
    const onOpenIncident = jest.fn();
    panel({ incidents: [incident('a')], onOpenIncident });
    open();

    fireEvent.click(screen.getByText('View trace'));

    expect(onOpenIncident).toHaveBeenCalledWith('a');
  });

  it('should rewind the game to the incident from Rewatch', () => {
    const onRewatchIncident = jest.fn();
    panel({ incidents: [incident('a')], onRewatchIncident });
    open();

    fireEvent.click(screen.getByText('Rewatch'));

    expect(onRewatchIncident).toHaveBeenCalledWith('a');
  });

  it('should offer no dossier link in a pop-out, which has no dossier', () => {
    panel({ incidents: [incident('a')], onOpenIncident: undefined });
    open();

    expect(screen.queryByText('View trace')).not.toBeInTheDocument();
    expect(screen.getByText('Rewatch')).toBeInTheDocument();
  });

  it('should offer no rewatch when the game cannot be driven', () => {
    panel({ incidents: [incident('a')], canWatch: false });
    open();

    expect(screen.queryByText('Rewatch')).not.toBeInTheDocument();
  });

  it('should keep the live readings off this tab', () => {
    panel({ incidents: [incident('a')] });
    open();

    const card = screen.getByLabelText('Driver telemetry');
    expect(within(card).queryByText('231 km/h')).not.toBeInTheDocument();
  });
});
