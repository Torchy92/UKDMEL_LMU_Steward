import React from 'react';
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { FlagFrame } from './FlagFrame';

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

  it('should paint the yellow as stripes and the others as a single colour', () => {
    const { rerender } = render(framed('yellow'));
    expect(screen.getByTestId('flag-frame')).toHaveStyle({
      backgroundSize: '28px 28px',
    });

    rerender(framed('red'));
    expect(screen.getByTestId('flag-frame').getAttribute('class')).toBeTruthy();
    expect(screen.getByTestId('flag-frame')).not.toHaveStyle({
      backgroundSize: '28px 28px',
    });
  });
});
