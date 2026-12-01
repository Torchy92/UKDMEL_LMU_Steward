/**
 * Steering wheel skins: which one is chosen, and where that is kept.
 *
 * The game ships no wheel artwork to borrow, so the built-in skins are drawn
 * here as vectors, and a person can add a picture of their own wheel. The
 * choice belongs to the viewer, not the data, so it lives in this browser's
 * storage and is shared by every place a wheel is drawn.
 */

export type BuiltInSkin = 'round' | 'gt' | 'formula' | 'prototype';

export const BUILT_IN_SKINS: ReadonlyArray<{ id: BuiltInSkin; label: string }> =
  [
    { id: 'round', label: 'Classic round' },
    { id: 'gt', label: 'GT (flat bottom)' },
    { id: 'formula', label: 'Formula' },
    { id: 'prototype', label: 'Prototype / Hypercar' },
  ];

export type WheelSkin = BuiltInSkin | 'custom';

export const SKIN_KEY = 'lmu-steward.wheel-skin';
export const CUSTOM_KEY = 'lmu-steward.wheel-skin.custom';
export const SKIN_EVENT = 'lmu-steward:wheel-skin';

/** The largest picture kept: it is stored as text in the browser's storage. */
export const MAX_CUSTOM_BYTES = 600 * 1024;

const isBuiltIn = (value: unknown): value is BuiltInSkin =>
  BUILT_IN_SKINS.some((skin) => skin.id === value);

/** Storage can be missing or refuse; the wheel must still draw. */
const read = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const write = (key: string, value: string | null): boolean => {
  try {
    if (value === null) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, value);
    }
    return true;
  } catch {
    return false;
  }
};

/** Only an image the browser can draw is a custom skin. */
export const isImageDataUrl = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(
    value,
  );

export interface StoredSkin {
  skin: WheelSkin;
  customImage: string | null;
}

export const readSkin = (): StoredSkin => {
  const stored = read(SKIN_KEY);
  const customImage = read(CUSTOM_KEY);
  const image = isImageDataUrl(customImage) ? customImage : null;
  if (stored === 'custom' && image) {
    return { skin: 'custom', customImage: image };
  }
  return {
    skin: isBuiltIn(stored) ? stored : 'round',
    customImage: image,
  };
};

const announce = () => window.dispatchEvent(new Event(SKIN_EVENT));

export const chooseBuiltInSkin = (skin: BuiltInSkin): void => {
  write(SKIN_KEY, skin);
  announce();
};

/**
 * Keep a picture as the wheel. Returns whether it was kept: too large, or not
 * an image, or storage full, all say no and change nothing.
 */
export const saveCustomSkin = (dataUrl: string): boolean => {
  if (!isImageDataUrl(dataUrl) || dataUrl.length > MAX_CUSTOM_BYTES) {
    return false;
  }
  if (!write(CUSTOM_KEY, dataUrl)) {
    return false;
  }
  write(SKIN_KEY, 'custom');
  announce();
  return true;
};

export const removeCustomSkin = (): void => {
  write(CUSTOM_KEY, null);
  write(SKIN_KEY, 'round');
  announce();
};
