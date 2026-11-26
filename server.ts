/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import express from 'express';
import { createServer as createViteServer } from 'vite';
import { Server } from 'socket.io';
import { createServer } from 'http';
import { v4 as uuidv4 } from 'uuid';
import {
  Difficulty,
  DIFFICULTIES,
  GameState,
  OrbKind,
  WORLD_SIZE,
  TICK_RATE,
  MAX_ORBS,
  INITIAL_LENGTH,
  SEGMENT_SPACING,
} from './src/shared/types.ts';

const app = express();
app.set('trust proxy', 2);
const httpServer = createServer(app);
const io = new Server(httpServer, {
  allowRequest: (req, cb) => {
    const ok = isAllowedWsOrigin(req);
    cb(ok ? null : 'Origin not allowed', ok);
  },
  cors: {
    origin: (origin, cb) => {
      if (!origin || typeof origin !== 'string') return cb(new Error('Origin required'));
      try {
        const parsed = new URL(origin);
        const h = parsed.hostname.toLowerCase();
        const appUrl = (process.env.APP_URL || '').trim();
        if (appUrl) {
          try {
            if (parsed.origin === new URL(appUrl).origin) return cb(null, true);
          } catch {}
        }
        const isCloudRun = Boolean(process.env.K_SERVICE || appUrl);
        if (!isCloudRun && (h === 'localhost' || h === '127.0.0.1')) return cb(null, true);
        if (h === 'ai.studio' || h.endsWith('.ai.studio') || h === 'aistudio.google.com') {
          return cb(null, true);
        }
      } catch {}
      return cb(new Error('Origin not allowed'));
    },
  },
  maxHttpBufferSize: 256 * 1024,
});

const MAX_SEGMENTS = 4000;
const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isValidSegment = (s: any) => !!s && typeof s === 'object' && isFiniteNum(s.x) && isFiniteNum(s.y);
const isValidDifficulty = (d: unknown): d is Difficulty => d === 'easy' || d === 'normal' || d === 'hard';

const PORT = 3000;

const NEON_COLORS = [
  '#00f0ff', // electric cyan
  '#a855f7', // neon purple
  '#ff2e93', // hot pink
  '#38bdf8', // sky neon
  '#e879f9', // orchid magenta
];

const BOT_PROFILES = [
  { id: 'bot-viper', name: 'Viper-X', color: '#a855f7' },
  { id: 'bot-nova', name: 'Nova-9', color: '#ff2e93' },
  { id: 'bot-pulse', name: 'Pulse-7', color: '#c084fc' },
  { id: 'bot-krait', name: 'Krait-Z', color: '#f472b6' },
];

const state: GameState = {
  players: {},
  orbs: {},
  leaderboard: [],
};

function spawnOrb(
  x?: number,
  y?: number,
  value?: number,
  color?: string,
  force = false,
  kind?: OrbKind
) {
  if (!force && Object.keys(state.orbs).length >= MAX_ORBS) return;
  const id = uuidv4();
  const margin = WORLD_SIZE / 2 - 4;
  const orbKind: OrbKind = kind ?? (Math.random() < 0.14 ? 'hyper' : 'standard');
  const orbValue = value ?? (orbKind === 'hyper' ? 30 : 10);
  const orbColor =
    color ??
    (orbKind === 'hyper'
      ? Math.random() < 0.5
        ? '#ff2e93'
        : '#a855f7'
      : NEON_COLORS[Math.floor(Math.random() * NEON_COLORS.length)]);

  state.orbs[id] = {
    id,
    x: x ?? (Math.random() * 2 - 1) * margin,
    y: y ?? (Math.random() * 2 - 1) * margin,
    value: orbValue,
    color: orbColor,
    kind: orbKind,
  };
}

// Initial orbs
for (let i = 0; i < 180; i++) {
  spawnOrb();
}

