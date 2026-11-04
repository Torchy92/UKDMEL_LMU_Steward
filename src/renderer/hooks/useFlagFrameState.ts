import { useEffect, useRef, useState } from 'react';
import {
  ActiveFlag,
  FlagFrameState,
  GREEN_FLASH_MS,
  deriveActiveFlag,
} from '../utils/liveFlagState';

type FlagInputs = Parameters<typeof deriveActiveFlag>[0];

/**
 * The flag the window frame shows right now.
 *
 * The real flags come straight from the live state; the green is the one thing
 * this adds, held for a few seconds after a red or yellow clears. It is driven by
 * the transition and not the level, so a session that simply starts green — or a
 * view that mounts mid-session — does not flash green at nobody.
 */
export const useFlagFrameState = (inputs: FlagInputs): FlagFrameState => {
  const active = deriveActiveFlag(inputs);
  const [flashing, setFlashing] = useState(false);
  const previous = useRef<ActiveFlag>(active);

  useEffect(() => {
    const was = previous.current;
    previous.current = active;

    if (active !== 'none') {
      setFlashing(false);
      return undefined;
    }

    if (was === 'none') {
      return undefined;
    }

    setFlashing(true);
    const timer = setTimeout(() => setFlashing(false), GREEN_FLASH_MS);
    return () => clearTimeout(timer);
  }, [active]);

  if (active !== 'none') {
    return active;
  }
  return flashing ? 'green' : 'none';
};
