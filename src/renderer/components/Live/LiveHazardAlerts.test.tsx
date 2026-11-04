import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { LiveHazard } from '../../../../types';
import {
  LiveHazardLog,
  LiveHazardStrip,
  hazardWhere,
} from './LiveHazardAlerts';

const hazard = (overrides: Partial<LiveHazard> = {}): LiveHazard => ({
  id: 'h1',
  slotId: 16,
  driverName: 'Test Driver',
  carNumber: '016',
  kind: 'off-track',
  lapDist: 3210,
  sector: 2,
  etStart: 754.2,
  active: true,
  ...overrides,
});

const noop = () => undefined;

describe('hazardWhere', () => {
  it('should say the turn when the track has been worked out', () => {
    expect(hazardWhere(hazard(), () => 'Turn 5')).toBe('Turn 5');
  });

  it('should fall back to the distance, not to a sector', () => {
    expect(hazardWhere(hazard(), () => undefined)).toBe('3,210 m');
  });
});

describe('LiveHazardStrip', () => {
  const strip = (hazards: LiveHazard[], turnFor = () => 'Turn 5' as string) =>
    render(
      <LiveHazardStrip
        hazards={hazards}
        turnFor={turnFor}
        canWatch
        onFocusCar={noop}
        onRewatch={noop}
      />,
    );

  it('should name the car, what happened and the turn', () => {
    strip([hazard()]);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('#016');
    expect(alert).toHaveTextContent('Test Driver');
    expect(alert).toHaveTextContent('Off track');
    expect(alert).toHaveTextContent('Turn 5');
  });

  it('should not name the sector', () => {
    strip([hazard({ sector: 2 })]);

    expect(screen.getByRole('alert')).not.toHaveTextContent(/sector/i);
  });

  it('should distinguish a stopped car from one that went off', () => {
    strip([hazard({ kind: 'stopped' })]);

    expect(screen.getByRole('alert')).toHaveTextContent('Stopped on track');
  });

  it('should show the first three and count the rest', () => {
    strip(
      [1, 2, 3, 4, 5].map((n) =>
        hazard({ id: `h${n}`, slotId: n, driverName: `Driver ${n}` }),
      ),
    );

    expect(screen.getByRole('alert')).toHaveTextContent('5 cars in trouble');
    expect(screen.getByText('Driver 3')).toBeInTheDocument();
    expect(screen.queryByText('Driver 4')).not.toBeInTheDocument();
    expect(screen.getByText(/2 more/)).toBeInTheDocument();
  });

  it('should draw nothing at all when nobody is in trouble', () => {
    const { container } = strip([]);

    expect(container).toBeEmptyDOMElement();
  });

  it('should offer no buttons when the game cannot be driven', () => {
    render(
      <LiveHazardStrip
        hazards={[hazard()]}
        turnFor={() => 'Turn 5'}
        canWatch={false}
        onFocusCar={noop}
        onRewatch={noop}
      />,
    );

    expect(screen.queryByText('Watch')).not.toBeInTheDocument();
    expect(screen.queryByText('Rewatch')).not.toBeInTheDocument();
  });

  it('should hand the slot and the moment it began to the buttons', () => {
    const onFocusCar = jest.fn();
    const onRewatch = jest.fn();
    render(
      <LiveHazardStrip
        hazards={[hazard()]}
        turnFor={() => 'Turn 5'}
        canWatch
        onFocusCar={onFocusCar}
        onRewatch={onRewatch}
      />,
    );

    fireEvent.click(screen.getByText('Watch'));
    fireEvent.click(screen.getByText('Rewatch'));

    expect(onFocusCar).toHaveBeenCalledWith(16);
    expect(onRewatch).toHaveBeenCalledWith(754.2, 16);
  });
});

describe('LiveHazardLog', () => {
  it('should show cleared entries as cleared, not as happening now', () => {
    render(
      <LiveHazardLog
        hazards={[hazard({ active: false, etEnd: 790 })]}
        turnFor={() => 'Turn 5'}
        canWatch
        onFocusCar={noop}
        onRewatch={noop}
      />,
    );

    expect(screen.getByText(/cleared 13:10/)).toBeInTheDocument();
    expect(screen.queryByText('Now')).not.toBeInTheDocument();
  });
});