function findSafeSpawnPoint(): { x: number; y: number; angle: number } {
  const safeRange = WORLD_SIZE * 0.28;
  for (let attempt = 0; attempt < 20; attempt++) {
    const x = (Math.random() * 2 - 1) * safeRange;
    const y = (Math.random() * 2 - 1) * safeRange;
    let tooClose = false;
    for (const id in state.players) {
      const p = state.players[id];
      if (p.state !== 'alive') continue;
      for (let i = 0; i < p.segments.length; i += 2) {
        const seg = p.segments[i];
        const dx = x - seg.x;
        const dy = y - seg.y;
        if (dx * dx + dy * dy < 144) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) break;
    }
    if (!tooClose) {
      return { x, y, angle: Math.random() * Math.PI * 2 };
    }
  }
  return {
    x: (Math.random() * 2 - 1) * safeRange,
    y: (Math.random() * 2 - 1) * safeRange,
    angle: Math.random() * Math.PI * 2,
  };
}

function createSegments(startX: number, startY: number, angle: number, length = INITIAL_LENGTH) {
  const segments = [];
  for (let i = 0; i < length; i++) {
    segments.push({
      x: startX - Math.cos(angle) * i * SEGMENT_SPACING,
      y: startY - Math.sin(angle) * i * SEGMENT_SPACING,
    });
  }
  return segments;
}

const botRespawnTimers: Record<string, number> = {};

function spawnBot(profile: { id: string; name: string; color: string }) {
  // Spawn bots closer to the outer ring so center stays clean for players
  const ringAngle = Math.random() * Math.PI * 2;
  const ringDist = 28 + Math.random() * 28;
  const startX = Math.cos(ringAngle) * ringDist;
  const startY = Math.sin(ringAngle) * ringDist;
  const heading = ringAngle + Math.PI / 2;

  state.players[profile.id] = {
    id: profile.id,
    name: profile.name,
    color: profile.color,
    segments: createSegments(startX, startY, heading, INITIAL_LENGTH + 4),
    score: 0,
    length: INITIAL_LENGTH + 4,
    isBoosting: false,
    isPaused: false,
    isBot: true,
    state: 'alive',
    currentAngle: heading,
    inputs: { left: false, right: false, boost: false },
  };
}

for (const profile of BOT_PROFILES) {
  spawnBot(profile);
}

let snakeCounter = 1;

