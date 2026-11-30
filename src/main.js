import * as THREE from 'three';
import { ChannelMesh } from './core/ChannelMesh.js';
import { AudioReactor } from './core/AudioReactor.js';
import {
  ORB_VERTEX_SHADER,
  STREAM_VERTEX_SHADER,
  GLOW_FRAGMENT_SHADER,
  STAR_VERTEX_SHADER,
  PARTICLE_FRAGMENT_SHADER
} from './shaders/particles.js';

let renderer, scene, camera;
let channelMesh, audioReactor;
let sharedUniforms;
let orbMesh, streamMesh, glowMesh, starMesh;

// Avi's exact stream pairings for up to 4 orbs: 6 streams
const STREAM_PAIRS = [
  [0, 1], [0, 2], [0, 3],
  [1, 2], [1, 3],
  [2, 3]
];

// Avi's exact vibrant color palette
const ORB_COLORS = [
  new THREE.Color('#2f55ff'), // 0: Tech Blue
  new THREE.Color('#ef3b2d'), // 1: Studio Crimson
  new THREE.Color('#ffc81a'), // 2: Learn Amber Gold
  new THREE.Color('#f3f3f1')  // 3: Paper White
];

// Spring-damper physics for smooth towing
const smoothedBlobs = new Map();

function init() {
  const container = document.getElementById('canvas-container');
  const width = window.innerWidth;
  const height = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2.0);

  renderer = new THREE.WebGLRenderer({
    antialias: false,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height);
  renderer.setClearColor(new THREE.Color('#1a1a1c')); // Avi's exact night background
  container.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  camera = new THREE.Camera();

  audioReactor = new AudioReactor((bands) => {
    if (channelMesh && channelMesh.isMaster) {
      channelMesh.broadcastAudio(bands);
    }
  });

  channelMesh = new ChannelMesh();

  // 4 Blob uniform vectors (x, y, radius, on)
  const uBlob = Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0));

  sharedUniforms = {
    uBlob: { value: uBlob },
    uColor: { value: ORB_COLORS },
    uOrigin: { value: new THREE.Vector2(0, 0) },
    uView: { value: new THREE.Vector2(width, height) },
    uTime: { value: 0 },
    uDpr: { value: dpr }
  };

  const createMaterial = (vShader, extraUniforms = {}) => new THREE.ShaderMaterial({
    vertexShader: vShader,
    fragmentShader: PARTICLE_FRAGMENT_SHADER,
    uniforms: { ...sharedUniforms, ...extraUniforms },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const randFloatArray = (len) => Float32Array.from({ length: len }, () => Math.random());

  // 1. FULL-SCREEN VOLUMETRIC GLOW PASS (The secret to the soft glowing ball)
  const glowMat = new THREE.ShaderMaterial({
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: GLOW_FRAGMENT_SHADER,
    uniforms: sharedUniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  glowMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), glowMat);

  // 2. FIXED MONITOR STARFIELD
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(2600 * 3), 3));
  starGeo.setAttribute('aSeed', new THREE.BufferAttribute(randFloatArray(2600 * 4), 4));
  starMesh = new THREE.Points(starGeo, createMaterial(STAR_VERTEX_SHADER));

  // 3. 36,000 ORB PARTICLES (9,000 per orb * 4 orbs)
  const orbGeo = new THREE.BufferGeometry();
  orbGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(36000 * 3), 3));
  orbGeo.setAttribute('aBlob', new THREE.BufferAttribute(
    Float32Array.from({ length: 36000 }, (_, i) => Math.floor(i / 9000)),
    1
  ));
  orbGeo.setAttribute('aSeed', new THREE.BufferAttribute(randFloatArray(36000 * 4), 4));
  orbMesh = new THREE.Points(orbGeo, createMaterial(ORB_VERTEX_SHADER));

  // 4. 30,000 STREAM PARTICLES (5,000 per stream * 6 streams)
  const streamTotal = 5000 * STREAM_PAIRS.length;
  const streamGeo = new THREE.BufferGeometry();
  streamGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(streamTotal * 3), 3));
  streamGeo.setAttribute('aPair', new THREE.BufferAttribute(
    Float32Array.from({ length: streamTotal * 2 }, (_, i) => {
      const pairIdx = Math.floor(i / 2 / 5000);
      return STREAM_PAIRS[pairIdx][i % 2];
    }),
    2
  ));
  streamGeo.setAttribute('aSeed', new THREE.BufferAttribute(randFloatArray(streamTotal * 4), 4));
  streamGeo.setAttribute('aLane', new THREE.BufferAttribute(randFloatArray(streamTotal * 2), 2));
  streamMesh = new THREE.Points(streamGeo, createMaterial(STREAM_VERTEX_SHADER, {
    uSpeed: { value: 0.16 }
  }));

  // Add all layers to scene with explicit render orders
  const layers = [glowMesh, starMesh, streamMesh, orbMesh];
  layers.forEach((obj, idx) => {
    obj.frustumCulled = false;
    obj.renderOrder = idx;
    scene.add(obj);
  });

  setupUI();
  setupEvents();

  animate(performance.now());
}

