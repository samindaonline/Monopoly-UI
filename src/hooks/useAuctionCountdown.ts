import { useEffect, useState } from 'react';
import { roomService } from '../firebase/roomService';
import type { PropertyAuction } from '../types/monopoly';

/**
 * Tracks live remaining seconds for an active auction in an isolated leaf component
 * so periodic timer ticks do not re-render parent layouts or board grids.
 */
export function useAuctionCountdown(
  activeAuction: PropertyAuction | null | undefined
): number {
  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    activeAuction
      ? Math.max(
          0,
          Math.ceil(
            roomService.getAuctionRemainingMs(activeAuction, roomService.getSyncedNowMs()) / 1000
          )
        )
      : 0
  );

  useEffect(() => {
    if (!activeAuction) {
      setSecondsLeft(0);
      return;
    }

    let lastSec = -1;
    const tick = (force = false) => {
      const nextNow = roomService.getSyncedNowMs();
      const nextSec = Math.max(
        0,
        Math.ceil(roomService.getAuctionRemainingMs(activeAuction, nextNow) / 1000)
      );
      if (force || nextSec !== lastSec) {
        lastSec = nextSec;
        setSecondsLeft(nextSec);
      }
    };

    tick(true);
    const id = window.setInterval(() => tick(false), 250);
    return () => window.clearInterval(id);
  }, [activeAuction?.auctionId, activeAuction?.endsAt]);

  return secondsLeft;
}
