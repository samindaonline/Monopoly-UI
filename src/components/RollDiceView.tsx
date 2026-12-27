import { CheckCircle2, Clock, Dices, ShieldCheck, SkipForward, Sparkles, UserCheck } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { roomService } from '../firebase/roomService';
import { useAppDispatch, useAppSelector } from '../store';
import { setActiveView } from '../store/slices/uiSlice';
import type { Player } from '../types/monopoly';
import { formatTimeShort } from '../utils/format';
import { playDiceRoll } from '../utils/soundEffects';
import { SingleDie3D } from './DicePair';
import { PlayerAvatar } from './PlayerAvatar';

export function RollDiceView() {
  const dispatch = useAppDispatch();
  const room = useAppSelector((s) => s.room);
  const dice = room.standaloneDice;
  const currentPlayer = room.players.find((p) => p.id === room.currentPlayerId) || null;
  const isBanker = Boolean(currentPlayer?.isBanker);

  const [localRolling, setLocalRolling] = useState(false);
  const [endingRoll, setEndingRoll] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [raceNotice, setRaceNotice] = useState<string | null>(null);

  const prevSeqRef = useRef<number>(dice?.rollSeq ?? 0);
  const hasMountedRef = useRef(false);

  // Build effective ordered queue only when Banker enabled a custom roll order
  const effectiveOrder = useMemo(() => {
    if (!room.diceOrderEnabled || room.diceTurnOrder.length === 0) return [];
    const memberIds = room.players.map((p) => p.id);
    const list: string[] = [];
    for (const id of room.diceTurnOrder) {
      if (memberIds.includes(id) && !list.includes(id)) list.push(id);
    }
    for (const id of memberIds) {
      if (!list.includes(id)) list.push(id);
    }
    return list;
  }, [room.diceOrderEnabled, room.diceTurnOrder, room.players]);

  const turnPhase = dice?.turnPhase === 'ready_to_end' ? 'ready_to_end' : 'awaiting_roll';
  const orderActive = effectiveOrder.length > 0;
  const activeRollerId =
    turnPhase === 'ready_to_end' && dice?.rolledById
      ? dice.rolledById
      : orderActive
        ? dice?.nextTurnPlayerId && effectiveOrder.includes(dice.nextTurnPlayerId)
          ? dice.nextTurnPlayerId
          : effectiveOrder[0]
        : null;

  const playerMap = useMemo(() => {
    const map = new Map<string, Player>();
    for (const p of room.players) map.set(p.id, p);
    return map;
  }, [room.players]);

  const activeRoller = activeRollerId ? playerMap.get(activeRollerId) || null : null;
  const isMyTurn = !orderActive || (Boolean(currentPlayer) && activeRollerId === currentPlayer?.id);

  const diceSeq = dice?.rollSeq ?? 0;
  const diceRolledById = dice?.rolledById ?? '';

  // Play dice sound when another player commits a new roll (skip initial mount replay)
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      prevSeqRef.current = diceSeq;
      return;
    }
    if (diceSeq > prevSeqRef.current) {
      prevSeqRef.current = diceSeq;
      if (diceRolledById && diceRolledById !== room.currentPlayerId) {
        playDiceRoll();
      }
      setRaceNotice(null);
    }
  }, [diceSeq, diceRolledById, room.currentPlayerId]);

  useEffect(() => {
    if (!raceNotice) return;
    const timer = window.setTimeout(() => setRaceNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [raceNotice]);

  const die1 = dice?.die1 ?? 1;
  const die2 = dice?.die2 ?? 1;
  const hasRoll = Boolean(dice && dice.rollSeq > 0);
  const rollerPlayer = dice ? playerMap.get(dice.rolledById) || null : null;
  const isMyRoll = Boolean(dice && currentPlayer && dice.rolledById === currentPlayer.id);
  const awaitingEnd = hasRoll && turnPhase === 'ready_to_end';

  const canRoll =
    !localRolling &&
    !endingRoll &&
    turnPhase === 'awaiting_roll' &&
    isMyTurn &&
    room.diceEnabled &&
    !room.boardEnabled;

  const canEndRoll =
    awaitingEnd && !endingRoll && !localRolling && (isMyRoll || isBanker) && room.diceEnabled && !room.boardEnabled;

  const handleRoll = async () => {
    if (!canRoll) return;
    setRaceNotice(null);
    setLocalRolling(true);
    playDiceRoll();
    try {
      const res = await roomService.rollStandaloneDice(dice?.rollSeq ?? 0);
      if (res.contested && res.winnerName) {
        setRaceNotice(
          `${res.winnerName} is currently on their roll — wait for them to click End Roll.`
        );
      }
    } finally {
      setLocalRolling(false);
    }
  };

  const handleEndRoll = async () => {
    if (!canEndRoll) return;
    setRaceNotice(null);
    setEndingRoll(true);
    try {
      await roomService.endStandaloneDiceRoll();
    } finally {
      setEndingRoll(false);
    }
  };

  const handleSkipTurn = async () => {
    if (!isBanker || skipping || !orderActive || !hasRoll) return;
    setSkipping(true);
    try {
      await roomService.skipStandaloneDiceTurn();
    } finally {
      setSkipping(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <span className="w-11 h-11 rounded-xl bg-orange-600 text-white inline-flex items-center justify-center shrink-0">
            <Dices size={21} />
          </span>
          <div className="min-w-0">
            <h1 className="font-display font-bold text-lg sm:text-xl text-slate-900 dark:text-slate-100 truncate">
              Shared 3D Dice Roller
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {awaitingEnd && dice
                ? `${dice.rolledByName} rolled ${dice.total} — waiting to click End Roll.`
                : orderActive
                  ? `Ordered turns active · Now rolling: ${activeRoller?.name || 'Next player'}`
                  : 'Free Roll mode — any player can roll, then click End Roll when done.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {isBanker && (
            <button
              type="button"
              onClick={() => dispatch(setActiveView('settings'))}
              className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline whitespace-nowrap"
            >
              {orderActive ? 'Edit order' : 'Set roll order'}
            </button>
          )}
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <ShieldCheck size={15} className="shrink-0" />
            <span>Atomic lock</span>
          </div>
        </div>
      </section>

      {/* Optional Ordered Turn Queue Strip */}
      {orderActive && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-subtle-x py-0.5 min-w-0">
            {effectiveOrder.map((pid, idx) => {
              const p = playerMap.get(pid);
              if (!p) return null;
              const isActive = pid === activeRollerId;
              return (
                <div
                  key={pid}
                  className={`inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 shrink-0 transition-colors ${
                    isActive
                      ? 'border-orange-400 dark:border-orange-600 bg-orange-50 dark:bg-orange-950/45'
                      : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 opacity-75'
                  }`}
                >
                  <span
                    className={`font-mono text-[10px] font-bold tabular-nums ${
                      isActive
                        ? 'text-orange-600 dark:text-orange-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  <PlayerAvatar
                    name={p.name}
                    color={p.color}
                    photoUrl={p.photoUrl}
                    size="sm"
                  />
                  <span
                    className={`text-xs font-semibold whitespace-nowrap ${
                      isActive
                        ? 'text-slate-900 dark:text-slate-100'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {p.name}
                  </span>
                </div>
              );
            })}
          </div>

          {isBanker && hasRoll && (
            <button
              type="button"
              disabled={skipping}
              onClick={handleSkipTurn}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 shrink-0 transition-colors disabled:opacity-50"
            >
              <SkipForward size={13} />
              <span className="hidden sm:inline">Skip</span>
            </button>
          )}
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Main Felt 3D Dice Tray */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-5">
          {/* Who rolled banner */}
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            {hasRoll && dice ? (
              <div className="flex items-center gap-3 min-w-0">
                <PlayerAvatar
                  name={dice.rolledByName}
                  color={rollerPlayer?.color || dice.rolledByColor}
                  photoUrl={rollerPlayer?.photoUrl}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {isMyRoll ? 'You rolled' : 'Current roll by'}
                  </p>
                  <p className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5">
                    <span>{dice.rolledByName}</span>
                    {isMyRoll && (
                      <UserCheck
                        size={14}
                        className="text-emerald-600 dark:text-emerald-400 shrink-0"
                      />
                    )}
                  </p>
                </div>
              </div>
            ) : (
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Waiting for first roll
                </p>
                <p className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                  {orderActive
                    ? `${activeRoller?.name || 'First player'} starts`
                    : 'No dice rolled yet'}
                </p>
              </div>
            )}

            {hasRoll && dice && (
              <div className="text-right shrink-0">
                <p className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                  Roll #{dice.rollSeq}
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums flex items-center justify-end gap-1">
                  <Clock size={11} />
                  {formatTimeShort(dice.rolledAt)}
                </p>
              </div>
            )}
          </div>

          {/* Tactile Emerald Felt Tray with 3D Cube Dice */}
          <div className="relative rounded-2xl border-4 border-[#5a3b24] dark:border-[#3e2919] bg-gradient-to-br from-[#1b5e3f] via-[#154c33] to-[#0d3322] shadow-[inset_0_8px_28px_rgba(0,0,0,0.45),0_12px_28px_-12px_rgba(15,23,42,0.35)] px-4 py-10 sm:py-12 flex flex-col items-center justify-center gap-5 overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-2.5 rounded-xl border border-amber-200/20"
            />

            <div className="relative z-10 flex items-center justify-center gap-8 sm:gap-12">
              <SingleDie3D
                value={die1}
                rolling={localRolling}
                rollTrigger={dice?.rollSeq ?? 0}
                delay={0}
                size="lg"
                spinOffset={0}
              />
              <SingleDie3D
                value={die2}
                rolling={localRolling}
                rollTrigger={dice?.rollSeq ?? 0}
                delay={0.09}
                size="lg"
                spinOffset={1}
              />
            </div>

            <div className="relative z-10 text-center space-y-1">
              <div className="flex flex-wrap items-center justify-center gap-2 font-num tabular-nums">
                <span className="text-3xl sm:text-4xl font-extrabold text-white drop-shadow-sm">
                  {localRolling ? '...' : hasRoll ? die1 + die2 : '—'}
                </span>
                {!localRolling && hasRoll && (
                  <span className="text-sm font-semibold text-emerald-100/85">
                    ({die1} + {die2})
                  </span>
                )}
              </div>
              {!localRolling && hasRoll && dice?.isDoubles && (
                <p className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <Sparkles size={13} />
                  Doubles!
                </p>
              )}
              {localRolling && (
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-100/80">
                  Tumbling 3D dice...
                </p>
              )}
            </div>
          </div>

          {raceNotice && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-200"
            >
              {raceNotice}
            </motion.div>
          )}

          {/* Primary Roll / End Roll Action */}
          <div className="flex flex-col items-center gap-2.5">
            {awaitingEnd && dice ? (
              isMyRoll ? (
                <motion.button
                  whileTap={canEndRoll ? { scale: 0.97 } : undefined}
                  type="button"
                  disabled={!canEndRoll}
                  onClick={handleEndRoll}
                  className="w-full sm:w-auto sm:min-w-[240px] min-h-[50px] px-7 py-3 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 text-white font-display font-bold text-base tracking-wide inline-flex items-center justify-center gap-2.5 shadow-sm transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <CheckCircle2 size={20} />
                  {endingRoll ? 'ENDING...' : 'END ROLL'}
                </motion.button>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-2.5 w-full">
                  <button
                    type="button"
                    disabled
                    className="w-full sm:w-auto sm:min-w-[240px] min-h-[50px] px-6 py-3 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-display font-bold text-sm sm:text-base inline-flex items-center justify-center gap-2 cursor-not-allowed"
                  >
                    <Dices size={18} />
                    {`Waiting for ${dice.rolledByName} to end roll`}
                  </button>
                  {isBanker && (
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      type="button"
                      disabled={!canEndRoll}
                      onClick={handleEndRoll}
                      className="min-h-[50px] px-5 py-3 rounded-xl border border-orange-300 dark:border-orange-700 bg-orange-50 dark:bg-orange-950/45 hover:bg-orange-100 dark:hover:bg-orange-950/75 text-orange-700 dark:text-orange-300 font-display font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                    >
                      <CheckCircle2 size={17} />
                      {endingRoll ? 'Ending...' : 'End Roll'}
                    </motion.button>
                  )}
                </div>
              )
            ) : (
              <motion.button
                whileTap={canRoll ? { scale: 0.97 } : undefined}
                type="button"
                disabled={!canRoll}
                onClick={handleRoll}
                className="w-full sm:w-auto sm:min-w-[240px] min-h-[50px] px-7 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-400 text-white font-display font-bold text-base tracking-wide inline-flex items-center justify-center gap-2.5 shadow-sm transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <Dices size={20} className={localRolling ? 'animate-spin' : ''} />
                {localRolling
                  ? 'ROLLING...'
                  : !isMyTurn && activeRoller
                    ? `Waiting for ${activeRoller.name}`
                    : 'ROLL 3D DICE'}
              </motion.button>
            )}
            <p className="text-[11px] text-slate-400 dark:text-slate-500 text-center">
              {awaitingEnd
                ? isMyRoll
                  ? orderActive
                    ? 'Click End Roll to pass the dice to the next player in order.'
                    : 'Click End Roll to unlock the dice tray for the next player.'
                  : 'The dice stay locked on this result until the player clicks End Roll.'
                : orderActive
                  ? 'After rolling, click End Roll to advance the turn order.'
                  : 'Only one player can hold the roll at a time until they click End Roll.'}
            </p>
          </div>
        </section>

        {/* Recent Roll History */}
        <aside className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
              Recent Rolls
            </h2>
            <span className="font-mono text-xs text-slate-400 dark:text-slate-500 tabular-nums">
              {dice?.recentRolls?.length ?? 0} / 10
            </span>
          </div>

          {dice && dice.recentRolls && dice.recentRolls.length > 0 ? (
            <ul className="space-y-2 max-h-[420px] overflow-y-auto pr-1 scrollbar-thin-clean">
              {dice.recentRolls.map((entry, idx) => {
                const entryPlayer = playerMap.get(entry.rolledById) || null;
                const isLatest = idx === 0;
                return (
                  <motion.li
                    key={`${entry.rollSeq}-${entry.rolledById}`}
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                    className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-3 ${
                      isLatest
                        ? 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/35'
                        : 'border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlayerAvatar
                        name={entry.rolledByName}
                        color={entryPlayer?.color || entry.rolledByColor}
                        photoUrl={entryPlayer?.photoUrl}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {entry.rolledByName}
                        </p>
                        <p className="font-mono text-[10px] text-slate-400 dark:text-slate-500 tabular-nums">
                          #{entry.rollSeq} · {formatTimeShort(entry.rolledAt)}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0 font-num tabular-nums">
                      <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 leading-none">
                        {entry.total}
                      </p>
                      <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                        {entry.die1} + {entry.die2}
                        {entry.isDoubles ? (
                          <span className="ml-1 font-bold text-amber-600 dark:text-amber-400">
                            DBL
                          </span>
                        ) : null}
                      </p>
                    </div>
                  </motion.li>
                );
              })}
            </ul>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center">
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Roll history will appear here live as players take turns.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
