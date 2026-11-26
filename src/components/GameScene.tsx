/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { useEffect, useRef, useState, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Grid } from '@react-three/drei';
import * as THREE from 'three';
import {
  useGameStore,
  globalGameState,
  controlBridge,
} from '../store/gameStore';
import {
  WORLD_SIZE,
  DIFFICULTIES,
  INITIAL_LENGTH,
} from '../shared/types';

const localCollectedOrbs = new Set<string>();

// Pre-allocated reusable math helpers (zero GC in render loop)
const _dummy = new THREE.Object3D();
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _colorCyan = new THREE.Color('#00f0ff');
const _colorPurple = new THREE.Color('#a855f7');
const _colorPink = new THREE.Color('#ff2e93');

const MAX_BURSTS = 24;
const SPARKS_PER_BURST = 8;

interface BurstSlot {
  active: boolean;
  x: number;
  y: number;
  age: number;
  duration: number;
  isHyper: boolean;
  color: THREE.Color;
  sparkAngles: number[];
  sparkSpeeds: number[];
}

function OrbBurstSystem() {
  const ringRef = useRef<THREE.InstancedMesh>(null);
  const sparkRef = useRef<THREE.InstancedMesh>(null);

  const pool = useMemo<BurstSlot[]>(() => {
    const slots: BurstSlot[] = [];
    for (let i = 0; i < MAX_BURSTS; i++) {
      const angles: number[] = [];
      const speeds: number[] = [];
      for (let s = 0; s < SPARKS_PER_BURST; s++) {
        angles.push((s / SPARKS_PER_BURST) * Math.PI * 2 + (i % 3) * 0.25);
        speeds.push(5.5 + (s % 3) * 2.2);
      }
      slots.push({
        active: false,
        x: 0,
        y: 0,
        age: 0,
        duration: 0.45,
        isHyper: false,
        color: new THREE.Color('#00f0ff'),
        sparkAngles: angles,
        sparkSpeeds: speeds,
      });
    }
    return slots;
  }, []);

  const cursorRef = useRef(0);

  useFrame((_, rawDelta) => {
    if (!ringRef.current || !sparkRef.current) return;
    const delta = Math.min(rawDelta, 0.05);

    // Consume pending orb collection effects
    while (controlBridge.pendingEffects.length > 0) {
      const fx = controlBridge.pendingEffects.shift()!;
      const slot = pool[cursorRef.current % MAX_BURSTS];
      cursorRef.current++;
      slot.active = true;
      slot.x = fx.x;
      slot.y = fx.y;
      slot.age = 0;
      slot.duration = fx.isHyper ? 0.58 : 0.42;
      slot.isHyper = fx.isHyper;
      slot.color.set(fx.color);
    }

    let ringCount = 0;
    let sparkCount = 0;

    for (let i = 0; i < MAX_BURSTS; i++) {
      const slot = pool[i];
      if (!slot.active) continue;

      slot.age += delta;
      if (slot.age >= slot.duration) {
        slot.active = false;
        continue;
      }

      const t = slot.age / slot.duration;
      const easeOut = 1 - Math.pow(1 - t, 3);

      // Expanding neon shockwave ring
      const maxScale = slot.isHyper ? 4.2 : 2.8;
      const ringScale = 0.45 + easeOut * maxScale;
      const ringThicknessScale = Math.max(0.05, (1 - t) * 1.1);

      _dummy.position.set(slot.x, slot.y, 0.35);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(ringScale, ringScale, ringThicknessScale);
      _dummy.updateMatrix();
      ringRef.current.setMatrixAt(ringCount, _dummy.matrix);

      _colorA.copy(slot.color).multiplyScalar(Math.max(0.05, (1 - t) * 2.2));
      ringRef.current.setColorAt(ringCount, _colorA);
      ringCount++;

      // Radial spark particles
      for (let s = 0; s < SPARKS_PER_BURST; s++) {
        const dist = easeOut * slot.sparkSpeeds[s] * (slot.isHyper ? 0.85 : 0.55);
        const angle = slot.sparkAngles[s];
        const sx = slot.x + Math.cos(angle) * dist;
        const sy = slot.y + Math.sin(angle) * dist;
        const sz = 0.5 + Math.sin(t * Math.PI) * 0.65;
        const sparkScale = Math.max(0.01, (1 - t) * (slot.isHyper ? 0.24 : 0.16));

        _dummy.position.set(sx, sy, sz);
        _dummy.rotation.set(0, 0, angle);
        _dummy.scale.set(sparkScale * 1.5, sparkScale, sparkScale);
        _dummy.updateMatrix();
        sparkRef.current.setMatrixAt(sparkCount, _dummy.matrix);
        sparkRef.current.setColorAt(sparkCount, _colorA);
        sparkCount++;
      }
    }

    ringRef.current.count = ringCount;
    ringRef.current.instanceMatrix.needsUpdate = true;
    if (ringRef.current.instanceColor) ringRef.current.instanceColor.needsUpdate = true;

    sparkRef.current.count = sparkCount;
    sparkRef.current.instanceMatrix.needsUpdate = true;
    if (sparkRef.current.instanceColor) sparkRef.current.instanceColor.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={ringRef} args={[undefined, undefined, MAX_BURSTS]} frustumCulled={false}>
        <ringGeometry args={[0.72, 0.92, 24]} />
        <meshBasicMaterial transparent opacity={0.85} toneMapped={false} side={THREE.DoubleSide} />
      </instancedMesh>
      <instancedMesh
        ref={sparkRef}
        args={[undefined, undefined, MAX_BURSTS * SPARKS_PER_BURST]}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 0.65, 0.65]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

function Snake({
  playerId,
  color,
  isLocal,
}: {
  playerId: string;
  color: string;
  isLocal: boolean;
}) {
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const headGroupRef = useRef<THREE.Group>(null);
  const currentPositions = useRef<{ x: number; y: number }[]>([]);
  const pulseAgeRef = useRef<number>(99);
  const lastPulseTriggerRef = useRef<number>(0);

  useFrame((state, rawDelta) => {
    if (!bodyRef.current || !headGroupRef.current) return;
    const delta = Math.min(rawDelta, 0.05);
    const gs = globalGameState.current;
    if (!gs) return;

    const player = gs.players[playerId];
    if (!player || player.state !== 'alive' || player.segments.length === 0) {
      bodyRef.current.count = 0;
      headGroupRef.current.visible = false;
      return;
    }

    if (isLocal && controlBridge.eatPulseTrigger !== lastPulseTriggerRef.current) {
      lastPulseTriggerRef.current = controlBridge.eatPulseTrigger;
      pulseAgeRef.current = 0;
    }
    pulseAgeRef.current += delta;

    headGroupRef.current.visible = true;
    const count = player.segments.length;
    bodyRef.current.count = Math.max(0, count - 1);

    while (currentPositions.current.length < count) {
      const idx = currentPositions.current.length;
      currentPositions.current.push({
        x: player.segments[idx]?.x || 0,
        y: player.segments[idx]?.y || 0,
      });
    }
    if (currentPositions.current.length > count) {
      currentPositions.current.length = count;
    }

    const baseColor = _colorA.set(color);

    for (let i = 0; i < count; i++) {
      const seg = player.segments[i];
      if (!seg) continue;

      const curr = currentPositions.current[i];
      if (isLocal) {
        curr.x = seg.x;
        curr.y = seg.y;
      } else {
        const dist = Math.abs(seg.x - curr.x) + Math.abs(seg.y - curr.y);
        if (dist > 10) {
          curr.x = seg.x;
          curr.y = seg.y;
        } else {
          const lerpFactor = 1 - Math.exp(-16 * delta);
          curr.x += (seg.x - curr.x) * lerpFactor;
          curr.y += (seg.y - curr.y) * lerpFactor;
        }
      }

      if (i === 0) {
        const headPulse = pulseAgeRef.current < 0.25 ? 1 + Math.sin((pulseAgeRef.current / 0.25) * Math.PI) * 0.16 : 1;
        headGroupRef.current.position.set(curr.x, curr.y, 0.58);
        headGroupRef.current.rotation.set(0, 0, player.currentAngle);
        headGroupRef.current.scale.setScalar(headPulse);
      } else {
        const t = i / Math.max(1, count - 1);
        const taper = 1.0 - t * 0.48;
        // Subtle digestive pulse wave traveling along the spine after eating
        const waveCenter = pulseAgeRef.current * 28;
        const distFromWave = Math.abs(i - waveCenter);
        const waveBoost = isLocal && pulseAgeRef.current < 1.2 && distFromWave < 2.8
          ? (1 - distFromWave / 2.8) * 0.25
          : 0;
        const boostGlow = player.isBoosting ? 1 + Math.sin(state.clock.elapsedTime * 16 - i * 0.5) * 0.08 : 1;

        _dummy.position.set(curr.x, curr.y, 0.52);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar((taper + waveBoost) * boostGlow);
        _dummy.updateMatrix();
        bodyRef.current.setMatrixAt(i - 1, _dummy.matrix);

        if (isLocal) {
          // Cyan -> Purple -> Pink gradient along the player's snake body
          if (t < 0.55) {
            _colorB.copy(_colorCyan).lerp(_colorPurple, t / 0.55);
          } else {
            _colorB.copy(_colorPurple).lerp(_colorPink, (t - 0.55) / 0.45);
          }
          if (waveBoost > 0.05) {
            _colorB.multiplyScalar(1.45);
          }
          bodyRef.current.setColorAt(i - 1, _colorB);
        } else {
          _colorB.copy(baseColor).lerp(_colorPurple, t * 0.35);
          bodyRef.current.setColorAt(i - 1, _colorB);
        }
      }
    }

    bodyRef.current.instanceMatrix.needsUpdate = true;
    if (bodyRef.current.instanceColor) {
      bodyRef.current.instanceColor.needsUpdate = true;
    }
  });

  return (
    <group>
      {/* Composite 3-Part Cyber Serpent Head */}
      <group ref={headGroupRef}>
        {/* Primary luminous core */}
        <mesh castShadow>
          <sphereGeometry args={[0.78, 18, 18]} />
          <meshStandardMaterial
            color={isLocal ? '#00f0ff' : color}
            emissive={isLocal ? '#00d8ff' : color}
            emissiveIntensity={1.55}
            roughness={0.18}
            metalness={0.7}
            toneMapped={false}
          />
        </mesh>
        {/* Dark metallic visor band */}
        <mesh position={[0.28, 0, 0.14]} scale={[0.7, 1.05, 0.55]}>
          <boxGeometry args={[0.72, 0.92, 0.72]} />
          <meshStandardMaterial color="#0b0d17" roughness={0.25} metalness={0.92} />
        </mesh>
        {/* Dual neon optical sensors */}
        <mesh position={[0.58, 0.28, 0.22]}>
          <sphereGeometry args={[0.14, 10, 10]} />
          <meshBasicMaterial color={isLocal ? '#ff2e93' : '#ffffff'} toneMapped={false} />
        </mesh>
        <mesh position={[0.58, -0.28, 0.22]}>
          <sphereGeometry args={[0.14, 10, 10]} />
          <meshBasicMaterial color={isLocal ? '#ff2e93' : '#ffffff'} toneMapped={false} />
        </mesh>
      </group>

      {/* Segmented neon spine */}
      <instancedMesh
        ref={bodyRef}
        args={[undefined, undefined, 2000]}
        castShadow
        receiveShadow
        frustumCulled={false}
      >
        <sphereGeometry args={[0.62, 14, 14]} />
        <meshStandardMaterial
          roughness={0.22}
          metalness={0.75}
          toneMapped={false}
          onBeforeCompile={(shader) => {
            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <emissivemap_fragment>',
              `
              #include <emissivemap_fragment>
              float fresnel = pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 2.0);
              totalEmissiveRadiance += diffuseColor.rgb * (0.55 + fresnel * 1.45);
              `
            );
          }}
        />
      </instancedMesh>
    </group>
  );
}

function Orbs() {
  const stdRef = useRef<THREE.InstancedMesh>(null);
  const hyperRef = useRef<THREE.InstancedMesh>(null);

  useFrame((state) => {
    const gs = globalGameState.current;
    if (!gs || !stdRef.current || !hyperRef.current) return;

    const t = state.clock.elapsedTime;
    let stdIdx = 0;
    let hyperIdx = 0;

    for (const orbId in gs.orbs) {
      if (localCollectedOrbs.has(orbId)) continue;
      const orb = gs.orbs[orbId];
      const bob = Math.sin(t * 3.2 + orb.x * 0.4 + orb.y * 0.4) * 0.14;

      if (orb.kind === 'hyper') {
        const pulse = 1 + Math.sin(t * 5 + orb.x) * 0.15;
        _dummy.position.set(orb.x, orb.y, 0.6 + bob);
        _dummy.rotation.set(t * 1.6, t * 2.1, 0);
        _dummy.scale.setScalar(pulse);
        _dummy.updateMatrix();
        hyperRef.current.setMatrixAt(hyperIdx, _dummy.matrix);
        _colorA.set(orb.color);
        hyperRef.current.setColorAt(hyperIdx, _colorA);
        hyperIdx++;
      } else {
        _dummy.position.set(orb.x, orb.y, 0.48 + bob);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        stdRef.current.setMatrixAt(stdIdx, _dummy.matrix);
        _colorA.set(orb.color);
        stdRef.current.setColorAt(stdIdx, _colorA);
        stdIdx++;
      }
    }

    stdRef.current.count = stdIdx;
    stdRef.current.instanceMatrix.needsUpdate = true;
    if (stdRef.current.instanceColor) stdRef.current.instanceColor.needsUpdate = true;

    hyperRef.current.count = hyperIdx;
    hyperRef.current.instanceMatrix.needsUpdate = true;
    if (hyperRef.current.instanceColor) hyperRef.current.instanceColor.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={stdRef} args={[undefined, undefined, 1000]} frustumCulled={false}>
        <sphereGeometry args={[0.44, 14, 14]} />
        <meshStandardMaterial
          roughness={0.3}
          metalness={0.2}
          toneMapped={false}
          onBeforeCompile={(shader) => {
            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <emissivemap_fragment>',
              `
              #include <emissivemap_fragment>
              totalEmissiveRadiance += diffuseColor.rgb * 2.1;
              `
            );
          }}
        />
      </instancedMesh>
      <instancedMesh ref={hyperRef} args={[undefined, undefined, 250]} frustumCulled={false}>
        <octahedronGeometry args={[0.68, 0]} />
        <meshStandardMaterial
          roughness={0.15}
          metalness={0.6}
          toneMapped={false}
          onBeforeCompile={(shader) => {
            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <emissivemap_fragment>',
              `
              #include <emissivemap_fragment>
              totalEmissiveRadiance += diffuseColor.rgb * 2.8;
              `
            );
          }}
        />
      </instancedMesh>
    </group>
  );
}

