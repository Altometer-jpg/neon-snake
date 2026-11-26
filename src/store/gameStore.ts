/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { create } from 'zustand';
import { io, Socket } from 'socket.io-client';
import { Difficulty, GameState, INITIAL_LENGTH } from '../shared/types';
import { soundFX } from '../utils/sound';

const HIGH_SCORE_KEY = 'neon_snake_high_score';
const HIGH_SCORES_BY_DIFF_KEY = 'neon_snake_high_scores_by_diff';
const DIFFICULTY_KEY = 'neon_snake_difficulty';

export type GamePhase = 'menu' | 'playing' | 'paused' | 'gameover';
export type DeathReason = 'wall' | 'collision' | null;
export type ControlDirection = 'up' | 'down' | 'left' | 'right' | null;

export interface OrbCollectEffect {
  id: string;
  x: number;
  y: number;
  color: string;
  isHyper: boolean;
  createdAt: number;
}

// High-frequency mutable bridge for 60fps Three.js loop without React re-render overhead
export const globalGameState: { current: GameState | null } = { current: null };

export const controlBridge: {
  targetAngle: number | null;
  activeDirection: ControlDirection;
  boost: boolean;
  pendingEffects: OrbCollectEffect[];
  eatPulseTrigger: number;
} = {
  targetAngle: null,
  activeDirection: null,
  boost: false,
  pendingEffects: [],
  eatPulseTrigger: 0,
};

function readStoredDifficulty(): Difficulty {
  try {
    const raw = localStorage.getItem(DIFFICULTY_KEY);
    if (raw === 'easy' || raw === 'normal' || raw === 'hard') return raw;
  } catch {}
  return 'normal';
}

function readStoredHighScore(): number {
  try {
    const raw = Number(localStorage.getItem(HIGH_SCORE_KEY));
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  } catch {
    return 0;
  }
}

function readStoredHighScoresByDiff(): Record<Difficulty, number> {
  const defaults: Record<Difficulty, number> = { easy: 0, normal: 0, hard: 0 };
  try {
    const raw = localStorage.getItem(HIGH_SCORES_BY_DIFF_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      easy: Number.isFinite(parsed?.easy) ? Math.max(0, Math.floor(parsed.easy)) : 0,
      normal: Number.isFinite(parsed?.normal) ? Math.max(0, Math.floor(parsed.normal)) : 0,
      hard: Number.isFinite(parsed?.hard) ? Math.max(0, Math.floor(parsed.hard)) : 0,
    };
  } catch {
    return defaults;
  }
}

interface GameStore {
  socket: Socket | null;
  connected: boolean;
  gameState: GameState | null;
  playerId: string | null;
  difficulty: Difficulty;
  gamePhase: GamePhase;
  isPaused: boolean;
  score: number;
  length: number;
  highScore: number;
  highScoresByDifficulty: Record<Difficulty, number>;
  isNewHighScore: boolean;
  deathReason: DeathReason;
  lastCollectTime: number;
  comboCount: number;
  soundEnabled: boolean;
  runNonce: number;
  initNonce: number;

  connect: () => void;
  setDifficulty: (diff: Difficulty) => void;
  startGame: (overrideDifficulty?: Difficulty) => void;
  restartGame: () => void;
  togglePause: () => void;
  setPaused: (paused: boolean) => void;
  recordScore: (newScore: number, newLength: number, isHyper?: boolean) => void;
  triggerGameOver: (reason: DeathReason, finalScore: number) => void;
  toggleSound: () => void;
  sendPlayerState: (data: any) => void;
  sendCollectOrb: (orbId: string) => void;
}

let lastUiUpdate = 0;

