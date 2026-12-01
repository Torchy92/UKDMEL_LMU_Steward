import { useEffect, useState } from 'react';
import { SKIN_EVENT, StoredSkin, readSkin } from '../utils/wheelSkins';

/**
 * The wheel skin the viewer has chosen. Every wheel on screen follows it, so
 * choosing in one place changes them all.
 */
export const useWheelSkin = (): StoredSkin => {
  const [skin, setSkin] = useState<StoredSkin>(readSkin);

  useEffect(() => {
    const update = () => setSkin(readSkin());
    window.addEventListener(SKIN_EVENT, update);
    // Another window (a pop-out) changing it.
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(SKIN_EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, []);

  return skin;
};
