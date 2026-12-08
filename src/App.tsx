import { Landmark } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AgreementsView } from './components/AgreementsView';
import { AppShell } from './components/AppShell';
import { EconomicStatsView } from './components/EconomicStatsPanel';
import { LoansView } from './components/LoansView';
import { LobbyView } from './components/LobbyView';
import {
  NotificationSidebar,
  NotificationToastStack,
} from './components/NotificationSidebar';
import { TransactionHistoryView } from './components/TransactionHistoryView';
import { WorkspaceView } from './components/WorkspaceView';
import { useAppSelector } from './store';
import { socketClient } from './store/socketClient';
import type { RoomState } from './types/monopoly';

export default function App() {
  const roomCode = useAppSelector((s) => s.room.code);
  const playersCount = useAppSelector((s) => s.room.players.length);
  const activeView = useAppSelector((s) => s.ui.activeView);

  const [restoring, setRestoring] = useState(true);

  useEffect(() => {
    const saved = socketClient.loadSavedSession();
    const urlParams = new URLSearchParams(window.location.search);
    const urlRoom = urlParams.get('room')?.trim().toUpperCase();

    // If user explicitly opened a different room invite URL, show lobby join view instead of old room
    if (!saved || (urlRoom && urlRoom !== saved.code)) {
      setRestoring(false);
      return;
    }

    let cancelled = false;
    fetch(`/api/rooms/${encodeURIComponent(saved.code)}/reconnect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerId: saved.playerId,
        sessionToken: saved.sessionToken,
      }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('expired');
        return (await res.json()) as {
          room: RoomState;
          playerId: string;
          sessionToken: string;
        };
      })
      .then((data) => {
        if (cancelled) return;
        socketClient.connect(
          {
            code: data.room.code,
            playerId: data.playerId,
            sessionToken: data.sessionToken,
          },
          data.room
        );
      })
      .catch(() => {
        if (!cancelled) {
          socketClient.clearSavedSession();
        }
      })
      .finally(() => {
        if (!cancelled) setRestoring(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (restoring) {
    return (
      <div className="min-h-screen bg-[#F4F7F5] flex flex-col items-center justify-center p-6 text-center">
        <span className="w-12 h-12 rounded-2xl bg-[#0F5132] text-white inline-flex items-center justify-center mb-3">
          <Landmark size={24} />
        </span>
        <p className="font-display font-bold text-base text-slate-900">
          Reconnecting to your table...
        </p>
      </div>
    );
  }

  if (!roomCode || playersCount === 0) {
    return <LobbyView />;
  }

  const renderView = () => {
    switch (activeView) {
      case 'history':
        return <TransactionHistoryView />;
      case 'agreements':
        return <AgreementsView />;
      case 'loans':
        return <LoansView />;
      case 'economy':
        return <EconomicStatsView />;
      case 'workspace':
      default:
        return <WorkspaceView />;
    }
  };

  return (
    <>
      <AppShell>{renderView()}</AppShell>
      <NotificationSidebar />
      <NotificationToastStack />
    </>
  );
}
