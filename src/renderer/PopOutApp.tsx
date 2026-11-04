import { useEffect } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { Box, ThemeProvider } from '@mui/material';
import { PopOutId } from '@constants';
import './App.css';
import { ApiProvider } from './providers/ApiContext';
import { FlagFrame } from './components/Common/FlagFrame';
import {
  LiveSessionProvider,
  useLiveSession,
} from './providers/LiveSessionContext';
import { ManufacturerBadgeProvider } from './providers/ManufacturerBadgeContext';
import { PopOutProvider } from './providers/PopOutContext';
import { POPOUT_MODULES } from './components/Live/LiveModules';
import { RendererErrorBoundary } from './components/Common/RendererErrorBoundary';
import theme from './theme';

/**
 * The module with the flag frame round it. Separate because it has to sit inside
 * the live session provider to know which flag is out, and the window's own title
 * bar is the operating system's, which no page can paint — so the frame is drawn
 * just inside the window's edge instead.
 */
const FramedModule: React.FC<{ Module: React.FC }> = ({ Module }) => {
  const { flagState } = useLiveSession();

  return (
    <FlagFrame state={flagState} offset={8}>
      <Box sx={{ height: '100%', minHeight: 0 }}>
        <Module />
      </Box>
    </FlagFrame>
  );
};

/**
 * What a pop-out window renders: one live module, and nothing else.
 *
 * It is a whole renderer of its own — it connects to the game, polls, and keeps
 * its own copy of the live session — so it works with the main window busy,
 * minimised or on another screen, and closing it costs the main window nothing.
 * The module is the very component the card on the page uses.
 *
 * The router is in-memory like the main window's, parked on a live route only
 * because the live session provider reads the path; there is nothing to navigate
 * to from here.
 */
export const PopOutApp: React.FC<{ id: PopOutId }> = ({ id }) => {
  const { title, Module } = POPOUT_MODULES[id];

  useEffect(() => {
    document.title = `${title} — LMU Steward`;
  }, [title]);

  return (
    <ApiProvider>
      <ThemeProvider theme={theme}>
        <RendererErrorBoundary>
          <PopOutProvider isPopOutWindow>
            <MemoryRouter initialEntries={['/live/ukdmel']}>
              <LiveSessionProvider>
                <ManufacturerBadgeProvider>
                  <Box
                    sx={{
                      backgroundColor: 'background.default',
                      color: 'text.primary',
                      height: '100vh',
                      boxSizing: 'border-box',
                      p: 1.5,
                      overflow: 'hidden',
                    }}
                  >
                    <FramedModule Module={Module} />
                  </Box>
                </ManufacturerBadgeProvider>
              </LiveSessionProvider>
            </MemoryRouter>
          </PopOutProvider>
        </RendererErrorBoundary>
      </ThemeProvider>
    </ApiProvider>
  );
};
