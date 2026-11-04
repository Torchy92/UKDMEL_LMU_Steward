import { Box, Button, Paper, Stack, Typography } from '@mui/material';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { PopOutId } from '@constants';
import { usePopOut } from '../../providers/PopOutContext';

/**
 * Put on a card's header row to make it the double-click target for popping the
 * card out: `data-popout-handle=""` and `title={POPOUT_HANDLE_HINT}`, written out
 * on the element. The wrapper looks for the attribute with `closest`, so the
 * card's own markup does not have to know anything about windows.
 *
 * Only the header, not the whole card: the body is full of things that already
 * mean something when clicked — a table row focuses a car, a map marker focuses a
 * car — and a double-click there must not also throw the card across the screen.
 */
export const POPOUT_HANDLE_ATTRIBUTE = 'data-popout-handle';

/** The hint every handle carries. A native title, so the cards need no wiring. */
export const POPOUT_HANDLE_HINT = 'Double-click to open in its own window';

interface PopOutCardProps {
  id: PopOutId;
  /** What the card is called, for the window's title bar and the placeholder. */
  title: string;
  children: React.ReactNode;
}

/**
 * A live card that can leave the page.
 *
 * Double-click its header and it opens in a window of its own; the card is
 * replaced here by a placeholder saying so, and snaps back when that window is
 * closed — by its close button, by "Bring back", or by the app quitting.
 *
 * In a pop-out's own window it is transparent: the module is the whole page, and
 * offering to pop it out again from there would be offering a window inside a
 * window.
 */
export const PopOutCard: React.FC<PopOutCardProps> = ({
  id,
  title,
  children,
}) => {
  const { isPopOutWindow, openIds, open, close } = usePopOut();

  if (isPopOutWindow) {
    return children;
  }

  if (openIds.has(id)) {
    return (
      <Paper
        variant="outlined"
        component="section"
        aria-label={`${title} is open in its own window`}
        sx={{
          borderColor: 'divider',
          borderRadius: 2,
          borderStyle: 'dashed',
          height: '100%',
          minHeight: 120,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          p: 2,
        }}
      >
        <Stack alignItems="center" spacing={1} textAlign="center">
          <OpenInNewIcon sx={{ color: 'text.secondary' }} />
          <Typography variant="subtitle2" fontWeight={700}>
            {title}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Open in its own window. Close that window to bring it back.
          </Typography>
          <Button size="small" onClick={() => close(id)}>
            Bring back
          </Button>
        </Stack>
      </Paper>
    );
  }

  return (
    <Box
      sx={{ height: '100%', minHeight: 0 }}
      onDoubleClick={(event) => {
        const target = event.target as HTMLElement | null;
        if (target?.closest(`[${POPOUT_HANDLE_ATTRIBUTE}]`)) {
          open(id, title);
        }
      }}
    >
      {children}
    </Box>
  );
};
