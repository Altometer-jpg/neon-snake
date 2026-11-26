/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play,
  Pause,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Zap,
  Gamepad2,
} from 'lucide-react';
import {
  useGameStore,
  controlBridge,
  ControlDirection,
} from '../store/gameStore';
import { DIFFICULTIES, Difficulty } from '../shared/types';

const DIFFICULTY_LIST: Difficulty[] = ['easy', 'normal', 'hard'];

const DIFFICULTY_ACCENTS: Record<
  Difficulty,
  { active: string; text: string; glow: string }
> = {
  easy: {
    active: 'bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-[0_0_18px_rgba(0,240,255,0.35)]',
    text: 'text-cyan-400',
    glow: 'rgba(0, 240, 255, 0.35)',
  },
  normal: {
    active: 'bg-purple-500/25 border-purple-400 text-purple-100 shadow-[0_0_18px_rgba(168,85,247,0.4)]',
    text: 'text-purple-400',
    glow: 'rgba(168, 85, 247, 0.4)',
  },
  hard: {
    active: 'bg-pink-500/25 border-pink-400 text-pink-100 shadow-[0_0_18px_rgba(255,46,147,0.42)]',
    text: 'text-pink-400',
    glow: 'rgba(255, 46, 147, 0.42)',
  },
};

const DIR_ANGLES: Record<Exclude<ControlDirection, null>, number> = {
  right: 0,
  up: Math.PI / 2,
  left: Math.PI,
  down: -Math.PI / 2,
};

