import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { TelemetryLapData } from '@/shared/telemetryLab';
import { TelemetryTrackMap } from './TelemetryTrackMap';

const lap = (overrides: Partial<TelemetryLapData> = {}): TelemetryLapData => ({
  id: 'a.ld',
  lap: 1,
  lapTime: 10,
  step: 4,
  time: [0, 1, 2, 3, 4],
  channels: {
    speed: [100, 200, 300, 200, 100],
    throttle: [100, 100, 0, 0, 100],
    brake: [0, 0, 0, 90, 0],
  },
  path: { x: [0, 1, 2, 2, 1], y: [0, 0, 1, 2, 2] },
  ...overrides,
});

const render4 = (
  data: TelemetryLapData,
  colouring: 'inputs' | 'speed' = 'inputs',
  cursor: number | null = null,
  onCursor = jest.fn(),
) =>
  render(
    <TelemetryTrackMap
      lap={data}
      colouring={colouring}
      cursorIndex={cursor}
      onCursorIndex={onCursor}
    />,
  );

describe('TelemetryTrackMap', () => {
  it('should draw one segment between each pair of points', () => {
    render4(lap());

    expect(screen.getAllByTestId('track-segment')).toHaveLength(4);
  });

  it('should colour braking, throttle and coasting differently', () => {
    render4(lap());

    const colours = screen
      .getAllByTestId('track-segment')
      .map((segment) => segment.getAttribute('stroke'));

    // throttle, throttle, coast, brake
    expect(colours[0]).toBe(colours[1]);
    expect(new Set(colours).size).toBe(3);
  });

  it('should colour by speed when asked', () => {
    render4(lap(), 'speed');

    const colours = screen
      .getAllByTestId('track-segment')
      .map((segment) => segment.getAttribute('stroke'));

    expect(colours[0]).toMatch(/^hsl/);
    expect(colours[0]).not.toBe(colours[2]);
  });

  it('should mark the cursor on the line', () => {
    render4(lap(), 'inputs', 2);

    expect(screen.getByTestId('track-cursor')).toBeInTheDocument();
  });

  it('should show no marker without a cursor', () => {
    render4(lap());

    expect(screen.queryByTestId('track-cursor')).toBeNull();
  });

  it('should move the cursor to the part of the line pointed at', () => {
    const onCursor = jest.fn();
    render4(lap(), 'inputs', null, onCursor);

    fireEvent.pointerEnter(screen.getAllByTestId('track-segment')[3]);

    expect(onCursor).toHaveBeenCalledWith(3);
  });

  it('should draw the ghost of a reference lap where it has got to', () => {
    render(
      <TelemetryTrackMap
        lap={lap()}
        colouring="inputs"
        cursorIndex={1}
        onCursorIndex={jest.fn()}
        reference={lap({ path: { x: [0, 1, 2, 2, 1], y: [0, 0, 1, 2, 2] } })}
        ghostIndex={3}
      />,
    );

    expect(screen.getByTestId('track-ghost')).toBeInTheDocument();
  });

  it('should draw no ghost without a reference', () => {
    render4(lap(), 'inputs', 1);

    expect(screen.queryByTestId('track-ghost')).toBeNull();
  });

  it('should draw no ghost when its index is past the reference lap', () => {
    render(
      <TelemetryTrackMap
        lap={lap()}
        colouring="inputs"
        cursorIndex={1}
        onCursorIndex={jest.fn()}
        reference={lap()}
        ghostIndex={99}
      />,
    );

    expect(screen.queryByTestId('track-ghost')).toBeNull();
  });

  it('should say so when there is no position to draw', () => {
    render4(lap({ path: { x: [], y: [] } }));

    expect(screen.getByText(/no position data/)).toBeInTheDocument();
  });

  it('should keep north up', () => {
    render4(lap());

    const [first, , third] = screen.getAllByTestId('track-segment');
    // y rises from 0 to 1 between points 1 and 2; on screen that is upwards.
    expect(Number(third.getAttribute('y2'))).toBeLessThan(
      Number(first.getAttribute('y1')),
    );
  });
});
