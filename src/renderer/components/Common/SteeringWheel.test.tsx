import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  BUILT_IN_SKINS,
  chooseBuiltInSkin,
  saveCustomSkin,
} from '../../utils/wheelSkins';
import { SteeringWheel } from './SteeringWheel';
import { WheelSkinPicker } from './WheelSkinPicker';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

beforeEach(() => {
  window.localStorage.clear();
});

describe('SteeringWheel', () => {
  it('should turn by the angle it is given', () => {
    render(<SteeringWheel angle={45} />);

    expect(screen.getByTestId('steering-wheel').getAttribute('transform')).toBe(
      'rotate(45)',
    );
  });

  it('should turn the other way for a negative angle', () => {
    render(<SteeringWheel angle={-120} />);

    expect(screen.getByTestId('steering-wheel').getAttribute('transform')).toBe(
      'rotate(-120)',
    );
  });

  it('should describe the angle for assistive technology', () => {
    render(<SteeringWheel angle={89.6} />);

    expect(
      screen.getByLabelText('Steering wheel turned 90 degrees'),
    ).toBeInTheDocument();
  });

  it('should start as the classic round wheel', () => {
    render(<SteeringWheel angle={0} />);

    expect(screen.getByTestId('steering-wheel')).toHaveAttribute(
      'data-skin',
      'round',
    );
  });

  it.each(BUILT_IN_SKINS.map((skin) => skin.id))(
    'should draw the %s skin',
    (skin) => {
      chooseBuiltInSkin(skin);

      render(<SteeringWheel angle={0} />);

      const wheel = screen.getByTestId('steering-wheel');
      expect(wheel).toHaveAttribute('data-skin', skin);
      expect(wheel.children.length).toBeGreaterThan(0);
    },
  );

  it('should draw different shapes for different skins', () => {
    chooseBuiltInSkin('round');
    const round = render(<SteeringWheel angle={0} />);
    const roundShape = round.container.innerHTML;
    round.unmount();

    chooseBuiltInSkin('formula');
    const formula = render(<SteeringWheel angle={0} />);

    expect(formula.container.innerHTML).not.toBe(roundShape);
  });

  it('should draw a custom picture and turn it too', () => {
    saveCustomSkin(PNG);

    render(<SteeringWheel angle={30} />);

    expect(screen.getByTestId('custom-wheel-image')).toBeInTheDocument();
    expect(screen.getByTestId('steering-wheel').getAttribute('transform')).toBe(
      'rotate(30)',
    );
  });

  it('should change when the skin is chosen elsewhere', () => {
    render(<SteeringWheel angle={0} />);

    act(() => chooseBuiltInSkin('prototype'));

    expect(screen.getByTestId('steering-wheel')).toHaveAttribute(
      'data-skin',
      'prototype',
    );
  });
});

describe('WheelSkinPicker', () => {
  it('should not offer "my picture" before one has been added', () => {
    render(<WheelSkinPicker />);

    fireEvent.mouseDown(screen.getByRole('combobox'));

    expect(screen.queryByText('My picture')).toBeNull();
    expect(screen.getByText('Formula')).toBeInTheDocument();
  });

  it('should choose a built-in skin', () => {
    render(
      <>
        <SteeringWheel angle={0} />
        <WheelSkinPicker />
      </>,
    );

    fireEvent.mouseDown(screen.getByRole('combobox'));
    fireEvent.click(screen.getByText('Formula'));

    expect(screen.getByTestId('steering-wheel')).toHaveAttribute(
      'data-skin',
      'formula',
    );
  });

  it('should offer a picture once one is kept, and let it be removed', () => {
    saveCustomSkin(PNG);
    render(
      <>
        <SteeringWheel angle={0} />
        <WheelSkinPicker />
      </>,
    );

    expect(screen.getByText('Remove')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Remove'));

    expect(screen.getByTestId('steering-wheel')).toHaveAttribute(
      'data-skin',
      'round',
    );
    expect(screen.queryByText('Remove')).toBeNull();
  });

  it('should refuse a file that is not an image', async () => {
    render(<WheelSkinPicker />);
    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });

    await act(async () => {
      fireEvent.change(screen.getByTestId('wheel-upload'), {
        target: { files: [file] },
      });
    });

    expect(screen.getByText(/Choose an image under 8 MB/)).toBeInTheDocument();
  });

  it('should refuse a file that is far too large', async () => {
    render(<WheelSkinPicker />);
    const file = new File(['x'], 'wheel.png', { type: 'image/png' });
    Object.defineProperty(file, 'size', { value: 20 * 1024 * 1024 });

    await act(async () => {
      fireEvent.change(screen.getByTestId('wheel-upload'), {
        target: { files: [file] },
      });
    });

    expect(screen.getByText(/Choose an image under 8 MB/)).toBeInTheDocument();
  });
});
