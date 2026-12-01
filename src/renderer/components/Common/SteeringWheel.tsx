import React from 'react';
import { useTheme } from '@mui/material/styles';
import { useWheelSkin } from '../../hooks/useWheelSkin';
import { BuiltInSkin } from '../../utils/wheelSkins';

interface SteeringWheelProps {
  /** Degrees the wheel is turned; positive is clockwise. */
  angle: number;
  size?: number;
  /** Test hook for the turning group. */
  testId?: string;
  label?: string;
}

interface Paint {
  rim: string;
  mark: string;
  accent: string;
}

/** Each built-in skin, drawn in a box running -50 to 50, with 12 o'clock up. */
const drawBuiltIn = (skin: BuiltInSkin, paint: Paint): React.ReactNode => {
  const { rim, mark, accent } = paint;
  switch (skin) {
    case 'gt':
      return (
        <>
          {/* A round rim with the bottom cut flat. */}
          <path
            d="M -34 28 A 42 42 0 1 1 34 28 Z"
            fill="none"
            stroke={rim}
            strokeWidth={7}
            strokeLinejoin="round"
          />
          <line x1={-38} y1={4} x2={38} y2={4} stroke={rim} strokeWidth={6} />
          <rect x={-9} y={-6} width={18} height={22} rx={5} fill={rim} />
          <rect x={-3.5} y={-47} width={7} height={12} fill={mark} />
        </>
      );
    case 'formula':
      return (
        <>
          {/* A rounded body with a grip at each side and a display between. */}
          <rect
            x={-30}
            y={-20}
            width={60}
            height={36}
            rx={9}
            fill="none"
            stroke={rim}
            strokeWidth={5}
          />
          <rect x={-48} y={-26} width={14} height={50} rx={7} fill={rim} />
          <rect x={34} y={-26} width={14} height={50} rx={7} fill={rim} />
          <rect x={-17} y={-12} width={34} height={16} rx={3} fill={accent} />
          <rect x={-3.5} y={-30} width={7} height={8} fill={mark} />
        </>
      );
    case 'prototype':
      return (
        <>
          {/* Flat top and bottom: the shape that clears the knees and the dash. */}
          <path
            d="M -46 -22 L -30 -30 L 30 -30 L 46 -22 L 46 14 Q 46 30 30 30 L -30 30 Q -46 30 -46 14 Z"
            fill="none"
            stroke={rim}
            strokeWidth={6}
            strokeLinejoin="round"
          />
          <rect x={-22} y={-18} width={44} height={22} rx={3} fill={accent} />
          <rect x={-3.5} y={-38} width={7} height={9} fill={mark} />
        </>
      );
    case 'round':
    default:
      return (
        <>
          <circle r={40} fill="none" stroke={rim} strokeWidth={7} />
          <line x1={-40} y1={0} x2={40} y2={0} stroke={rim} strokeWidth={6} />
          <line x1={0} y1={0} x2={0} y2={40} stroke={rim} strokeWidth={6} />
          <rect x={-4} y={-46} width={8} height={12} fill={mark} />
        </>
      );
  }
};

/**
 * A steering wheel turned by `angle`, in whichever skin the viewer has chosen.
 */
export const SteeringWheel: React.FC<SteeringWheelProps> = ({
  angle,
  size = 84,
  testId = 'steering-wheel',
  label,
}) => {
  const theme = useTheme();
  const { skin, customImage } = useWheelSkin();
  const paint: Paint = {
    rim: theme.palette.text.secondary,
    mark: theme.palette.primary.main,
    accent: theme.palette.action.selected,
  };

  return (
    <svg
      viewBox="-50 -50 100 100"
      width={size}
      height={size}
      role="img"
      aria-label={label ?? `Steering wheel turned ${Math.round(angle)} degrees`}
    >
      <g data-testid={testId} data-skin={skin} transform={`rotate(${angle})`}>
        {skin === 'custom' && customImage ? (
          <image
            data-testid="custom-wheel-image"
            href={customImage}
            x={-50}
            y={-50}
            width={100}
            height={100}
          />
        ) : (
          drawBuiltIn(skin === 'custom' ? 'round' : skin, paint)
        )}
      </g>
    </svg>
  );
};
