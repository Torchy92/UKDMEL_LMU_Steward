import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { CONSTANTS } from '@constants';
import { PopOutProvider } from '../../providers/PopOutContext';
import { useApi } from '../../providers/ApiContext';
import { sendMessage } from '../../utils/postMessage';
import { PopOutCard, POPOUT_HANDLE_HINT } from './PopOutCard';

jest.mock('../../providers/ApiContext', () => ({ useApi: jest.fn() }));
jest.mock('../../utils/postMessage', () => ({ sendMessage: jest.fn() }));

const useApiMock = useApi as jest.MockedFunction<typeof useApi>;
const sendMessageMock = sendMessage as jest.MockedFunction<typeof sendMessage>;

let subscribers: Record<string, (payload: unknown) => void>;

beforeEach(() => {
  jest.clearAllMocks();
  subscribers = {};
  useApiMock.mockReturnValue({
    subscribeToApiChannel: jest.fn(
      (channel: string, callback: (payload: unknown) => void) => {
        subscribers[channel] = callback;
        return jest.fn();
      },
    ),
  } as unknown as ReturnType<typeof useApi>);
});

const card = (isPopOutWindow = false) =>
  render(
    <PopOutProvider isPopOutWindow={isPopOutWindow}>
      <PopOutCard id="track-map" title="Track Map">
        <section aria-label="the card">
          <div data-popout-handle="" title={POPOUT_HANDLE_HINT}>
            Header
          </div>
          <button type="button">Inside the body</button>
        </section>
      </PopOutCard>
    </PopOutProvider>,
  );

/** Main reporting which modules are out, as it does on every change. */
const mainReports = (ids: unknown) =>
  act(() => subscribers[CONSTANTS.API.PUSH_POPOUTS]?.(ids));

describe('PopOutCard in the page', () => {
  it('should show its content normally', () => {
    card();

    expect(screen.getByLabelText('the card')).toBeInTheDocument();
  });

  it('should ask main which modules are already out when it loads', () => {
    card();

    expect(sendMessageMock).toHaveBeenCalledWith(CONSTANTS.API.GET_POPOUTS);
  });

  it('should open its module in a window when the header is double-clicked', () => {
    card();

    fireEvent.doubleClick(screen.getByText('Header'));

    expect(sendMessageMock).toHaveBeenCalledWith(
      CONSTANTS.API.POST_POPOUT_OPEN,
      { id: 'track-map', title: 'Track Map' },
    );
  });

  it('should not open a window from a double-click on the body', () => {
    card();

    fireEvent.doubleClick(screen.getByText('Inside the body'));

    expect(sendMessageMock).not.toHaveBeenCalledWith(
      CONSTANTS.API.POST_POPOUT_OPEN,
      expect.anything(),
    );
  });

  it('should be replaced by a placeholder while its window is open', () => {
    card();

    mainReports(['track-map']);

    expect(screen.queryByLabelText('the card')).not.toBeInTheDocument();
    expect(
      screen.getByLabelText('Track Map is open in its own window'),
    ).toBeInTheDocument();
  });

  it('should swap back the moment its window closes', () => {
    card();
    mainReports(['track-map']);

    mainReports([]);

    expect(screen.getByLabelText('the card')).toBeInTheDocument();
    expect(
      screen.queryByLabelText('Track Map is open in its own window'),
    ).not.toBeInTheDocument();
  });

  it('should leave the card alone when a different module is the one out', () => {
    card();

    mainReports(['alerts']);

    expect(screen.getByLabelText('the card')).toBeInTheDocument();
  });

  it('should bring the module back from the placeholder', () => {
    card();
    mainReports(['track-map']);

    fireEvent.click(screen.getByText('Bring back'));

    expect(sendMessageMock).toHaveBeenCalledWith(
      CONSTANTS.API.POST_POPOUT_CLOSE,
      { id: 'track-map' },
    );
  });

  it('should ignore a list naming modules it does not know', () => {
    card();

    mainReports(['track-map', 'not-a-module', 42, null]);

    expect(
      screen.getByLabelText('Track Map is open in its own window'),
    ).toBeInTheDocument();
  });

  it('should follow the list at start-up as well as when it changes', () => {
    card();

    act(() => subscribers[CONSTANTS.API.GET_POPOUTS]?.(['track-map']));

    expect(
      screen.getByLabelText('Track Map is open in its own window'),
    ).toBeInTheDocument();
  });
});

describe('PopOutCard in a pop-out window', () => {
  it('should be the module and nothing else', () => {
    card(true);

    expect(screen.getByLabelText('the card')).toBeInTheDocument();
  });

  it('should not offer to pop out again', () => {
    card(true);

    fireEvent.doubleClick(screen.getByText('Header'));

    expect(sendMessageMock).not.toHaveBeenCalledWith(
      CONSTANTS.API.POST_POPOUT_OPEN,
      expect.anything(),
    );
  });

  it('should keep showing the module even if the list says it is out', () => {
    card(true);

    mainReports(['track-map']);

    expect(screen.getByLabelText('the card')).toBeInTheDocument();
  });
});
