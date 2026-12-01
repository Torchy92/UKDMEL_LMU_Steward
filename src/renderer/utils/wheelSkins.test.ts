import {
  CUSTOM_KEY,
  MAX_CUSTOM_BYTES,
  SKIN_EVENT,
  SKIN_KEY,
  chooseBuiltInSkin,
  isImageDataUrl,
  readSkin,
  removeCustomSkin,
  saveCustomSkin,
} from './wheelSkins';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

beforeEach(() => {
  window.localStorage.clear();
});

describe('isImageDataUrl', () => {
  it.each([
    PNG,
    'data:image/jpeg;base64,/9j/4AAQ',
    'data:image/svg+xml;base64,PHN2Zz4=',
  ])('should accept %p', (value) => {
    expect(isImageDataUrl(value)).toBe(true);
  });

  it.each([
    'https://example.com/wheel.png',
    // eslint-disable-next-line no-script-url
    'javascript:alert(1)',
    'data:text/html;base64,PHNjcmlwdD4=',
    'data:image/png;base64,<script>',
    '',
    null,
    42,
  ])('should refuse %p', (value) => {
    expect(isImageDataUrl(value)).toBe(false);
  });
});

describe('readSkin', () => {
  it('should start on the classic round wheel', () => {
    expect(readSkin()).toEqual({ skin: 'round', customImage: null });
  });

  it('should remember a built-in skin', () => {
    chooseBuiltInSkin('formula');

    expect(readSkin().skin).toBe('formula');
  });

  it('should ignore a stored skin it does not know', () => {
    window.localStorage.setItem(SKIN_KEY, 'chrome-spinners');

    expect(readSkin().skin).toBe('round');
  });

  it('should not use a custom skin whose picture has gone missing', () => {
    window.localStorage.setItem(SKIN_KEY, 'custom');

    expect(readSkin().skin).toBe('round');
  });

  it('should not trust a stored picture that is not an image', () => {
    window.localStorage.setItem(SKIN_KEY, 'custom');
    window.localStorage.setItem(CUSTOM_KEY, 'https://evil.example/x.png');

    expect(readSkin()).toEqual({ skin: 'round', customImage: null });
  });
});

describe('saveCustomSkin', () => {
  it('should keep a picture and switch to it', () => {
    expect(saveCustomSkin(PNG)).toBe(true);

    expect(readSkin()).toEqual({ skin: 'custom', customImage: PNG });
  });

  it('should refuse something that is not an image', () => {
    expect(saveCustomSkin('data:text/html;base64,AAAA')).toBe(false);
    expect(readSkin().skin).toBe('round');
  });

  it('should refuse a picture that is too large to keep', () => {
    const huge = `data:image/png;base64,${'A'.repeat(MAX_CUSTOM_BYTES)}`;

    expect(saveCustomSkin(huge)).toBe(false);
  });

  it('should say no, and change nothing, when storage is full', () => {
    const spy = jest
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('QuotaExceededError');
      });

    expect(saveCustomSkin(PNG)).toBe(false);
    spy.mockRestore();
  });

  it('should go back to a built-in wheel when the picture is removed', () => {
    saveCustomSkin(PNG);

    removeCustomSkin();

    expect(readSkin()).toEqual({ skin: 'round', customImage: null });
  });

  it('should keep the picture when switching to a built-in skin and back', () => {
    saveCustomSkin(PNG);
    chooseBuiltInSkin('gt');

    expect(readSkin()).toEqual({ skin: 'gt', customImage: PNG });
  });
});

describe('announcing a change', () => {
  it('should tell every wheel on screen when the skin changes', () => {
    const listener = jest.fn();
    window.addEventListener(SKIN_EVENT, listener);

    chooseBuiltInSkin('gt');

    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(SKIN_EVENT, listener);
  });

  it('should still read a skin when storage is unavailable', () => {
    const spy = jest
      .spyOn(Storage.prototype, 'getItem')
      .mockImplementation(() => {
        throw new Error('blocked');
      });

    expect(readSkin().skin).toBe('round');
    spy.mockRestore();
  });
});
