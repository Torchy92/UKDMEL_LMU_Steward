import { Box, Stack } from '@mui/material';
import { PopOutCard } from '../../components/Common/PopOutCard';
import {
  AlertsModule,
  CarStateModule,
  FlagStatusModule,
  POPOUT_MODULES,
  TelemetryModule,
  TrackMapModule,
} from '../../components/Live/LiveModules';

/**
 * `/live/ukdmel` — the flag, hazard, car-state and telemetry picture for the
 * session, for the UK Defence Masters Esports League.
 *
 * Everything on it is drawn from data the rest of the live shell does not show:
 * the game's flag state, which sectors are under yellow, which cars are off the
 * track or stopped on it and where, each car's lap, damage, track-limit and
 * scoring state, and a live telemetry panel for whichever car is clicked.
 *
 * **Every card can leave the page.** Double-click a card's header and it opens in
 * a window of its own, leaving a placeholder behind that swaps back when the
 * window closes. The cards are the same components the pop-out windows render, so
 * a window is never a second, drifting copy.
 *
 * **Turn numbers are the app's own count.** LMU names no corners, so they are the
 * corners the shape of the racing line shows, numbered from the start/finish
 * line. That agrees with the official numbering at Monza and may not everywhere,
 * which the alerts say rather than leave a steward to discover.
 *
 * Laid out in two rows so the telemetry has room to be read. The section scrolls
 * inside its own box on a short window rather than squeezing the table to a
 * sliver, since a car-state table of three rows is no use to anyone.
 */
export const LiveUkdmel: React.FC = () => (
  <Box
    sx={{
      display: 'grid',
      gap: 2,
      gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) 420px' },
      gridTemplateRows: {
        xs: 'auto',
        lg: 'minmax(440px, 1fr) minmax(480px, 1fr)',
      },
      height: { xs: 'auto', lg: '100%' },
      overflowY: { lg: 'auto' },
      boxSizing: 'border-box',
    }}
  >
    <Stack spacing={2} sx={{ minHeight: 0 }}>
      <PopOutCard id="flag-status" title={POPOUT_MODULES['flag-status'].title}>
        <FlagStatusModule />
      </PopOutCard>

      <Box sx={{ flex: 1, minHeight: { xs: 320, lg: 0 } }}>
        <PopOutCard id="car-state" title={POPOUT_MODULES['car-state'].title}>
          <CarStateModule />
        </PopOutCard>
      </Box>
    </Stack>

    <Box sx={{ minHeight: { xs: 320, lg: 0 } }}>
      <PopOutCard id="track-map" title={POPOUT_MODULES['track-map'].title}>
        <TrackMapModule />
      </PopOutCard>
    </Box>

    <Box sx={{ minHeight: { xs: 420, lg: 0 } }}>
      <PopOutCard id="telemetry" title={POPOUT_MODULES.telemetry.title}>
        <TelemetryModule />
      </PopOutCard>
    </Box>

    <Box sx={{ minHeight: { xs: 240, lg: 0 } }}>
      <PopOutCard id="alerts" title={POPOUT_MODULES.alerts.title}>
        <AlertsModule />
      </PopOutCard>
    </Box>
  </Box>
);
