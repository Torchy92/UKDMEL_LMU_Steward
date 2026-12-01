import { Box, GlobalStyles } from '@mui/material';
import { keyframes } from '@mui/material/styles';
import { FlagFrameState } from '../../utils/liveFlagState';
import { FLAG_YELLOW } from '../Live/liveFlagColors';

type ActiveState = Exclude<FlagFrameState, 'none'>;

const COLOURS: Record<ActiveState, { base: string; bright: string }> = {
  yellow: { base: FLAG_YELLOW, bright: '#FFF6B0' },
  red: { base: '#E53935', bright: '#FF9E94' },
  green: { base: '#43A047', bright: '#B9F6CA' },
};

/**
 * How a flag is drawn: a line that stays, and a light that runs along it.
 *
 * The **line** is the flag's colour all the way round at all times, so the frame
 * still says which flag is out between passes of the light. The **light** is a
 * comet — a tail that builds to a bright head — carried round the frame by an
 * animated angle, and the whole thing glows. Nothing here is a pattern: the
 * first version used marching stripes, which read as a chequered flag, and a
 * chequered flag means the session is over.
 */
export const flagPaint = (
  state: ActiveState,
): {
  /** The ring's background: the comet over the steady line. */
  line: string;
  /** The glow, as a CSS filter, drawn round whatever the ring lets through. */
  glow: string;
  /** Seconds for the light to go once round. */
  lapSeconds: number;
  /** Whether the glow breathes. Red does; it is the one that must not be missed. */
  pulses: boolean;
} => {
  const { base, bright } = COLOURS[state];
  const clear = 'rgba(0, 0, 0, 0)';

  return {
    line: [
      `conic-gradient(from var(--flag-angle), ${clear} 0deg, ${clear} 205deg, ${base} 290deg, ${bright} 352deg, ${clear} 360deg)`,
      // 45% of the colour, as hex alpha, under the comet.
      `linear-gradient(${base}73, ${base}73)`,
    ].join(', '),
    glow: `drop-shadow(0 0 4px ${base}) drop-shadow(0 0 11px ${base}AA)`,
    lapSeconds: state === 'red' ? 1.7 : state === 'yellow' ? 2.4 : 3.2,
    pulses: state === 'red',
  };
};

/**
 * The angle the light is at. A registered property, so that the browser can
 * interpolate it: an unregistered custom property would jump from 0 to 360 with
 * nothing between. Registering it twice is harmless.
 */
const REGISTER_ANGLE = `@property --flag-angle { syntax: '<angle>'; inherits: false; initial-value: 0deg; }`;

const run = keyframes`
  to { --flag-angle: 360deg; }
`;

const breathe = keyframes`
  0%, 100% { opacity: 1; }
  50% { opacity: 0.55; }
`;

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
 * A glowing flag frame round whatever it wraps.
 *
 * Always mounted, even with no flag out: the frame is a ring laid *over* its
 * children and faded in and out, so a flag appearing neither remounts the content
 * (which would reset a table's scroll position in the middle of an incident) nor
 * moves it by a pixel. It sits outside the content's own box for the same reason,
 * and takes no clicks.
 *
 * It is a flourish, never the only signal: the same flags are written out in the
 * alert strip, the sector chips and the header. For anyone who has asked their
 * system for less motion the light stops and the coloured, glowing line stays.
 */
export const FlagFrame: React.FC<FlagFrameProps> = ({
  state,
  children,
  radius = 2,
  offset = 5,
  thickness = 3,
}) => {
  const paint = state === 'none' ? undefined : flagPaint(state);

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
      <GlobalStyles styles={REGISTER_ANGLE} />
      {children}
      {/*
        Two layers because the glow and the ring cannot be one. A mask clips what
        a filter draws, so the ring is masked on the inside and the glow is a
        filter on the box round it.
      */}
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
          opacity: paint ? 1 : 0,
          transition: 'opacity 0.5s ease',
          filter: paint?.glow,
          ...(paint?.pulses
            ? {
                animation: `${breathe} 1.4s ease-in-out infinite`,
                '@media (prefers-reduced-motion: reduce)': {
                  animation: 'none',
                },
              }
            : {}),
        }}
      >
        <Box
          data-testid="flag-frame-line"
          sx={{
            position: 'absolute',
            inset: 0,
            borderRadius: radius,
            padding: `${thickness}px`,
            // Paint only the ring: fill the whole box, then cut the inside out.
            WebkitMask:
              'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
            WebkitMaskComposite: 'xor',
            maskComposite: 'exclude',
            ...(paint
              ? {
                  background: paint.line,
                  animation: `${run} ${paint.lapSeconds}s linear infinite`,
                }
              : {}),
            '@media (prefers-reduced-motion: reduce)': {
              animation: 'none',
            },
          }}
        />
      </Box>
    </Box>
  );
};
