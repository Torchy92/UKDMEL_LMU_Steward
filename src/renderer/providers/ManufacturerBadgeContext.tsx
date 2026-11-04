import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { CONSTANTS } from '@constants';
import { sendMessage } from '../utils/postMessage';
import { useApi } from './ApiContext';

/** Make name to image, as main reads them from the game's own UI package. */
type Badges = Readonly<Record<string, string>>;

const NONE: Badges = {};

const ManufacturerBadgeContext = createContext<Badges>(NONE);

/**
 * How long to wait before asking again when the game's package gave no badges,
 * and how many times. The usual cause is that the game is not installed where
 * the app was told it is; fixing that in settings should be picked up without a
 * restart, but this is not worth polling forever for a machine that has none.
 */
const RETRY_INTERVAL_MS = 30_000;
const MAX_RETRIES = 5;

/**
 * The make badges, loaded once from the player's own game installation.
 *
 * They are the game's artwork and the makers' marks, so main reads them where
 * they already are and hands them over as data; nothing is bundled. Without them
 * — no game, or a package with none — every consumer simply draws no badge.
 */
export const ManufacturerBadgeProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const { subscribeToApiChannel } = useApi();
  const [badges, setBadges] = useState<Badges>(NONE);

  useEffect(() => {
    let attempts = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let found = false;

    const request = () => {
      attempts += 1;
      sendMessage(CONSTANTS.API.GET_MANUFACTURER_BADGES);
    };

    const unsubscribe = subscribeToApiChannel(
      CONSTANTS.API.GET_MANUFACTURER_BADGES,
      (payload: unknown) => {
        const response = payload as {
          status?: string;
          data?: Record<string, string>;
        };
        const data = response?.status === 'success' ? response.data : undefined;

        if (data && Object.keys(data).length > 0) {
          found = true;
          setBadges(data);
          return;
        }

        if (!found && attempts < MAX_RETRIES) {
          retry = setTimeout(request, RETRY_INTERVAL_MS);
        }
      },
    );

    request();

    return () => {
      clearTimeout(retry);
      unsubscribe?.();
    };
  }, [subscribeToApiChannel]);

  const value = useMemo(() => badges, [badges]);

  return (
    <ManufacturerBadgeContext.Provider value={value}>
      {children}
    </ManufacturerBadgeContext.Provider>
  );
};

export const useManufacturerBadges = (): Badges =>
  useContext(ManufacturerBadgeContext);