export function UI() {
  const {
    gameState,
    playerId,
    difficulty,
    gamePhase,
    isPaused,
    score,
    length,
    highScore,
    highScoresByDifficulty,
    isNewHighScore,
    deathReason,
    lastCollectTime,
    comboCount,
    soundEnabled,
    setDifficulty,
    startGame,
    restartGame,
    togglePause,
    toggleSound,
  } = useGameStore();

  const [isTouchOrNarrow, setIsTouchOrNarrow] = useState(false);
  const [showTouchPad, setShowTouchPad] = useState(false);
  const [activePadDir, setActivePadDir] = useState<ControlDirection>(null);
  const [isBoostPressed, setIsBoostPressed] = useState(false);

  useEffect(() => {
    const checkViewport = () => {
      const touchCapable =
        typeof window !== 'undefined' &&
        (window.innerWidth < 768 ||
          'ontouchstart' in window ||
          navigator.maxTouchPoints > 0);
      setIsTouchOrNarrow(touchCapable);
      setShowTouchPad((prev) => (window.innerWidth < 768 ? true : prev || touchCapable));
    };
    checkViewport();
    window.addEventListener('resize', checkViewport);
    return () => window.removeEventListener('resize', checkViewport);
  }, []);

  const handleDirectionDown = (dir: Exclude<ControlDirection, null>) => {
    controlBridge.targetAngle = DIR_ANGLES[dir];
    controlBridge.activeDirection = dir;
    setActivePadDir(dir);
  };

  const handleDirectionUp = (dir: Exclude<ControlDirection, null>) => {
    if (controlBridge.activeDirection === dir) {
      setActivePadDir(null);
    }
  };

  const handleBoostDown = () => {
    controlBridge.boost = true;
    setIsBoostPressed(true);
  };

  const handleBoostUp = () => {
    controlBridge.boost = false;
    setIsBoostPressed(false);
  };

  const currentDiff = DIFFICULTIES[difficulty];
  const isInRun = gamePhase === 'playing' || gamePhase === 'paused';

  return (
    <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-3 sm:p-5 z-10">
      {/* Top HUD Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 pointer-events-auto">
        {/* Brand + Mode Indicator */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex flex-col">
            <h1
              className="font-[family-name:var(--font-display)] text-lg sm:text-2xl font-black tracking-wider whitespace-nowrap shrink-0 bg-gradient-to-r from-cyan-300 via-purple-400 to-pink-400 bg-clip-text text-transparent"
              style={{ filter: 'drop-shadow(0 0 12px rgba(0, 240, 255, 0.35))' }}
            >
              NEON SNAKE
            </h1>
            <div className="flex items-center gap-2 text-[11px] sm:text-xs text-slate-400 font-medium">
              <span className={DIFFICULTY_ACCENTS[difficulty].text}>
                {currentDiff.label}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums font-mono text-slate-300">
                {currentDiff.speedTag}
              </span>
            </div>
          </div>
        </div>

        {/* Live Telemetry: Score, Best, Length */}
        <div className="flex items-center gap-4 sm:gap-7 bg-[#080814]/90 border border-cyan-500/25 rounded-xl px-3.5 py-2 shadow-[0_0_20px_rgba(0,240,255,0.12)]">
          <div className="flex flex-col">
            <span className="text-[10px] tracking-widest uppercase text-cyan-300/70 font-semibold">
              Score
            </span>
            <div
              key={lastCollectTime}
              className="font-mono tabular-nums text-base sm:text-xl font-bold text-cyan-300 leading-tight animate-score-pop"
              style={{ textShadow: '0 0 10px rgba(0, 240, 255, 0.5)' }}
            >
              {score.toLocaleString()}
              {comboCount > 1 && isInRun && (
                <span className="ml-1.5 text-[11px] text-pink-400 font-semibold">
                  ×{Math.min(comboCount, 9)}
                </span>
              )}
            </div>
          </div>

          <div className="h-7 w-px bg-purple-500/25" aria-hidden="true" />

          <div className="flex flex-col">
            <span className="text-[10px] tracking-widest uppercase text-purple-300/70 font-semibold">
              Best
            </span>
            <span className="font-mono tabular-nums text-base sm:text-xl font-bold text-purple-200 leading-tight">
              {highScore.toLocaleString()}
            </span>
          </div>

          {isInRun && (
            <>
              <div className="hidden sm:block h-7 w-px bg-purple-500/25" aria-hidden="true" />
              <div className="hidden sm:flex flex-col">
                <span className="text-[10px] tracking-widest uppercase text-pink-300/70 font-semibold">
                  Length
                </span>
                <span className="font-mono tabular-nums text-base sm:text-xl font-bold text-pink-300 leading-tight">
                  {length}
                </span>
              </div>
            </>
          )}
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 shrink-0">
          {isInRun && (
            <>
              <button
                type="button"
                onClick={togglePause}
                aria-label={isPaused ? 'Resume game' : 'Pause game'}
                className="min-h-[42px] px-3.5 sm:px-4 py-2 rounded-xl bg-[#0a0a18]/95 border border-cyan-400/40 hover:border-cyan-300 text-cyan-200 hover:text-white font-semibold text-xs sm:text-sm flex items-center gap-2 transition-all duration-150 shadow-[0_0_14px_rgba(0,240,255,0.18)] hover:shadow-[0_0_20px_rgba(0,240,255,0.35)] active:scale-95 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400"
              >
                {isPaused ? <Play size={16} /> : <Pause size={16} />}
                <span className="hidden sm:inline">{isPaused ? 'Resume' : 'Pause'}</span>
              </button>

              <button
                type="button"
                onClick={restartGame}
                aria-label="Restart game"
                className="min-h-[42px] px-3.5 sm:px-4 py-2 rounded-xl bg-[#0a0a18]/95 border border-pink-500/40 hover:border-pink-400 text-pink-200 hover:text-white font-semibold text-xs sm:text-sm flex items-center gap-2 transition-all duration-150 shadow-[0_0_14px_rgba(255,46,147,0.18)] hover:shadow-[0_0_20px_rgba(255,46,147,0.35)] active:scale-95 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-pink-400"
              >
                <RotateCcw size={16} />
                <span className="hidden sm:inline">Restart</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setShowTouchPad((v) => !v)}
            aria-label={showTouchPad ? 'Hide touch controls' : 'Show touch controls'}
            title={showTouchPad ? 'Hide Directional Pad' : 'Show Directional Pad'}
            className={`min-h-[42px] min-w-[42px] p-2.5 rounded-xl border transition-all duration-150 flex items-center justify-center cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-purple-400 ${
              showTouchPad
                ? 'bg-purple-500/25 border-purple-400 text-purple-200 shadow-[0_0_14px_rgba(168,85,247,0.3)]'
                : 'bg-[#0a0a18]/95 border-slate-700/80 text-slate-400 hover:text-slate-200 hover:border-purple-400/50'
            }`}
          >
            <Gamepad2 size={18} />
          </button>

          <button
            type="button"
            onClick={toggleSound}
            aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            title={soundEnabled ? 'Mute Sound' : 'Enable Sound'}
            className="min-h-[42px] min-w-[42px] p-2.5 rounded-xl bg-[#0a0a18]/95 border border-slate-700/80 hover:border-cyan-400/50 text-slate-300 hover:text-cyan-200 transition-all duration-150 flex items-center justify-center cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-cyan-400"
          >
            {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
        </div>
      </header>

      {/* Desktop Controls Hint & Arena Leaderboard */}
      {isInRun && (
        <div className="hidden lg:flex justify-between items-start pointer-events-none mt-2">
          <div className="bg-[#080814]/85 border border-purple-500/20 rounded-xl px-3.5 py-2 text-xs text-slate-300 flex items-center gap-3">
            <span>
              <strong className="text-cyan-300 font-mono">WASD / Arrows</strong> Steer
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span>
              <strong className="text-pink-300 font-mono">Space</strong> Boost
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span>
              <strong className="text-purple-300 font-mono">P</strong> Pause
            </span>
          </div>

          {gameState && gameState.leaderboard.length > 0 && (
            <aside className="w-60 bg-[#080814]/88 rounded-xl p-3.5 border border-purple-500/25 shadow-[0_0_24px_rgba(168,85,247,0.14)]">
              <div className="flex items-center gap-2 mb-2.5 text-xs font-bold tracking-wider uppercase text-purple-200">
                <Trophy size={14} className="text-cyan-400" />
                <span>Arena Standings</span>
              </div>
              <div className="flex flex-col gap-1.5">
                {gameState.leaderboard.slice(0, 6).map((entry, i) => {
                  const isSelf = entry.id === playerId;
                  return (
                    <div
                      key={entry.id}
                      className={`flex justify-between items-center text-xs py-0.5 ${
                        isSelf ? 'text-cyan-300 font-semibold' : 'text-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2 truncate">
                        <span className="font-mono tabular-nums text-slate-500 w-4">
                          {i + 1}.
                        </span>
                        <span
                          className="truncate max-w-[115px]"
                          style={{ color: isSelf ? '#00f0ff' : entry.color }}
                        >
                          {isSelf ? 'You' : entry.name}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-slate-200">
                        {entry.score.toLocaleString()}
                      </span>
                    </div>
                  );
                })}
              </div>
            </aside>
          )}
        </div>
      )}

      {/* Mobile / Touch Directional Controls */}
      {gamePhase === 'playing' && (showTouchPad || isTouchOrNarrow) && (
        <div className="mt-auto flex items-end justify-between w-full pb-2 sm:pb-3 pointer-events-none select-none">
          {/* 4-Way D-Pad */}
          <div
            className="pointer-events-auto grid grid-cols-3 grid-rows-3 gap-1.5 p-2 rounded-2xl bg-[#070712]/85 border border-cyan-500/30 shadow-[0_0_24px_rgba(0,240,255,0.18)] touch-none"
            aria-label="Directional controls"
          >
            <div />
            <button
              type="button"
              aria-label="Steer Up"
              onPointerDown={(e) => {
                e.preventDefault();
                handleDirectionDown('up');
              }}
              onPointerUp={() => handleDirectionUp('up')}
              onPointerCancel={() => handleDirectionUp('up')}
              onPointerLeave={() => handleDirectionUp('up')}
              className={`w-13 h-13 sm:w-14 sm:h-14 rounded-xl border flex items-center justify-center transition-all duration-100 touch-none cursor-pointer ${
                activePadDir === 'up'
                  ? 'bg-cyan-400/30 border-cyan-300 text-white shadow-[0_0_16px_rgba(0,240,255,0.6)] scale-95'
                  : 'bg-[#0e0e20] border-cyan-500/35 text-cyan-300 hover:border-cyan-400'
              }`}
            >
              <ChevronUp size={26} />
            </button>
            <div />

            <button
              type="button"
              aria-label="Steer Left"
              onPointerDown={(e) => {
                e.preventDefault();
                handleDirectionDown('left');
              }}
              onPointerUp={() => handleDirectionUp('left')}
              onPointerCancel={() => handleDirectionUp('left')}
              onPointerLeave={() => handleDirectionUp('left')}
              className={`w-13 h-13 sm:w-14 sm:h-14 rounded-xl border flex items-center justify-center transition-all duration-100 touch-none cursor-pointer ${
                activePadDir === 'left'
                  ? 'bg-cyan-400/30 border-cyan-300 text-white shadow-[0_0_16px_rgba(0,240,255,0.6)] scale-95'
                  : 'bg-[#0e0e20] border-cyan-500/35 text-cyan-300 hover:border-cyan-400'
              }`}
            >
              <ChevronLeft size={26} />
            </button>
            <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-xl bg-[#090916] border border-purple-500/20 flex items-center justify-center">
              <div className="w-2.5 h-2.5 rounded-full bg-purple-400/50" />
            </div>
            <button
              type="button"
              aria-label="Steer Right"
              onPointerDown={(e) => {
                e.preventDefault();
                handleDirectionDown('right');
              }}
              onPointerUp={() => handleDirectionUp('right')}
              onPointerCancel={() => handleDirectionUp('right')}
              onPointerLeave={() => handleDirectionUp('right')}
              className={`w-13 h-13 sm:w-14 sm:h-14 rounded-xl border flex items-center justify-center transition-all duration-100 touch-none cursor-pointer ${
                activePadDir === 'right'
                  ? 'bg-cyan-400/30 border-cyan-300 text-white shadow-[0_0_16px_rgba(0,240,255,0.6)] scale-95'
                  : 'bg-[#0e0e20] border-cyan-500/35 text-cyan-300 hover:border-cyan-400'
              }`}
            >
              <ChevronRight size={26} />
            </button>

            <div />
            <button
              type="button"
              aria-label="Steer Down"
              onPointerDown={(e) => {
                e.preventDefault();
                handleDirectionDown('down');
              }}
              onPointerUp={() => handleDirectionUp('down')}
              onPointerCancel={() => handleDirectionUp('down')}
              onPointerLeave={() => handleDirectionUp('down')}
              className={`w-13 h-13 sm:w-14 sm:h-14 rounded-xl border flex items-center justify-center transition-all duration-100 touch-none cursor-pointer ${
                activePadDir === 'down'
                  ? 'bg-cyan-400/30 border-cyan-300 text-white shadow-[0_0_16px_rgba(0,240,255,0.6)] scale-95'
                  : 'bg-[#0e0e20] border-cyan-500/35 text-cyan-300 hover:border-cyan-400'
              }`}
            >
              <ChevronDown size={26} />
            </button>
            <div />
          </div>

          {/* Boost Action Pad */}
          <button
            type="button"
            aria-label="Boost speed"
            onPointerDown={(e) => {
              e.preventDefault();
              handleBoostDown();
            }}
            onPointerUp={handleBoostUp}
            onPointerCancel={handleBoostUp}
            onPointerLeave={handleBoostUp}
            className={`pointer-events-auto w-20 h-20 sm:w-22 sm:h-22 rounded-2xl border flex flex-col items-center justify-center gap-1 font-[family-name:var(--font-display)] text-xs font-bold tracking-wider transition-all duration-100 touch-none cursor-pointer ${
              isBoostPressed
                ? 'bg-pink-500/35 border-pink-300 text-white shadow-[0_0_26px_rgba(255,46,147,0.7)] scale-95'
                : 'bg-[#0e0a1a]/90 border-pink-500/45 text-pink-300 shadow-[0_0_18px_rgba(255,46,147,0.28)]'
            }`}
          >
            <Zap size={24} />
            <span>BOOST</span>
          </button>
        </div>
      )}

      {/* Modal Overlays: Menu, Pause, Game Over */}
      <AnimatePresence>
        {(gamePhase === 'menu' || gamePhase === 'paused' || gamePhase === 'gameover') && (
          <motion.div
            key={gamePhase}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 flex items-center justify-center p-4 pointer-events-auto bg-[#030308]/80 z-30"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-md rounded-2xl bg-[#080814] border border-purple-500/35 p-6 sm:p-8 shadow-[0_0_50px_rgba(168,85,247,0.22),0_0_24px_rgba(0,240,255,0.12)] flex flex-col gap-6"
            >
              {/* Header */}
              <div className="text-center flex flex-col items-center gap-2">
                {gamePhase === 'menu' && (
                  <>
                    <h2
                      className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-black tracking-wider bg-gradient-to-r from-cyan-300 via-purple-400 to-pink-400 bg-clip-text text-transparent"
                      style={{ filter: 'drop-shadow(0 0 16px rgba(0, 240, 255, 0.4))' }}
                    >
                      NEON SNAKE
                    </h2>
                    <p className="text-sm text-slate-300 max-w-xs">
                      Harvest glowing energy orbs, outmaneuver rival serpents, and stay inside the laser grid.
                    </p>
                  </>
                )}

                {gamePhase === 'paused' && (
                  <>
                    <h2
                      className="font-[family-name:var(--font-display)] text-3xl font-black tracking-wider text-cyan-300"
                      style={{ textShadow: '0 0 18px rgba(0, 240, 255, 0.45)' }}
                    >
                      PAUSED
                    </h2>
                    <p className="text-sm text-slate-400">
                      Take a breather or switch speed mode before resuming.
                    </p>
                  </>
                )}

                {gamePhase === 'gameover' && (
                  <>
                    <h2
                      className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-black tracking-wider text-pink-400"
                      style={{ textShadow: '0 0 20px rgba(255, 46, 147, 0.5)' }}
                    >
                      GAME OVER
                    </h2>
                    <p className="text-sm text-slate-300">
                      {deathReason === 'wall'
                        ? 'Struck the perimeter laser barrier.'
                        : 'Collided with a rival neon serpent.'}
                    </p>
                  </>
                )}
              </div>

              {/* Score Summary Strip */}
              <div className="flex items-center justify-around py-3 border-y border-purple-500/20">
                {gamePhase !== 'menu' && (
                  <div className="flex flex-col items-center">
                    <span className="text-[11px] uppercase tracking-widest text-slate-400 font-semibold">
                      Score
                    </span>
                    <span className="font-mono tabular-nums text-2xl font-bold text-cyan-300">
                      {score.toLocaleString()}
                    </span>
                  </div>
                )}

                <div className="flex flex-col items-center">
                  <span className="text-[11px] uppercase tracking-widest text-slate-400 font-semibold">
                    {gamePhase === 'gameover' && isNewHighScore ? 'New High Score' : 'Best Overall'}
                  </span>
                  <span
                    className={`font-mono tabular-nums text-2xl font-bold ${
                      isNewHighScore && gamePhase === 'gameover'
                        ? 'text-pink-400'
                        : 'text-purple-200'
                    }`}
                  >
                    {highScore.toLocaleString()}
                  </span>
                </div>

                <div className="flex flex-col items-center">
                  <span className="text-[11px] uppercase tracking-widest text-slate-400 font-semibold">
                    {currentDiff.label} Best
                  </span>
                  <span className="font-mono tabular-nums text-2xl font-bold text-slate-200">
                    {(highScoresByDifficulty[difficulty] || 0).toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Difficulty Mode Selector */}
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="font-semibold uppercase tracking-wider">Difficulty</span>
                  <span className="text-slate-300">{currentDiff.description}</span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {DIFFICULTY_LIST.map((mode) => {
                    const cfg = DIFFICULTIES[mode];
                    const selected = difficulty === mode;
                    const accent = DIFFICULTY_ACCENTS[mode];
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setDifficulty(mode)}
                        className={`py-2.5 px-3 rounded-xl border text-center transition-all duration-150 cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-cyan-400 ${
                          selected
                            ? accent.active
                            : 'bg-[#0d0d1c] border-slate-800 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                        }`}
                      >
                        <div className="font-[family-name:var(--font-display)] text-sm font-bold tracking-wide whitespace-nowrap">
                          {cfg.label}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums opacity-80 mt-0.5 whitespace-nowrap">
                          {cfg.speedTag}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Primary & Secondary Action Buttons */}
              <div className="flex flex-col gap-2.5">
                {gamePhase === 'paused' ? (
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={togglePause}
                      className="py-3.5 px-5 rounded-xl bg-gradient-to-r from-cyan-400 to-purple-500 text-slate-950 font-[family-name:var(--font-display)] font-extrabold text-sm tracking-wider uppercase shadow-[0_0_24px_rgba(0,240,255,0.4)] hover:brightness-110 transition-all duration-150 active:scale-95 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <Play size={16} />
                      <span>Resume</span>
                    </button>
                    <button
                      type="button"
                      onClick={restartGame}
                      className="py-3.5 px-5 rounded-xl bg-[#111126] border border-pink-500/50 text-pink-200 hover:text-white hover:border-pink-400 font-[family-name:var(--font-display)] font-bold text-sm tracking-wider uppercase shadow-[0_0_16px_rgba(255,46,147,0.2)] transition-all duration-150 active:scale-95 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw size={16} />
                      <span>Restart</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => startGame(difficulty)}
                    className="w-full py-4 px-6 rounded-xl bg-gradient-to-r from-cyan-400 via-purple-500 to-pink-500 text-slate-950 font-[family-name:var(--font-display)] font-black text-base tracking-widest uppercase shadow-[0_0_28px_rgba(0,240,255,0.38),0_0_28px_rgba(255,46,147,0.26)] hover:brightness-110 transition-all duration-150 active:scale-95 flex items-center justify-center gap-2.5 cursor-pointer whitespace-nowrap"
                  >
                    {gamePhase === 'gameover' ? (
                      <>
                        <RotateCcw size={18} />
                        <span>Play Again</span>
                      </>
                    ) : (
                      <>
                        <Play size={18} />
                        <span>Start Game</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* Concise Controls Reference */}
              <div className="text-center text-xs text-slate-400 flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
                <span>Steer: WASD / Arrows or Touch Pad</span>
                <span aria-hidden="true">·</span>
                <span>Boost: Space</span>
                <span aria-hidden="true">·</span>
                <span>Pause: P / Esc</span>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
