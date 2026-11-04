import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { CONSTANTS, isPopOutId, PopOutId } from '@constants';
import { sendMessage } from '../utils/postMessage';
import { useApi } from './ApiContext';

interface PopOutContextValue {
  /**
   * True in a pop-out's own window. There a module is the whole page: it draws
   * itself with no placeholder and no way to pop out again.
   */
  isPopOutWindow: boolean;
  /** The modules currently out in windows of their own. */
  openIds: ReadonlySet<PopOutId>;
  open: (id: PopOutId, title: string) => void;
  /** Close a module's window, which brings its card back into the page. */
  close: (id: PopOutId) => void;
}

const NONE: ReadonlySet<PopOutId> = new Set();

const PopOutContext = createContext<PopOutContextValue>({
  isPopOutWindow: false,
  openIds: NONE,
  open: () => undefined,
  close: () => undefined,
});

/** The list as main sends it, with anything unrecognised dropped. */
const toIds = (payload: unknown): ReadonlySet<PopOutId> =>
  new Set(Array.isArray(payload) ? payload.filter(isPopOutId) : []);

interface PopOutProviderProps {
  /** Set only in a pop-out's own window. */
  isPopOutWindow?: boolean;
  children: React.ReactNode;
}

/**
 * Which modules are in their own windows, kept in step with main.
 *
 * Main owns the windows, so this holds no opinion of its own: it asks once on
 * mount and then follows what main pushes. A card therefore swaps back the
 * moment its window closes, however that happened.
 */
export const PopOutProvider: React.FC<PopOutProviderProps> = ({
  isPopOutWindow = false,
  children,
}) => {
  const { subscribeToApiChannel } = useApi();
  const [openIds, setOpenIds] = useState<ReadonlySet<PopOutId>>(NONE);

  useEffect(() => {
    const apply = (payload: unknown) => {
      const next = toIds(payload);
      setOpenIds((previous) =>
        previous.size === next.size && [...next].every((id) => previous.has(id))
          ? previous
          : next,
      );
    };

    const unsubscribeList = subscribeToApiChannel(
      CONSTANTS.API.GET_POPOUTS,
      apply,
    );
    const unsubscribePush = subscribeToApiChannel(
      CONSTANTS.API.PUSH_POPOUTS,
      apply,
    );
    sendMessage(CONSTANTS.API.GET_POPOUTS);

    return () => {
      unsubscribeList?.();
      unsubscribePush?.();
    };
  }, [subscribeToApiChannel]);

  const open = useCallback((id: PopOutId, title: string) => {
    sendMessage(CONSTANTS.API.POST_POPOUT_OPEN, { id, title });
  }, []);

  const close = useCallback((id: PopOutId) => {
    sendMessage(CONSTANTS.API.POST_POPOUT_CLOSE, { id });
  }, []);

  const value = useMemo(
    () => ({ isPopOutWindow, openIds, open, close }),
    [close, isPopOutWindow, open, openIds],
  );

  return (
    <PopOutContext.Provider value={value}>{children}</PopOutContext.Provider>
  );
};

export const usePopOut = (): PopOutContextValue => useContext(PopOutContext);