function ArenaBoundaries() {
  const half = WORLD_SIZE / 2;
  const barThickness = 0.45;
  const wallHeight = 1.2;

  return (
    <group>
      {/* Top / Bottom / Left / Right Neon Laser Perimeter */}
      <mesh position={[0, half, wallHeight / 2]}>
        <boxGeometry args={[WORLD_SIZE + barThickness, barThickness, wallHeight]} />
        <meshStandardMaterial
          color="#ff2e93"
          emissive="#ff2e93"
          emissiveIntensity={2.2}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0, -half, wallHeight / 2]}>
        <boxGeometry args={[WORLD_SIZE + barThickness, barThickness, wallHeight]} />
        <meshStandardMaterial
          color="#ff2e93"
          emissive="#ff2e93"
          emissiveIntensity={2.2}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[half, 0, wallHeight / 2]}>
        <boxGeometry args={[barThickness, WORLD_SIZE + barThickness, wallHeight]} />
        <meshStandardMaterial
          color="#a855f7"
          emissive="#a855f7"
          emissiveIntensity={2.2}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[-half, 0, wallHeight / 2]}>
        <boxGeometry args={[barThickness, WORLD_SIZE + barThickness, wallHeight]} />
        <meshStandardMaterial
          color="#a855f7"
          emissive="#a855f7"
          emissiveIntensity={2.2}
          toneMapped={false}
        />
      </mesh>

      {/* Corner Energy Pylons */}
      {[
        [half, half],
        [-half, half],
        [half, -half],
        [-half, -half],
      ].map(([cx, cy], idx) => (
        <mesh key={idx} position={[cx, cy, 1.2]}>
          <cylinderGeometry args={[0.9, 1.1, 2.4, 8]} />
          <meshStandardMaterial
            color="#00f0ff"
            emissive="#00f0ff"
            emissiveIntensity={2.5}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
}

export function GameScene() {
  const {
    gameState,
    playerId,
    difficulty,
    gamePhase,
    isPaused,
    initNonce,
    recordScore,
    triggerGameOver,
    togglePause,
    sendPlayerState,
    sendCollectOrb,
  } = useGameStore();
  const { camera, size } = useThree();

  const keysRef = useRef({
    up: false,
    down: false,
    left: false,
    right: false,
    boost: false,
  });

  const lightRef = useRef<THREE.DirectionalLight>(null);
  const [lightTarget] = useState(() => new THREE.Object3D());

  const localPlayerRef = useRef<{
    active: boolean;
    lastInitNonce: number;
    segments: { x: number; y: number }[];
    score: number;
    length: number;
    currentAngle: number;
    isBoosting: boolean;
    lastSendTime: number;
    boostDrainAccum: number;
  }>({
    active: false,
    lastInitNonce: -1,
    segments: [],
    score: 0,
    length: INITIAL_LENGTH,
    currentAngle: 0,
    isBoosting: false,
    lastSendTime: 0,
    boostDrainAccum: 0,
  });

  // Reset local player immediately whenever server acknowledges a new join/restart
  useEffect(() => {
    if (localPlayerRef.current.lastInitNonce !== initNonce) {
      localPlayerRef.current.active = false;
      localPlayerRef.current.segments = [];
      localPlayerRef.current.score = 0;
      localPlayerRef.current.length = INITIAL_LENGTH;
      localPlayerRef.current.boostDrainAccum = 0;
      localPlayerRef.current.lastInitNonce = initNonce;
    }
  }, [initNonce]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const k = e.key;
      if (k === 'p' || k === 'P' || k === 'Escape') {
        const phase = useGameStore.getState().gamePhase;
        if (phase === 'playing' || phase === 'paused') {
          e.preventDefault();
          togglePause();
        }
        return;
      }

      if (k === 'r' || k === 'R') {
        const phase = useGameStore.getState().gamePhase;
        if (phase === 'paused' || phase === 'gameover') {
          e.preventDefault();
          useGameStore.getState().restartGame();
        }
        return;
      }

      if (k === 'w' || k === 'W' || k === 'ArrowUp') {
        keysRef.current.up = true;
      }
      if (k === 's' || k === 'S' || k === 'ArrowDown') {
        keysRef.current.down = true;
      }
      if (k === 'a' || k === 'A' || k === 'ArrowLeft') {
        keysRef.current.left = true;
      }
      if (k === 'd' || k === 'D' || k === 'ArrowRight') {
        keysRef.current.right = true;
      }
      if (k === ' ' || k === 'Shift') {
        if (useGameStore.getState().gamePhase === 'playing') {
          e.preventDefault();
          keysRef.current.boost = true;
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const k = e.key;
      if (k === 'w' || k === 'W' || k === 'ArrowUp') keysRef.current.up = false;
      if (k === 's' || k === 'S' || k === 'ArrowDown') keysRef.current.down = false;
      if (k === 'a' || k === 'A' || k === 'ArrowLeft') keysRef.current.left = false;
      if (k === 'd' || k === 'D' || k === 'ArrowRight') keysRef.current.right = false;
      if (k === ' ' || k === 'Shift') keysRef.current.boost = false;
    };

    const handleBlur = () => {
      keysRef.current = { up: false, down: false, left: false, right: false, boost: false };
      controlBridge.boost = false;
      controlBridge.targetAngle = null;
      controlBridge.activeDirection = null;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [togglePause]);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const gs = globalGameState.current;
    if (!gs) return;

    const aspect = size.width / Math.max(1, size.height);
    const mobileZoomOffset = aspect < 0.85 ? 14 : aspect < 1.1 ? 7 : 0;

    // Cinematic orbital overview when in menu or gameover
    if (gamePhase === 'menu' || gamePhase === 'gameover' || !playerId) {
      const t = state.clock.elapsedTime * 0.14;
      const orbitX = Math.cos(t) * 18;
      const orbitY = Math.sin(t * 0.8) * 14;
      camera.position.x += (orbitX - camera.position.x) * (1 - Math.exp(-2.5 * delta));
      camera.position.y += (orbitY - camera.position.y) * (1 - Math.exp(-2.5 * delta));
      camera.position.z += (38 + mobileZoomOffset - camera.position.z) * (1 - Math.exp(-2.5 * delta));
      camera.lookAt(camera.position.x, camera.position.y, 0);
      return;
    }

    const serverPlayer = gs.players[playerId];

    // If paused, freeze movement and keep local segments rendered cleanly
    if (isPaused) {
      if (localPlayerRef.current.active && gs.players[playerId]) {
        gs.players[playerId].segments = [...localPlayerRef.current.segments];
        gs.players[playerId].score = localPlayerRef.current.score;
        gs.players[playerId].length = localPlayerRef.current.length;
        gs.players[playerId].currentAngle = localPlayerRef.current.currentAngle;
        gs.players[playerId].isPaused = true;
      }
      return;
    }

    if (serverPlayer && serverPlayer.state === 'alive' && gamePhase === 'playing') {
      if (!localPlayerRef.current.active && serverPlayer.segments.length > 0) {
        localPlayerRef.current.active = true;
        localPlayerRef.current.segments = serverPlayer.segments.map((s) => ({ x: s.x, y: s.y }));
        localPlayerRef.current.score = 0;
        localPlayerRef.current.length = serverPlayer.segments.length;
        localPlayerRef.current.currentAngle = serverPlayer.currentAngle;
        localPlayerRef.current.boostDrainAccum = 0;
      }

      if (!localPlayerRef.current.active || localPlayerRef.current.segments.length === 0) return;

      const diffCfg = DIFFICULTIES[difficulty];

      // Compute desired world angle from keyboard 4-way/8-way OR mobile directional controls
      let dirX = 0;
      let dirY = 0;
      if (keysRef.current.right) dirX += 1;
      if (keysRef.current.left) dirX -= 1;
      if (keysRef.current.up) dirY += 1;
      if (keysRef.current.down) dirY -= 1;

      let desiredAngle: number | null = null;
      if (dirX !== 0 || dirY !== 0) {
        desiredAngle = Math.atan2(dirY, dirX);
      } else if (controlBridge.targetAngle !== null) {
        desiredAngle = controlBridge.targetAngle;
      }

      if (desiredAngle !== null) {
        const diff = Math.atan2(
          Math.sin(desiredAngle - localPlayerRef.current.currentAngle),
          Math.cos(desiredAngle - localPlayerRef.current.currentAngle)
        );
        const maxTurn = diffCfg.turnSpeed * delta;
        localPlayerRef.current.currentAngle += Math.max(-maxTurn, Math.min(maxTurn, diff));
      }

      const wantsBoost = keysRef.current.boost || controlBridge.boost;
      localPlayerRef.current.isBoosting = wantsBoost && localPlayerRef.current.length > 8;
      const speed = localPlayerRef.current.isBoosting ? diffCfg.boostSpeed : diffCfg.speed;

      const head = { ...localPlayerRef.current.segments[0] };
      head.x += Math.cos(localPlayerRef.current.currentAngle) * speed * delta;
      head.y += Math.sin(localPlayerRef.current.currentAngle) * speed * delta;

      // Laser boundary collision check
      const boundary = WORLD_SIZE / 2 - 0.55;
      if (Math.abs(head.x) >= boundary || Math.abs(head.y) >= boundary) {
        localPlayerRef.current.active = false;
        sendPlayerState({
          segments: localPlayerRef.current.segments,
          score: localPlayerRef.current.score,
          length: localPlayerRef.current.length,
          currentAngle: localPlayerRef.current.currentAngle,
          isBoosting: false,
          isPaused: false,
          difficulty,
          state: 'dead',
        });
        triggerGameOver('wall', localPlayerRef.current.score);
        return;
      }

      localPlayerRef.current.segments.unshift(head);

      // Boosting gradually consumes tail length down to minimum 8 without deducting points
      if (localPlayerRef.current.isBoosting) {
        localPlayerRef.current.boostDrainAccum += 2.2 * delta;
        if (localPlayerRef.current.boostDrainAccum >= 1) {
          const drop = Math.floor(localPlayerRef.current.boostDrainAccum);
          localPlayerRef.current.boostDrainAccum -= drop;
          localPlayerRef.current.length = Math.max(8, localPlayerRef.current.length - drop);
        }
      }

      const targetLength = Math.max(8, Math.floor(localPlayerRef.current.length));
      while (localPlayerRef.current.segments.length > targetLength) {
        localPlayerRef.current.segments.pop();
      }

      // Check orb collisions
      for (const orbId in gs.orbs) {
        if (localCollectedOrbs.has(orbId)) continue;
        const orb = gs.orbs[orbId];
        const dx = head.x - orb.x;
        const dy = head.y - orb.y;
        const hitRadiusSq = orb.kind === 'hyper' ? 4.8 : 3.8;

        if (dx * dx + dy * dy < hitRadiusSq) {
          const gained = Math.round(orb.value * diffCfg.scoreMultiplier);
          localPlayerRef.current.score += gained;
          localPlayerRef.current.length = Math.min(
            350,
            localPlayerRef.current.length + (orb.kind === 'hyper' ? 3 : 1)
          );
          localCollectedOrbs.add(orbId);

          controlBridge.pendingEffects.push({
            id: orbId,
            x: orb.x,
            y: orb.y,
            color: orb.color,
            isHyper: orb.kind === 'hyper',
            createdAt: performance.now(),
          });
          controlBridge.eatPulseTrigger++;

          delete gs.orbs[orbId];
          sendCollectOrb(orbId);
          recordScore(
            localPlayerRef.current.score,
            localPlayerRef.current.length,
            orb.kind === 'hyper'
          );
        }
      }

      if (Math.random() < 0.05) {
        for (const id of localCollectedOrbs) {
          if (!gs.orbs[id]) localCollectedOrbs.delete(id);
        }
      }

      // Check collision with other snakes (AI rivals or multiplayer opponents)
      let collided = false;
      for (const otherId in gs.players) {
        if (otherId === playerId) continue;
        const other = gs.players[otherId];
        if (other.state !== 'alive' || other.isPaused) continue;
        for (const seg of other.segments) {
          const dx = head.x - seg.x;
          const dy = head.y - seg.y;
          if (dx * dx + dy * dy < 1.85) {
            collided = true;
            break;
          }
        }
        if (collided) break;
      }

      if (collided) {
        localPlayerRef.current.active = false;
        sendPlayerState({
          segments: localPlayerRef.current.segments,
          score: localPlayerRef.current.score,
          length: localPlayerRef.current.length,
          currentAngle: localPlayerRef.current.currentAngle,
          isBoosting: false,
          isPaused: false,
          difficulty,
          state: 'dead',
        });
        triggerGameOver('collision', localPlayerRef.current.score);
        return;
      }

      // Sync local prediction into globalGameState for crisp 60fps rendering
      gs.players[playerId].segments = [...localPlayerRef.current.segments];
      gs.players[playerId].score = localPlayerRef.current.score;
      gs.players[playerId].length = localPlayerRef.current.length;
      gs.players[playerId].currentAngle = localPlayerRef.current.currentAngle;
      gs.players[playerId].isBoosting = localPlayerRef.current.isBoosting;
      gs.players[playerId].isPaused = false;

      // Broadcast state to server at 20Hz
      const now = Date.now();
      if (now - localPlayerRef.current.lastSendTime > 50) {
        sendPlayerState({
          segments: localPlayerRef.current.segments,
          score: localPlayerRef.current.score,
          length: localPlayerRef.current.length,
          currentAngle: localPlayerRef.current.currentAngle,
          isBoosting: localPlayerRef.current.isBoosting,
          isPaused: false,
          difficulty,
          state: 'alive',
        });
        localPlayerRef.current.lastSendTime = now;
      }

      // Smooth damped camera tracking with slight speed/length zoom
      const baseZ = 24 + mobileZoomOffset;
      const boostZoom = localPlayerRef.current.isBoosting ? 3.5 : 0;
      const lengthZoom = Math.min(18, (localPlayerRef.current.length - INITIAL_LENGTH) * 0.22);
      const targetZ = Math.min(54, baseZ + lengthZoom + boostZoom);

      const camSmooth = 1 - Math.exp(-10 * delta);
      const zSmooth = 1 - Math.exp(-4.5 * delta);
      camera.position.x += (head.x - camera.position.x) * camSmooth;
      camera.position.y += (head.y - camera.position.y) * camSmooth;
      camera.position.z += (targetZ - camera.position.z) * zSmooth;
      camera.lookAt(camera.position.x, camera.position.y, 0);

      if (lightRef.current) {
        lightRef.current.position.set(camera.position.x + 12, camera.position.y - 12, 32);
        lightTarget.position.set(camera.position.x, camera.position.y, 0);
      }
    }
  });

  return (
    <>
      <ambientLight intensity={0.35} color="#a5b4fc" />
      <hemisphereLight args={['#38bdf8', '#1e1b4b', 0.45]} />

      <directionalLight
        ref={lightRef}
        target={lightTarget}
        castShadow
        intensity={1.7}
        color="#f8fafc"
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-24}
        shadow-camera-right={24}
        shadow-camera-top={24}
        shadow-camera-bottom={-24}
        shadow-camera-near={0.1}
        shadow-camera-far={90}
        shadow-bias={-0.001}
      />
      <primitive object={lightTarget} />

      {/* Obsidian Arena Floor */}
      <mesh receiveShadow position={[0, 0, -0.25]}>
        <planeGeometry args={[WORLD_SIZE + 40, WORLD_SIZE + 40]} />
        <meshStandardMaterial color="#04040a" roughness={0.85} metalness={0.2} />
      </mesh>

      {/* Futuristic Cyber Grid */}
      <Grid
        position={[0, 0, -0.1]}
        rotation={[Math.PI / 2, 0, 0]}
        args={[WORLD_SIZE, WORLD_SIZE]}
        cellSize={2}
        cellThickness={0.55}
        cellColor="#3b0764"
        sectionSize={10}
        sectionThickness={1.1}
        sectionColor="#0891b2"
        fadeDistance={115}
        fadeStrength={1.1}
      />

      <ArenaBoundaries />
      <Orbs />
      <OrbBurstSystem />

      {gameState &&
        Object.values(gameState.players).map((player) => {
          if (player.state !== 'alive' || player.segments.length === 0) return null;
          return (
            <Snake
              key={player.id}
              playerId={player.id}
              color={player.color}
              isLocal={player.id === playerId}
            />
          );
        })}
    </>
  );
}