io.on('connection', (socket) => {
  const safeOn = (event: string, handler: (...args: any[]) => void) => {
    socket.on(event, (...args: any[]) => {
      try {
        handler(...args);
      } catch (err) {
        console.error(`Error handling '${event}' from ${socket.id}:`, err);
      }
    });
  };

  safeOn('join', (payload?: { difficulty?: Difficulty; name?: string }) => {
    const existing = state.players[socket.id];
    const difficulty: Difficulty = isValidDifficulty(payload?.difficulty) ? payload.difficulty : 'normal';
    const playerName =
      typeof payload?.name === 'string' && payload.name.trim().length > 0
        ? payload.name.trim().slice(0, 16)
        : existing?.name || `Pilot-${snakeCounter++}`;

    const { x: startX, y: startY, angle } = findSafeSpawnPoint();

    state.players[socket.id] = {
      id: socket.id,
      name: playerName,
      color: '#00f0ff',
      segments: createSegments(startX, startY, angle, INITIAL_LENGTH),
      score: 0,
      length: INITIAL_LENGTH,
      isBoosting: false,
      isPaused: false,
      isBot: false,
      difficulty,
      state: 'alive',
      currentAngle: angle,
      inputs: { left: false, right: false, boost: false },
    };

    socket.emit('init', socket.id);
  });

  safeOn('set_paused', (paused: boolean) => {
    const player = Object.prototype.hasOwnProperty.call(state.players, socket.id)
      ? state.players[socket.id]
      : undefined;
    if (player && player.state === 'alive') {
      player.isPaused = !!paused;
    }
  });

  safeOn(
    'update_state',
    (data: {
      segments: any[];
      score: number;
      length?: number;
      currentAngle: number;
      isBoosting: boolean;
      isPaused?: boolean;
      difficulty?: Difficulty;
      state: string;
    }) => {
      if (!data || typeof data !== 'object') return;
      if (!Array.isArray(data.segments) || data.segments.length > MAX_SEGMENTS || !data.segments.every(isValidSegment)) {
        return;
      }
      if (!isFiniteNum(data.score) || !isFiniteNum(data.currentAngle)) return;

      const player = Object.prototype.hasOwnProperty.call(state.players, socket.id)
        ? state.players[socket.id]
        : undefined;

      if (player && player.state === 'alive' && data.segments.length > 0) {
        player.segments = data.segments.map((seg: any) => ({ x: seg.x, y: seg.y }));
        player.score = Math.max(0, Math.floor(data.score));
        player.length = isFiniteNum(data.length) ? Math.max(INITIAL_LENGTH, Math.floor(data.length)) : data.segments.length;
        player.currentAngle = data.currentAngle;
        player.isBoosting = !!data.isBoosting;
        player.isPaused = !!data.isPaused;
        if (isValidDifficulty(data.difficulty)) {
          player.difficulty = data.difficulty;
        }

        if (data.state === 'dead') {
          player.state = 'dead';
          player.isPaused = false;
          player.segments.forEach((seg, i) => {
            if (i % 3 === 0) spawnOrb(seg.x, seg.y, 10, player.color, true, 'standard');
          });
        }
      }
    }
  );

  safeOn('collect_orb', (orbId: string) => {
    if (typeof orbId !== 'string') return;
    if (Object.prototype.hasOwnProperty.call(state.orbs, orbId)) {
      delete state.orbs[orbId];
    }
  });

  safeOn('disconnect', () => {
    const player = state.players[socket.id];
    if (player && player.state === 'alive') {
      player.segments.forEach((seg, i) => {
        if (i % 3 === 0) spawnOrb(seg.x, seg.y, 10, player.color, true, 'standard');
      });
    }
    delete state.players[socket.id];
  });
});

