import { Box } from '@mui/material';
import { keyframes } from '@mui/material/styles';
import { FlagFrameState } from '../../utils/liveFlagState';
import { FLAG_YELLOW } from '../Live/liveFlagColors';

const FLAG_RED = '#E53935';
const FLAG_GREEN = '#43A047';
const HAZARD_DARK = '#0B1218';

/** One stripe cycle, in pixels: the tile the marching animation steps by. */
const STRIPE_TILE = 28;

const march = keyframes`
  from { background-position: 0 0; }
  to { background-position: ${STRIPE_TILE}px 0; }
`;

const pulse = keyframes`
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
`;

const settle = keyframes`
  0% { opacity: 1; }
  100% { opacity: 0.55; }
`;

/** The ring's paint and motion for each flag. */
const PAINT: Record<
  Exclude<FlagFrameState, 'none'>,
  { background: string; backgroundSize?: string; animation: string }
> = {
  // Yellow and black stripes marching round the frame, like the hazard tape it
  // is named for.
  yellow: {
    background: `linear-gradient(45deg, ${FLAG_YELLOW} 25%, ${HAZARD_DARK} 25%, ${HAZARD_DARK} 50%, ${FLAG_YELLOW} 50%, ${FLAG_YELLOW} 75%, ${HAZARD_DARK} 75%)`,
    backgroundSize: `${STRIPE_TILE}px ${STRIPE_TILE}px`,
    animation: `${march} 0.9s linear infinite`,
  },
  // Red does not move, it throbs: a stopped session should read as urgent, not
  // busy.
  red: {
    background: FLAG_RED,
    animation: `${pulse} 1s ease-in-out infinite`,
  },
  green: {
    background: FLAG_GREEN,
    animation: `${settle} 1.5s ease-out infinite alternate`,
  },
};

interface FlagFrameProps {
  state: FlagFrameState;
  children: React.ReactNode;
  /** Theme radius units, matching the card the frame sits round. */
  radius?: number;
  /** How far outside the content the frame is drawn, in pixels. */
  offset?: number;
  /** The frame's thickness, in pixels. */
  thickness?: number;
}

/**
 * An animated flag drawn as a frame round whatever it wraps.
 *
 * Always mounted, even with no flag out: the frame is a ring laid *over* its
 * children and faded in and out, so a flag appearing neither remounts the content
 * (which would reset a table's scroll position in the middle of an incident) nor
 * moves it by a pixel. It sits outside the content's own box for the same reason,
 * and takes no clicks.
 *
 * It is a flourish, never the only signal: the same flags are written out in the
 * alert strip, the sector chips and the header, and for anyone who has asked their
 * system for less motion it holds still.
 */
export const FlagFrame: React.FC<FlagFrameProps> = ({
  state,
  children,
  radius = 2,
  offset = 5,
  thickness = 3,
}) => {
  const paint = state === 'none' ? undefined : PAINT[state];

  return (
    <Box
      sx={{
        position: 'relative',
        borderRadius: radius,
        // Fills whatever it is given, so framing a full-height module does not
        // collapse it.
        height: '100%',
        minHeight: 0,
      }}
    >
      {children}
      <Box
        aria-hidden
        data-testid="flag-frame"
        data-flag={state}
        sx={{
          position: 'absolute',
          inset: -offset,
          borderRadius: radius,
          pointerEvents: 'none',
          zIndex: 5,
          padding: `${thickness}px`,
          opacity: paint ? 1 : 0,
          transition: 'opacity 0.4s ease',
          // Paint only the ring: fill the whole box, then cut the inside out.
          WebkitMask:
            'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
          WebkitMaskComposite: 'xor',
          maskComposite: 'exclude',
          ...(paint
            ? {
                background: paint.background,
                backgroundSize: paint.backgroundSize,
                animation: paint.animation,
              }
            : {}),
          '@media (prefers-reduced-motion: reduce)': {
            animation: 'none',
          },
        }}
      />
    </Box>
  );
};
