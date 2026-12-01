import { useMemo, useRef } from 'react';
import { useLiveIncidentContext } from '../../hooks/useLiveIncidentContext';
import { useLiveSession } from '../../providers/LiveSessionContext';
import { IncidentReplayDialog } from './IncidentReplayDialog';
import { LiveIncident, LiveIncidentTrace } from './liveFixtures';

/**
 * The incident 3D replay, wired to the live session: it opens on whichever
 * incident the session says is being replayed — from the dossier's button, or
 * from Rewatch — fetches that incident's captured window, and draws it over the
 * circuit. Mounted once, by the live shell, so every place that can open it
 * shares the one dialog.
 */
export const LiveIncidentReplay: React.FC = () => {
  const {
    replayIncidentId,
    incidents,
    trackMap,
    isReviewingRecord,
    onCloseReplay,
    onRewatchIncident,
  } = useLiveSession();

  const requested = incidents.find((entry) => entry.id === replayIncidentId);

  // The dialog fades out after it is closed. Keeping the last incident through
  // that fade stops its content flashing "no captured window" on the way out.
  const lastShown = useRef<LiveIncident | undefined>(undefined);
  if (requested) {
    lastShown.current = requested;
  }
  const incident = requested ?? lastShown.current;

  const { context, isLoading } = useLiveIncidentContext(
    requested?.hasTrace && !requested.traces?.length ? requested.id : undefined,
  );

  const traces = useMemo<LiveIncidentTrace[] | undefined>(() => {
    if (incident?.traces?.length) {
      return incident.traces;
    }
    if (!incident || !context) {
      return undefined;
    }
    return context.cars.map((car) => {
      const party = incident.drivers.find(
        (driver) => driver.slotId === car.slotId,
      );
      return {
        steamId: party?.steamId ?? `slot-${car.slotId}`,
        displayName: party?.displayName ?? `Car ${car.slotId}`,
        frames: car.frames,
      };
    });
  }, [context, incident]);

  const track = useMemo(
    () => trackMap.points.map(({ x, y, z }) => ({ x, y, z })),
    [trackMap.points],
  );

  return (
    <IncidentReplayDialog
      open={requested !== undefined}
      incident={incident}
      traces={traces}
      loading={isLoading}
      track={track}
      onClose={onCloseReplay}
      onRewatch={
        incident && !isReviewingRecord
          ? () => onRewatchIncident(incident.id)
          : undefined
      }
    />
  );
};