export const useGameStore = create<GameStore>((set, get) => ({
  socket: null,
  connected: false,
  gameState: null,
  playerId: null,
  difficulty: readStoredDifficulty(),
  gamePhase: 'menu',
  isPaused: false,
  score: 0,
  length: INITIAL_LENGTH,
  highScore: readStoredHighScore(),
  highScoresByDifficulty: readStoredHighScoresByDiff(),
  isNewHighScore: false,
  deathReason: null,
  lastCollectTime: 0,
  comboCount: 0,
  soundEnabled: true,
  runNonce: 0,
  initNonce: 0,

  connect: () => {
    if (get().socket) return;

    const socket = io({ transports: ['websocket'] });

    socket.on('connect_error', (err) => {
      console.warn('Socket connection warning:', err.message);
    });

    socket.on('connect', () => {
      set({ connected: true });
    });

    socket.on('disconnect', () => {
      set({ connected: false });
    });

    socket.on('init', (id: string) => {
      set((state) => ({ playerId: id, initNonce: state.initNonce + 1 }));
    });

    socket.on('state', (state: GameState) => {
      globalGameState.current = state;
      const now = Date.now();
      if (now - lastUiUpdate > 100) {
        set({ gameState: state });
        lastUiUpdate = now;
      }
    });

    set({ socket });
  },

  setDifficulty: (diff) => {
    soundFX.playClick();
    try {
      localStorage.setItem(DIFFICULTY_KEY, diff);
    } catch {}
    set({ difficulty: diff });
  },

  startGame: (overrideDifficulty) => {
    soundFX.playClick();
    const diff = overrideDifficulty ?? get().difficulty;
    if (overrideDifficulty) {
      try {
        localStorage.setItem(DIFFICULTY_KEY, overrideDifficulty);
      } catch {}
    }

    controlBridge.targetAngle = null;
    controlBridge.activeDirection = null;
    controlBridge.boost = false;
    controlBridge.pendingEffects = [];

    const { socket } = get();
    if (socket) {
      socket.emit('join', { difficulty: diff });
    }

    set((state) => ({
      difficulty: diff,
      gamePhase: 'playing',
      isPaused: false,
      score: 0,
      length: INITIAL_LENGTH,
      isNewHighScore: false,
      deathReason: null,
      comboCount: 0,
      runNonce: state.runNonce + 1,
    }));
  },

  restartGame: () => {
    get().startGame(get().difficulty);
  },

  togglePause: () => {
    const { gamePhase, isPaused } = get();
    if (gamePhase !== 'playing' && gamePhase !== 'paused') return;
    get().setPaused(!isPaused);
  },

  setPaused: (paused) => {
    const { gamePhase, socket } = get();
    if (gamePhase !== 'playing' && gamePhase !== 'paused') return;
    soundFX.playClick();
    if (socket) {
      socket.emit('set_paused', paused);
    }
    set({
      isPaused: paused,
      gamePhase: paused ? 'paused' : 'playing',
    });
  },

  recordScore: (newScore, newLength, isHyper = false) => {
    const floored = Math.max(0, Math.floor(newScore));
    const { highScore, highScoresByDifficulty, difficulty, lastCollectTime, comboCount } = get();
    const now = Date.now();
    const nextCombo = now - lastCollectTime < 1800 ? comboCount + 1 : 1;

    soundFX.playEat(isHyper, nextCombo);

    const updatedHigh = Math.max(highScore, floored);
    const updatedByDiff = {
      ...highScoresByDifficulty,
      [difficulty]: Math.max(highScoresByDifficulty[difficulty] || 0, floored),
    };

    const beatHigh = floored > highScore && floored > 0;

    if (updatedHigh > highScore) {
      try {
        localStorage.setItem(HIGH_SCORE_KEY, String(updatedHigh));
      } catch {}
    }
    if (updatedByDiff[difficulty] > (highScoresByDifficulty[difficulty] || 0)) {
      try {
        localStorage.setItem(HIGH_SCORES_BY_DIFF_KEY, JSON.stringify(updatedByDiff));
      } catch {}
    }

    set((state) => ({
      score: floored,
      length: newLength,
      highScore: updatedHigh,
      highScoresByDifficulty: updatedByDiff,
      isNewHighScore: state.isNewHighScore || beatHigh,
      lastCollectTime: now,
      comboCount: nextCombo,
    }));
  },

  triggerGameOver: (reason, finalScore) => {
    soundFX.playGameOver();
    const floored = Math.max(0, Math.floor(finalScore));
    const { highScore, highScoresByDifficulty, difficulty } = get();
    const updatedHigh = Math.max(highScore, floored);
    const updatedByDiff = {
      ...highScoresByDifficulty,
      [difficulty]: Math.max(highScoresByDifficulty[difficulty] || 0, floored),
    };
    const beatHigh = floored > highScore && floored > 0;

    try {
      localStorage.setItem(HIGH_SCORE_KEY, String(updatedHigh));
      localStorage.setItem(HIGH_SCORES_BY_DIFF_KEY, JSON.stringify(updatedByDiff));
    } catch {}

    controlBridge.boost = false;

    set((state) => ({
      gamePhase: 'gameover',
      isPaused: false,
      deathReason: reason,
      score: floored,
      highScore: updatedHigh,
      highScoresByDifficulty: updatedByDiff,
      isNewHighScore: state.isNewHighScore || beatHigh,
    }));
  },

  toggleSound: () => {
    const next = !get().soundEnabled;
    soundFX.setEnabled(next);
    if (next) soundFX.playClick();
    set({ soundEnabled: next });
  },

  sendPlayerState: (data) => {
    const { socket } = get();
    if (socket) {
      socket.emit('update_state', data);
    }
  },

  sendCollectOrb: (orbId) => {
    const { socket } = get();
    if (socket) {
      socket.emit('collect_orb', orbId);
    }
  },
}));