function setupUI() {
  const openBtn = document.getElementById('btn-open-window');
  const audioBtn = document.getElementById('btn-audio');

  if (openBtn) {
    openBtn.addEventListener('click', () => {
      const availW = window.screen.availWidth;
      const availH = window.screen.availHeight;
      const w = Math.min(720, Math.round(availW / 2.3));
      const h = Math.min(720, Math.round(availH * 0.75));

      const left = (availW - (window.screenX + window.outerWidth) > w)
        ? window.screenX + window.outerWidth + 24
        : Math.max(0, window.screenX - w - 24);
      const top = Math.max(0, window.screenY + 40);

      window.open(window.location.href, `entangled-${Date.now()}`, `popup,width=${w},height=${h},left=${left},top=${top}`);
    });
  }

  if (audioBtn) {
    audioBtn.addEventListener('click', () => {
      const active = audioReactor.toggle();
      if (active) {
        audioBtn.classList.add('active');
        audioBtn.innerText = 'SOUND: ACTIVE';
      } else {
        audioBtn.classList.remove('active');
        audioBtn.innerText = 'ENABLE SOUND';
      }
    });
  }
}

function setupEvents() {
  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.0);
    renderer.setSize(w, h, false);
    renderer.setPixelRatio(dpr);

    sharedUniforms.uView.value.set(w, h);
    sharedUniforms.uDpr.value = dpr;
  });
}

let lastTime = performance.now();

function animate(time) {
  requestAnimationFrame(animate);

  const dt = Math.min((time - lastTime) * 0.001, 0.1);
  lastTime = time;

  // Real-time per-frame coordinate change broadcast at native monitor refresh rate (144Hz / 240Hz)
  channelMesh.checkAndBroadcast(false);

  const currentRect = channelMesh.getCurrentRect();

  // Collect and sort windows by open time (oldest gets Blue, next Red, Yellow, Paper)
  const allWindows = [
    { id: channelMesh.id, born: channelMesh.openTime, rect: currentRect },
    ...Array.from(channelMesh.peers.values()).map(p => ({
      id: p.id,
      born: p.openTime,
      rect: p.rect
    }))
  ];

  allWindows.sort((a, b) => a.born - b.born || (a.id < b.id ? -1 : 1));
  const activeWindows = allWindows.slice(0, 4);

  // Smooth towing spring physics (1 - exp(-dt * 7))
  const smoothFactor = 1.0 - Math.exp(-dt * 7.0);
  const activeIds = new Set(activeWindows.map(w => w.id));

  for (const id of smoothedBlobs.keys()) {
    if (!activeIds.has(id)) smoothedBlobs.delete(id);
  }

  const uBlob = sharedUniforms.uBlob.value;

  activeWindows.forEach((win, idx) => {
    const targetX = win.rect.x + win.rect.w / 2;
    const targetY = win.rect.y + win.rect.h / 2;
    const targetR = Math.max(70, Math.min(210, 0.22 * Math.min(win.rect.w, win.rect.h)));

    let blob = smoothedBlobs.get(win.id);
    if (!blob) {
      blob = { x: targetX, y: targetY, r: targetR, on: 0 };
      smoothedBlobs.set(win.id, blob);
    }

    blob.x += (targetX - blob.x) * smoothFactor;
    blob.y += (targetY - blob.y) * smoothFactor;
    blob.r += (targetR - blob.r) * smoothFactor;
    blob.on += (1.0 - blob.on) * (1.0 - Math.exp(-2.5 * dt));

    uBlob[idx].set(blob.x, blob.y, blob.r, blob.on);
  });

  // Deactivate unused slots
  for (let i = activeWindows.length; i < 4; i++) {
    uBlob[i].w = 0.0;
  }

  // Update uniforms
  sharedUniforms.uOrigin.value.set(currentRect.x, currentRect.y);
  sharedUniforms.uView.value.set(currentRect.w, currentRect.h);

  // Audio reactivity modulating stream speed and particle excitation
  const audioBands = channelMesh.isMaster ? audioReactor.update(time) : channelMesh.audioUniforms;
  const bass = audioBands[0];
  const speed = 0.16 + bass * 0.12;
  streamMesh.material.uniforms.uSpeed.value = speed;

  const wallClock = (performance.timeOrigin + time) % 3600000;
  sharedUniforms.uTime.value = wallClock * 0.001;

  renderer.render(scene, camera);
}

window.addEventListener('DOMContentLoaded', init);
