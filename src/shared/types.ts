/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

export type Difficulty = 'easy' | 'normal' | 'hard';

export interface DifficultyConfig {
  id: Difficulty;
  label: string;
  speed: number;
  boostSpeed: number;
  turnSpeed: number;
  scoreMultiplier: number;
  speedTag: string;
  description: string;
}

export const DIFFICULTIES: Record<Difficulty, DifficultyConfig> = {
  easy: {
    id: 'easy',
    label: 'Easy',
    speed: 12,
    boostSpeed: 21,
    turnSpeed: Math.PI * 3.0,
    scoreMultiplier: 1,
    speedTag: '1.0x Speed',
    description: 'Cruising pace with forgiving reflexes',
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    speed: 18,
    boostSpeed: 30,
    turnSpeed: Math.PI * 3.6,
    scoreMultiplier: 1.5,
    speedTag: '1.5x Speed',
    description: 'Classic futuristic arcade balance',
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    speed: 26,
    boostSpeed: 40,
    turnSpeed: Math.PI * 4.4,
    scoreMultiplier: 2,
    speedTag: '2.2x Speed',
    description: 'Hyper-velocity cyber grid reflex test',
  },
};

export type GameState = {
  players: Record<string, Player>;
  orbs: Record<string, Orb>;
  leaderboard: LeaderboardEntry[];
};

export type PlayerState = 'alive' | 'dead' | 'spectating';

export type Player = {
  id: string;
  name: string;
  color: string;
  segments: { x: number; y: number }[];
  score: number;
  length: number;
  isBoosting: boolean;
  isPaused?: boolean;
  isBot?: boolean;
  difficulty?: Difficulty;
  state: PlayerState;
  currentAngle: number;
  inputs: { left: boolean; right: boolean; boost: boolean };
};

export type OrbKind = 'standard' | 'hyper';

export type Orb = {
  id: string;
  x: number;
  y: number;
  value: number;
  color: string;
  kind?: OrbKind;
};

export type LeaderboardEntry = {
  id: string;
  name: string;
  score: number;
  color: string;
  isBot?: boolean;
};

export const WORLD_SIZE = 150;
export const BASE_SPEED = 18;
export const BOOST_SPEED = 30;
export const TICK_RATE = 60;
export const MAX_ORBS = 260;
export const INITIAL_LENGTH = 12;
export const SEGMENT_SPACING = 0.5;
export const TURN_SPEED = Math.PI * 3.6;