function updateBots(dt: number) {
  const boundary = WORLD_SIZE / 2;
  const avoidWallMargin = boundary - 12;

  for (const profile of BOT_PROFILES) {
    const bot = state.players[profile.id];
    if (!bot || bot.state !== 'alive') {
      if (!botRespawnTimers[profile.id]) {
        botRespawnTimers[profile.id] = Date.now() + 2500;
      } else if (Date.now() >= botRespawnTimers[profile.id]) {
        delete botRespawnTimers[profile.id];
        spawnBot(profile);
      }
      continue;
    }

    const head = bot.segments[0];
    if (!head) continue;

    // Steer gently away from walls or toward nearest orb
    let desiredAngle = bot.currentAngle;
    if (
      Math.abs(head.x) > avoidWallMargin ||
      Math.abs(head.y) > avoidWallMargin
    ) {
      desiredAngle = Math.atan2(-head.y, -head.x);
    } else {
      // Find a nearby orb occasionally
      let bestDistSq = 900;
      for (const orbId in state.orbs) {
        const orb = state.orbs[orbId];
        const dx = orb.x - head.x;
        const dy = orb.y - head.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          desiredAngle = Math.atan2(dy, dx);
        }
      }
      // Subtle organic weave
      desiredAngle += Math.sin(Date.now() * 0.002 + profile.name.length) * 0.15;
    }

    const diff = Math.atan2(
      Math.sin(desiredAngle - bot.currentAngle),
      Math.cos(desiredAngle - bot.currentAngle)
    );
    const maxTurn = Math.PI * 2.1 * dt;
    bot.currentAngle += Math.max(-maxTurn, Math.min(maxTurn, diff));

    const botSpeed = DIFFICULTIES.easy.speed + 1.5;
    const nextHead = {
      x: head.x + Math.cos(bot.currentAngle) * botSpeed * dt,
      y: head.y + Math.sin(bot.currentAngle) * botSpeed * dt,
    };

    // Wall check for bots
    if (Math.abs(nextHead.x) >= boundary - 0.5 || Math.abs(nextHead.y) >= boundary - 0.5) {
      bot.state = 'dead';
      bot.segments.forEach((seg, i) => {
        if (i % 3 === 0) spawnOrb(seg.x, seg.y, 10, bot.color, true, 'standard');
      });
      continue;
    }

    // Check collision against other snakes
    let botHit = false;
    for (const otherId in state.players) {
      if (otherId === bot.id) continue;
      const other = state.players[otherId];
      if (other.state !== 'alive' || other.isPaused) continue;
      for (const seg of other.segments) {
        const dx = nextHead.x - seg.x;
        const dy = nextHead.y - seg.y;
        if (dx * dx + dy * dy < 1.8) {
          botHit = true;
          break;
        }
      }
      if (botHit) break;
    }

    if (botHit) {
      bot.state = 'dead';
      bot.segments.forEach((seg, i) => {
        if (i % 3 === 0) spawnOrb(seg.x, seg.y, 10, bot.color, true, 'standard');
      });
      continue;
    }

    bot.segments.unshift(nextHead);

    // Collect orbs
    for (const orbId in state.orbs) {
      const orb = state.orbs[orbId];
      const dx = nextHead.x - orb.x;
      const dy = nextHead.y - orb.y;
      if (dx * dx + dy * dy < 2.6) {
        bot.score += orb.value;
        bot.length = Math.min(80, bot.length + 1);
        delete state.orbs[orbId];
      }
    }

    while (bot.segments.length > bot.length) {
      bot.segments.pop();
    }
  }
}

// Game Loop
const tickDt = 1 / TICK_RATE;
setInterval(() => {
  try {
    updateBots(tickDt);

    for (const id in state.players) {
      const player = state.players[id];
      if (player.state === 'alive' && player.isBoosting && !player.isPaused) {
        if (Math.random() < 0.08 && player.segments.length > 0) {
          const tail = player.segments[player.segments.length - 1];
          spawnOrb(tail.x, tail.y, 10, player.color, true, 'standard');
        }
      }
    }

    if (Math.random() < 0.25) {
      spawnOrb();
    }

    state.leaderboard = Object.values(state.players)
      .filter((p) => p.state === 'alive')
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map((p) => ({
        id: p.id,
        name: p.name,
        score: Math.floor(p.score),
        color: p.color,
        isBot: p.isBot,
      }));

    io.emit('state', state);
  } catch (err) {
    console.error('Game loop tick failed:', err);
  }
}, 1000 / TICK_RATE);

function isAllowedWsOrigin(req: any): boolean {
  const origin = req?.headers?.origin;
  if (!origin || typeof origin !== 'string') return false;
  try {
    const parsed = new URL(origin);
    const h = parsed.hostname.toLowerCase();
    const appUrl = (process.env.APP_URL || '').trim();
    if (appUrl) {
      try {
        if (parsed.origin === new URL(appUrl).origin) return true;
      } catch {}
    }
    const xfh = String(req?.headers?.['x-forwarded-host'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (xfh && parsed.host.toLowerCase() === xfh) return true;
    const isCloudRun = Boolean(process.env.K_SERVICE || appUrl);
    if (!isCloudRun && (h === 'localhost' || h === '127.0.0.1')) return true;
    if (!isCloudRun) {
      const hostHeader = String(req?.headers?.host || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      if (hostHeader && parsed.host.toLowerCase() === hostHeader) return true;
    }
    return h === 'ai.studio' || h.endsWith('.ai.studio') || h === 'aistudio.google.com';
  } catch {
    return false;
  }
}

async function startServer() {
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static('dist'));
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
