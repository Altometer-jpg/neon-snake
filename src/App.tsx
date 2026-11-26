/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { useEffect, useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import * as THREE from 'three';
import { GameScene } from './components/GameScene';
import { useGameStore } from './store/gameStore';
import { UI } from './components/UI';

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export default function App() {
  const { connect } = useGameStore();
  const [contextLost, setContextLost] = useState(false);
  const isSoftwareGl = useMemo(() => detectSoftwareWebGL(), []);

  useEffect(() => {
    connect();
  }, [connect]);

  return (
    <div className="w-screen h-dvh bg-[#04040a] overflow-hidden relative">
      <Canvas
        shadows={!isSoftwareGl}
        dpr={isSoftwareGl ? 1 : [1, 2]}
        camera={{ position: [0, 0, 42], fov: 60 }}
        gl={{
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.15,
        }}
        onCreated={({ gl }) => {
          const canvas = gl.domElement;
          canvas.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            setContextLost(true);
          });
          canvas.addEventListener('webglcontextrestored', () => {
            setContextLost(false);
          });
        }}
      >
        <color attach="background" args={['#04040a']} />
        <fogExp2 attach="fog" args={['#04040a', 0.006]} />
        <GameScene />
        {!isSoftwareGl && (
          <EffectComposer>
            <Bloom
              luminanceThreshold={1.15}
              mipmapBlur
              intensity={1.35}
            />
          </EffectComposer>
        )}
      </Canvas>

      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#04040a]/95 z-50">
          <div className="text-center px-6 py-4 rounded-2xl border border-cyan-500/30 bg-[#080814]">
            <p className="font-[family-name:var(--font-display)] text-lg font-bold text-cyan-300">
              Restoring Graphics Context
            </p>
            <p className="text-sm text-slate-400 mt-1">
              Please wait a moment while the WebGL arena reinitializes.
            </p>
          </div>
        </div>
      )}

      <UI />
    </div>
  );
}
