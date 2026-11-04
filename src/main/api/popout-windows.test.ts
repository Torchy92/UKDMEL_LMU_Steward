import { EventEmitter } from 'events';

/** A window as far as the manager can tell: it can be shown, closed and heard. */
class FakeWindow extends EventEmitter {
  static all: FakeWindow[] = [];

  options: Record<string, unknown>;

  url = '';

  destroyed = false;

  minimized = false;

  webContents = {
    send: jest.fn(),
    setWindowOpenHandler: jest.fn(),
    on: jest.fn(),
  };

  focus = jest.fn();

  restore = jest.fn(() => {
    this.minimized = false;
  });

  setMenuBarVisibility = jest.fn();

  constructor(options: Record<string, unknown>) {
    super();
    this.options = options;
    FakeWindow.all.push(this);
  }

  loadURL(url: string) {
    this.url = url;
  }

  isDestroyed() {
    return this.destroyed;
  }

  isMinimized() {
    return this.minimized;
  }

  close() {
    this.destroyed = true;
    FakeWindow.all = FakeWindow.all.filter((window) => window !== this);
    this.emit('closed');
  }

  static getAllWindows() {
    return FakeWindow.all;
  }
}

jest.mock('electron', () => ({
  app: { isPackaged: false },
  BrowserWindow: FakeWindow,
}));

jest.mock('electron-log', () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
}));

jest.mock('../util', () => ({
  resolveHtmlPath: (file: string) => `http://localhost:1212/${file}`,
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
const load = () =>
  require('./popout-windows') as typeof import('./popout-windows');

let popouts: ReturnType<typeof load>;

beforeEach(() => {
  jest.resetModules();
  FakeWindow.all = [];
  popouts = load();
});

const pushedLists = (window: FakeWindow) =>
  window.webContents.send.mock.calls.map(([, ids]: [string, string[]]) => ids);

describe('opening a pop-out', () => {
  it('should load the renderer with the module named in the URL', () => {
    popouts.openPopOut('track-map', 'Track Map');

    expect(FakeWindow.all).toHaveLength(1);
    expect(FakeWindow.all[0].url).toBe(
      'http://localhost:1212/index.html?popout=track-map',
    );
    expect(FakeWindow.all[0].options.title).toBe('Track Map');
  });

  it('should refuse a module it does not know', () => {
    popouts.openPopOut('../../etc/passwd', 'x');
    popouts.openPopOut(undefined);
    popouts.openPopOut(42);

    expect(FakeWindow.all).toHaveLength(0);
  });

  it('should bring an open window forward rather than open a second', () => {
    popouts.openPopOut('alerts', 'Alerts');
    popouts.openPopOut('alerts', 'Alerts');

    expect(FakeWindow.all).toHaveLength(1);
    expect(FakeWindow.all[0].focus).toHaveBeenCalled();
  });

  it('should restore a minimised window before focusing it', () => {
    popouts.openPopOut('alerts', 'Alerts');
    FakeWindow.all[0].minimized = true;

    popouts.openPopOut('alerts', 'Alerts');

    expect(FakeWindow.all[0].restore).toHaveBeenCalled();
  });

  it('should give each module its own window', () => {
    popouts.openPopOut('alerts', 'Alerts');
    popouts.openPopOut('telemetry', 'Driver Telemetry');

    expect(FakeWindow.all).toHaveLength(2);
    expect(popouts.listPopOuts().sort()).toEqual(['alerts', 'telemetry']);
  });

  it('should never let a pop-out open or navigate anywhere else', () => {
    popouts.openPopOut('track-map', 'Track Map');

    const { webContents } = FakeWindow.all[0];
    const handler = webContents.setWindowOpenHandler.mock.calls[0][0];

    expect(handler()).toEqual({ action: 'deny' });
    const preventDefault = jest.fn();
    const navigate = webContents.on.mock.calls.find(
      ([event]: [string]) => event === 'will-navigate',
    )[1];
    navigate({ preventDefault });
    expect(preventDefault).toHaveBeenCalled();
  });

  it('should give a window a usable minimum size and no menu bar', () => {
    popouts.openPopOut('car-state', 'Car State');

    const [window] = FakeWindow.all;
    expect(window.options.minWidth).toBeGreaterThan(0);
    expect(window.options.minHeight).toBeGreaterThan(0);
    expect(window.setMenuBarVisibility).toHaveBeenCalledWith(false);
  });
});

describe('telling every window what is out', () => {
  it('should push the list to every window when one opens', () => {
    const main = new FakeWindow({});

    popouts.openPopOut('alerts', 'Alerts');

    expect(pushedLists(main).at(-1)).toEqual(['alerts']);
  });

  it('should push the shorter list the moment a window closes, however it closed', () => {
    const main = new FakeWindow({});
    popouts.openPopOut('alerts', 'Alerts');
    const popout = FakeWindow.all[1];

    // The window's own close button: nothing in the app asked for it.
    popout.close();

    expect(pushedLists(main).at(-1)).toEqual([]);
    expect(popouts.listPopOuts()).toEqual([]);
  });

  it('should answer a request for the list with the list', () => {
    popouts.openPopOut('alerts', 'Alerts');
    const event = { reply: jest.fn() };

    popouts.getPopOuts(event as never);

    expect(event.reply).toHaveBeenCalledWith('get.popouts', ['alerts']);
  });
});

describe('closing a pop-out', () => {
  it('should close the window named', () => {
    popouts.openPopOut('alerts', 'Alerts');

    popouts.closePopOut('alerts');

    expect(popouts.listPopOuts()).toEqual([]);
  });

  it('should ignore a close for a module that is not out', () => {
    expect(() => popouts.closePopOut('alerts')).not.toThrow();
    expect(() => popouts.closePopOut('nonsense')).not.toThrow();
  });

  it('should close every pop-out with the main window', () => {
    popouts.openPopOut('alerts', 'Alerts');
    popouts.openPopOut('telemetry', 'Driver Telemetry');

    popouts.closeAllPopOuts();

    expect(popouts.listPopOuts()).toEqual([]);
  });

  it('should not drop a reopened window when the old one’s close arrives late', () => {
    popouts.openPopOut('alerts', 'Alerts');
    const [first] = FakeWindow.all;
    first.destroyed = true;
    FakeWindow.all = [];

    popouts.openPopOut('alerts', 'Alerts');
    const [second] = FakeWindow.all;
    first.emit('closed');

    expect(popouts.listPopOuts()).toEqual(['alerts']);
    expect(FakeWindow.all).toEqual([second]);
  });

  it('should honour a close request sent over the channel', () => {
    popouts.openPopOut('alerts', 'Alerts');

    popouts.handlePopOutClose({} as never, { id: 'alerts' });

    expect(popouts.listPopOuts()).toEqual([]);
  });

  it('should honour an open request sent over the channel', () => {
    popouts.handlePopOutOpen({} as never, { id: 'alerts', title: 'Alerts' });

    expect(popouts.listPopOuts()).toEqual(['alerts']);
  });
});
