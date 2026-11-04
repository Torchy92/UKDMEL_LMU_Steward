import { Box } from '@mui/material';
import { useManufacturerBadges } from '../../providers/ManufacturerBadgeContext';

interface CarBadgeProps {
  /** The make, as the game spells it. Nothing is drawn for a car without one. */
  brand?: string;
  /** Pixels square. */
  size?: number;
}

/**
 * A car's make, as the game's own badge, next to its number.
 *
 * Draws nothing — and takes no room — when the car has no known make or the game
 * has no badge for it, so a row without one reads as it always did instead of
 * with a gap or a stand-in logo. The badge is decorative: the number and name
 * beside it are what identify the car, so it carries no label for a screen
 * reader to repeat on every row.
 */
export const CarBadge: React.FC<CarBadgeProps> = ({ brand, size = 18 }) => {
  const badges = useManufacturerBadges();
  const source = brand ? badges[brand] : undefined;

  if (!source) {
    return null;
  }

  return (
    <Box
      component="img"
      src={source}
      alt=""
      title={brand}
      data-testid="car-badge"
      data-brand={brand}
      sx={{
        width: size,
        height: size,
        objectFit: 'contain',
        flexShrink: 0,
        // The game draws these for a dark screen; this keeps them off the row's
        // text selection and drag handling.
        pointerEvents: 'none',
        userSelect: 'none',
      }}
    />
  );
};
