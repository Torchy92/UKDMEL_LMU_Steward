import React from 'react';
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { FlagFrame, flagPaint } from './FlagFrame';

const framed = (state: React.ComponentProps<typeof FlagFrame>['state']) => (
  <FlagFrame state={state}>
    <button type="button">Inside</button>
  </FlagFrame>
);

describe('FlagFrame', () => {
  it('should always show its content', () => {
    render(framed('none'));

    expect(screen.getByText('Inside')).toBeInTheDocument();
  });

  it.each(['none', 'yellow', 'red', 'green'] as const)(
    'should report the %s flag it is showing',
    (state) => {
      render(framed(state));

      expect(screen.getByTestId('flag-frame')).toHaveAttribute(
        'data-flag',
        state,
      );
    },
  );

  it('should be invisible with no flag out, but still there', () => {
    render(framed('none'));

    expect(screen.getByTestId('flag-frame')).toHaveStyle({ opacity: '0' });
    expect(screen.getByTestId('flag-frame-line')).toBeInTheDocument();
  });

  it.each(['yellow', 'red', 'green'] as const)(
    'should be visible for a %s flag',
    (state) => {
      render(framed(state));

      expect(screen.getByTestId('flag-frame')).toHaveStyle({ opacity: '1' });
    },
  );

  it('should be hidden from assistive technology, the same flags being written out elsewhere', () => {
    render(framed('yellow'));

    expect(screen.getByTestId('flag-frame')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
  });

  it('should take no clicks, so it never covers what it frames', () => {
    render(framed('yellow'));

    expect(screen.getByTestId('flag-frame')).toHaveStyle({
      pointerEvents: 'none',
    });
  });

  it('should keep the very same content element when a flag comes out, not remount it', () => {
    const { rerender } = render(framed('none'));
    const before = screen.getByText('Inside');

    rerender(framed('yellow'));
    rerender(framed('red'));
    rerender(framed('none'));

    // A remount would reset a table's scroll position in the middle of an incident.
    expect(screen.getByText('Inside')).toBe(before);
  });
});

describe('flagPaint', () => {
  const states = ['yellow', 'red', 'green'] as const;

  it.each(states)(
    'should draw the %s flag as a flowing light, not a pattern',
    (state) => {
      const { line } = flagPaint(state);

      expect(line).toContain('conic-gradient');
      // The first version's stripes read as a chequered flag, which means the
      // session is over. No repeating tile, no diagonal pattern.
      expect(line).not.toMatch(/repeating|45deg|background-size/);
    },
  );

  it.each(states)(
    'should keep the %s line coloured behind the light',
    (state) => {
      const { line } = flagPaint(state);

      // A second, steady layer under the comet, so the frame never goes dark.
      expect(line.split('conic-gradient')).toHaveLength(2);
      expect(line).toContain('linear-gradient');
    },
  );

  it.each(states)('should make the %s frame glow', (state) => {
    expect(flagPaint(state).glow).toMatch(/drop-shadow/);
  });

  it('should use the colour each flag is known by', () => {
    expect(flagPaint('yellow').line).toContain('#FFD400');
    expect(flagPaint('red').line).toContain('#E53935');
    expect(flagPaint('green').line).toContain('#43A047');
  });

  it('should have the light run faster for the more urgent flag', () => {
    expect(flagPaint('red').lapSeconds).toBeLessThan(
      flagPaint('yellow').lapSeconds,
    );
    expect(flagPaint('yellow').lapSeconds).toBeLessThan(
      flagPaint('green').lapSeconds,
    );
  });

  it('should make only red breathe', () => {
    expect(flagPaint('red').pulses).toBe(true);
    expect(flagPaint('yellow').pulses).toBe(false);
    expect(flagPaint('green').pulses).toBe(false);
  });
});
