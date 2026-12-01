import React from 'react';
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { LiveTelemetrySample } from '@types';
import {
  G_CIRCLE_RADIUS_G,
  LiveHud,
  WHEEL_FULL_LOCK_DEGREES,
  gearLabel,
} from './LiveHud';

const sample = (overrides: Partial<LiveTelemetrySample> = {}) =>
  ({
    speedKph: 231.4,
    gear: 5,
    rpm: 6000,
    maxRpm: 9000,
    throttle: 0.8,
    brake: 0,
    steering: 0,
    gLat: 0,
    gLong: 0,
    ...overrides,
  }) as LiveTelemetrySample;

const draw = (overrides: Partial<LiveTelemetrySample> = {}) =>
  render(<LiveHud sample={sample(overrides)} />);

describe('LiveHud', () => {
  it('should show the gear and the speed large', () => {
    draw();

    expect(screen.getByTestId('hud-gear')).toHaveTextContent('5');
    expect(screen.getByTestId('hud-speed')).toHaveTextContent('231');
  });

  it.each([
    [-1, 'R'],
    [0, 'N'],
    [3, '3'],
  ])('should write gear %p as %p', (gear, label) => {
    expect(gearLabel(gear)).toBe(label);
  });

  it('should fill the pedal bars by how far they are pressed', () => {
    draw({ throttle: 0.8, brake: 0.25 });

    expect(screen.getByLabelText('Throttle')).toHaveAttribute(
      'aria-valuenow',
      '80',
    );
    expect(screen.getByLabelText('Brake')).toHaveAttribute(
      'aria-valuenow',
      '25',
    );
    expect(screen.getByTestId('hud-throttle-fill')).toHaveStyle({
      height: '80%',
    });
  });

  it('should never draw a pedal past its ends', () => {
    draw({ throttle: 1.7, brake: -0.4 });

    expect(screen.getByLabelText('Throttle')).toHaveAttribute(
      'aria-valuenow',
      '100',
    );
    expect(screen.getByLabelText('Brake')).toHaveAttribute(
      'aria-valuenow',
      '0',
    );
  });

  it('should show the revs against the limit', () => {
    draw({ rpm: 4500, maxRpm: 9000 });

    expect(screen.getByLabelText('Engine revs')).toHaveAttribute(
      'aria-valuenow',
      '4500',
    );
    expect(screen.getByTestId('hud-rev-fill')).toHaveStyle({ width: '50%' });
    expect(screen.getByTestId('hud-rev-fill')).toHaveAttribute(
      'data-redline',
      'false',
    );
  });

  it('should flag the rev bar when the engine is at its limit', () => {
    draw({ rpm: 8800, maxRpm: 9000 });

    expect(screen.getByTestId('hud-rev-fill')).toHaveAttribute(
      'data-redline',
      'true',
    );
  });

  it('should cope with a car that reports no rev limit', () => {
    draw({ rpm: 5000, maxRpm: 0 });

    expect(screen.getByTestId('hud-rev-fill')).toHaveStyle({ width: '0%' });
  });

  it('should turn the wheel the way the driver steers', () => {
    draw({ steering: 0.5 });

    expect(screen.getByTestId('hud-wheel').getAttribute('transform')).toBe(
      `rotate(${0.5 * WHEEL_FULL_LOCK_DEGREES})`,
    );
  });

  it('should turn the wheel the other way for left lock', () => {
    draw({ steering: -1 });

    expect(screen.getByTestId('hud-wheel').getAttribute('transform')).toBe(
      `rotate(-${WHEEL_FULL_LOCK_DEGREES})`,
    );
  });

  it('should put the G dot to the side the car is being pushed', () => {
    draw({ gLat: 1.5, gLong: 0 });

    const dot = screen.getByTestId('hud-g-dot');
    expect(Number(dot.getAttribute('cx'))).toBeCloseTo(
      (1.5 / G_CIRCLE_RADIUS_G) * 44,
      5,
    );
    expect(Number(dot.getAttribute('cy'))).toBeCloseTo(0, 5);
  });

  it('should pull the G dot up under braking', () => {
    // The game reports braking as positive longitudinal G: measured against a
    // real log, a car slowing hard reads about +1 G and one accelerating -0.7.
    draw({ gLat: 0, gLong: 3 });

    expect(
      Number(screen.getByTestId('hud-g-dot').getAttribute('cy')),
    ).toBeLessThan(0);
  });

  it('should keep the G dot inside its circle', () => {
    draw({ gLat: 40, gLong: -40 });

    const dot = screen.getByTestId('hud-g-dot');
    expect(Math.abs(Number(dot.getAttribute('cx')))).toBeLessThanOrEqual(44);
    expect(Math.abs(Number(dot.getAttribute('cy')))).toBeLessThanOrEqual(44);
  });
});
