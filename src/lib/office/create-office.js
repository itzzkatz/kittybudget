/* eslint-disable */
// Adapted from Office Kitty (Three.js diorama + Web Audio retro desk radio)
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const damp = (current, target, lambda, dt) => current + (target - current) * (1 - Math.exp(-lambda * dt));

export function mountKittyOffice({
  canvas,
  container: stage,
  onObjectClick,
  onRadioChange,
  initialPanelOffset = 0,
}) {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
  const reactionBridge = { trigger: null };

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarsePointer ? 1.65 : 1.9));
  renderer.setClearColor('#e4ddcb', 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e4ddcb');

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 80);
  const cameraTarget = new THREE.Vector3(0, 2.06, 0.2);
  const baseElevation = 0.055;
  let cameraRadius = 13;
  let aspect = 1;

  const view = {
    yaw: 0,
    pitch: 0,
    targetYaw: 0,
    targetPitch: 0,
    dragging: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    startYaw: 0,
    startPitch: 0,
    moved: false,
  };
  const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };

  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

  function canvasRoundedRect(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }

  function makeSkyTexture() {
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 1024;
    skyCanvas.height = 640;
    const ctx = skyCanvas.getContext('2d');

    const gradient = ctx.createLinearGradient(0, 0, 0, skyCanvas.height);
    gradient.addColorStop(0, '#72b7df');
    gradient.addColorStop(0.48, '#b5d9e8');
    gradient.addColorStop(0.76, '#ffd7ab');
    gradient.addColorStop(1, '#f4ad68');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, skyCanvas.width, skyCanvas.height);

    const sunGlow = ctx.createRadialGradient(205, 385, 5, 205, 385, 180);
    sunGlow.addColorStop(0, 'rgba(255, 242, 198, 0.98)');
    sunGlow.addColorStop(0.28, 'rgba(255, 224, 165, 0.72)');
    sunGlow.addColorStop(1, 'rgba(255, 203, 130, 0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, skyCanvas.width, skyCanvas.height);

    ctx.fillStyle = '#ffe7b1';
    ctx.beginPath();
    ctx.arc(205, 385, 50, 0, Math.PI * 2);
    ctx.fill();

    function softCloud(x, y, scale) {
      const puffs = [
        [-0.7, 0.15, 0.55],
        [-0.25, -0.08, 0.78],
        [0.3, 0.02, 0.7],
        [0.76, 0.18, 0.45],
        [0.02, 0.28, 0.6],
      ];
      puffs.forEach(([px, py, radius]) => {
        const cx = x + px * scale * 100;
        const cy = y + py * scale * 100;
        const r = radius * scale * 90;
        const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        glow.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
        glow.addColorStop(0.55, 'rgba(255, 255, 255, 0.22)');
        glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    softCloud(170, 155, 1.35);
    softCloud(790, 175, 1.05);
    softCloud(490, 92, 0.78);
    softCloud(920, 295, 0.65);

    let seed = 9187;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let layer = 0; layer < 2; layer += 1) {
      let x = -30;
      while (x < 1050) {
        const width = 34 + random() * 70;
        const height = 70 + random() * (layer === 0 ? 145 : 190);
        const top = skyCanvas.height - height - (layer === 0 ? 45 : 0);
        ctx.fillStyle = layer === 0 ? 'rgba(66, 103, 122, 0.72)' : 'rgba(33, 62, 82, 0.94)';
        ctx.fillRect(x, top, width, height);
        if (layer === 1) {
          for (let wy = top + 16; wy < skyCanvas.height - 18; wy += 24) {
            for (let wx = x + 9; wx < x + width - 9; wx += 15) {
              if (random() > 0.54) {
                ctx.fillStyle = random() > 0.26 ? 'rgba(255, 212, 143, 0.56)' : 'rgba(255, 238, 195, 0.32)';
                ctx.fillRect(wx, wy, 5, 8);
              }
            }
          }
        }
        x += width + 9 + random() * 17;
      }
    }

    const texture = new THREE.CanvasTexture(skyCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(maxAnisotropy, 8);
    return texture;
  }

  function makeWallTexture() {
    const wallCanvas = document.createElement('canvas');
    wallCanvas.width = 256;
    wallCanvas.height = 256;
    const ctx = wallCanvas.getContext('2d');
    ctx.fillStyle = '#ead7b7';
    ctx.fillRect(0, 0, 256, 256);

    let seed = 4409;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let y = 0; y < 256; y += 5) {
      ctx.fillStyle = y % 10 === 0 ? 'rgba(255, 255, 255, 0.035)' : 'rgba(70, 51, 35, 0.025)';
      ctx.fillRect(0, y, 256, 1);
    }
    for (let i = 0; i < 700; i += 1) {
      ctx.fillStyle = random() > 0.5 ? 'rgba(255, 250, 235, 0.055)' : 'rgba(82, 59, 41, 0.045)';
      const size = 1 + random() * 2;
      ctx.fillRect(random() * 256, random() * 256, size, size);
    }

    const texture = new THREE.CanvasTexture(wallCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(6, 5);
    texture.anisotropy = Math.min(maxAnisotropy, 6);
    return texture;
  }

  function makeLaptopTexture() {
    const laptopCanvas = document.createElement('canvas');
    laptopCanvas.width = 640;
    laptopCanvas.height = 360;
    const ctx = laptopCanvas.getContext('2d');

    ctx.fillStyle = '#0f2638';
    ctx.fillRect(0, 0, 640, 360);

    ctx.fillStyle = '#173a53';
    ctx.fillRect(0, 0, 640, 32);
    [18, 34, 50].forEach((x, index) => {
      ctx.fillStyle = ['#e85a4f', '#f2bf59', '#73c58c'][index];
      ctx.beginPath();
      ctx.arc(x, 16, 5, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = '#f7e8ca';
    ctx.font = '700 15px Arial, sans-serif';
    ctx.fillText('DESK / TODAY', 76, 21);
    ctx.fillStyle = 'rgba(247, 232, 202, 0.55)';
    ctx.font = '500 12px Arial, sans-serif';
    ctx.fillText('9:41 AM', 540, 21);

    ctx.fillStyle = '#112b3e';
    ctx.fillRect(0, 32, 104, 328);
    ctx.fillStyle = 'rgba(247, 232, 202, 0.5)';
    ctx.font = '600 12px Arial, sans-serif';
    ctx.fillText('INBOX', 18, 64);
    ctx.fillStyle = 'rgba(247, 232, 202, 0.24)';
    ['Today', 'Later', 'Team', 'Notes'].forEach((label, index) => {
      ctx.fillText(label, 18, 94 + index * 28);
    });
    ctx.fillStyle = '#e45a4f';
    canvasRoundedRect(ctx, 18, 184, 68, 24, 7);
    ctx.fill();

    ctx.fillStyle = '#f7e8ca';
    ctx.font = '700 20px Arial, sans-serif';
    ctx.fillText("Today's desk", 128, 68);

    canvasRoundedRect(ctx, 128, 84, 326, 168, 14);
    ctx.fillStyle = '#f4e4c4';
    ctx.fill();
    ctx.fillStyle = '#2a3f50';
    ctx.font = '700 16px Arial, sans-serif';
    ctx.fillText('REPLY QUEUE', 148, 114);
    ctx.fillStyle = '#b53630';
    ctx.font = '700 40px Arial, sans-serif';
    ctx.fillText('12', 148, 166);
    ctx.fillStyle = '#6a5b4f';
    ctx.font = '500 13px Arial, sans-serif';
    ctx.fillText('short replies first', 204, 161);

    const bars = [40, 62, 50, 82, 70, 96, 86];
    bars.forEach((height, index) => {
      ctx.fillStyle = index === 5 ? '#e3574c' : '#d49b4d';
      canvasRoundedRect(ctx, 160 + index * 34, 224 - height, 18, height, 4);
      ctx.fill();
    });

    canvasRoundedRect(ctx, 474, 84, 140, 112, 14);
    ctx.fillStyle = '#21485f';
    ctx.fill();
    ctx.fillStyle = '#f7e8ca';
    ctx.font = '700 14px Arial, sans-serif';
    ctx.fillText('FOCUS', 492, 110);
    ctx.font = '700 30px Arial, sans-serif';
    ctx.fillStyle = '#f2bf59';
    ctx.fillText('25:00', 492, 150);
    ctx.fillStyle = 'rgba(247, 232, 202, 0.55)';
    ctx.font = '500 11px Arial, sans-serif';
    ctx.fillText('one tab only', 492, 174);

    ['Follow up with design', 'Send revised timeline', 'Book the 1:1'].forEach((label, index) => {
      const y = 280 + index * 27;
      ctx.fillStyle = index === 0 ? '#e3574c' : 'rgba(247, 232, 202, 0.16)';
      ctx.beginPath();
      ctx.arc(142, y - 4, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(247, 232, 202, 0.78)';
      ctx.font = '500 12px Arial, sans-serif';
      ctx.fillText(label, 156, y);
    });

    const texture = new THREE.CanvasTexture(laptopCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(maxAnisotropy, 8);
    return texture;
  }

  function makePhoneTexture() {
    const phoneCanvas = document.createElement('canvas');
    phoneCanvas.width = 256;
    phoneCanvas.height = 420;
    const ctx = phoneCanvas.getContext('2d');

    const gradient = ctx.createLinearGradient(0, 0, 256, 420);
    gradient.addColorStop(0, '#1d3b58');
    gradient.addColorStop(0.55, '#11263b');
    gradient.addColorStop(1, '#0a1624');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 420);

    ctx.fillStyle = 'rgba(255, 244, 220, 0.78)';
    ctx.font = '600 13px Arial, sans-serif';
    ctx.fillText('9:41', 20, 24);
    ctx.fillText('▮▮', 216, 24);

    ctx.fillStyle = '#fff4dc';
    ctx.font = '500 58px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('9:41', 128, 118);
    ctx.font = '500 14px Arial, sans-serif';
    ctx.fillStyle = 'rgba(255, 244, 220, 0.72)';
    ctx.fillText('Tuesday, on the clock', 128, 146);
    ctx.textAlign = 'left';

    [
      ['Kitty', 'Lunch at 12:30? I booked the quiet table.', '#f2bf59'],
      ['Calendar', 'Focus block starts in 10 minutes.', '#7fc7e5'],
      ['Inbox', '3 messages that can be one reply.', '#e85a4f'],
    ].forEach(([title, body, dotColor], index) => {
      const y = 182 + index * 68;
      canvasRoundedRect(ctx, 16, y, 224, 54, 13);
      ctx.fillStyle = 'rgba(255, 248, 232, 0.13)';
      ctx.fill();
      ctx.fillStyle = dotColor;
      ctx.beginPath();
      ctx.arc(34, y + 20, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff4dc';
      ctx.font = '700 12px Arial, sans-serif';
      ctx.fillText(title, 48, y + 18);
      ctx.fillStyle = 'rgba(255, 244, 220, 0.68)';
      ctx.font = '500 10px Arial, sans-serif';
      ctx.fillText(body, 48, y + 36);
    });

    ctx.fillStyle = '#e34a40';
    ctx.beginPath();
    ctx.arc(212, 42, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff4dc';
    ctx.font = '700 11px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('3', 212, 46);

    const texture = new THREE.CanvasTexture(phoneCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(maxAnisotropy, 8);
    return texture;
  }

  function makeStampTexture() {
    const stampCanvas = document.createElement('canvas');
    stampCanvas.width = 256;
    stampCanvas.height = 256;
    const ctx = stampCanvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(188, 47, 42, 0.88)';
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.arc(128, 128, 94, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(128, 128, 76, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.moveTo(82, 130);
    ctx.lineTo(114, 160);
    ctx.lineTo(176, 94);
    ctx.stroke();
    ctx.fillStyle = 'rgba(188, 47, 42, 0.88)';
    ctx.font = '700 21px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('APPROVED', 128, 220);
    const texture = new THREE.CanvasTexture(stampCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(maxAnisotropy, 8);
    return texture;
  }

  function makeSteamTexture() {
    const steamCanvas = document.createElement('canvas');
    steamCanvas.width = 128;
    steamCanvas.height = 128;
    const ctx = steamCanvas.getContext('2d');
    const gradient = ctx.createRadialGradient(64, 64, 2, 64, 64, 60);
    gradient.addColorStop(0, 'rgba(255, 252, 243, 0.92)');
    gradient.addColorStop(0.35, 'rgba(255, 250, 238, 0.42)');
    gradient.addColorStop(1, 'rgba(255, 250, 238, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
    const texture = new THREE.CanvasTexture(steamCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  const materials = {
    white: new THREE.MeshStandardMaterial({ color: '#fff8eb', roughness: 0.62 }),
    eye: new THREE.MeshStandardMaterial({ color: '#241d1a', roughness: 0.22 }),
    nose: new THREE.MeshStandardMaterial({ color: '#f3ba43', roughness: 0.36 }),
    blush: new THREE.MeshStandardMaterial({
      color: '#ef9dab',
      roughness: 0.85,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
    earPink: new THREE.MeshStandardMaterial({ color: '#f2a3ad', roughness: 0.76 }),
    bow: new THREE.MeshStandardMaterial({ color: '#e3473d', roughness: 0.44 }),
    bowShade: new THREE.MeshStandardMaterial({ color: '#c53630', roughness: 0.48 }),
    suit: new THREE.MeshStandardMaterial({ color: '#213952', roughness: 0.82 }),
    suitShade: new THREE.MeshStandardMaterial({ color: '#162b42', roughness: 0.86 }),
    shirt: new THREE.MeshStandardMaterial({ color: '#fff9ec', roughness: 0.72 }),
    tie: new THREE.MeshStandardMaterial({ color: '#df4037', roughness: 0.5 }),
    chair: new THREE.MeshStandardMaterial({ color: '#d58fa0', roughness: 0.86 }),
    wood: new THREE.MeshStandardMaterial({ color: '#9f623d', roughness: 0.8 }),
    woodLight: new THREE.MeshStandardMaterial({ color: '#c18a5d', roughness: 0.82 }),
    woodDark: new THREE.MeshStandardMaterial({ color: '#573826', roughness: 0.84 }),
    wall: new THREE.MeshStandardMaterial({
      map: makeWallTexture(),
      color: '#ffffff',
      roughness: 0.95,
    }),
    wainscot: new THREE.MeshStandardMaterial({ color: '#8fa38e', roughness: 0.92 }),
    floor: new THREE.MeshStandardMaterial({ color: '#6e4c38', roughness: 0.93 }),
    paper: new THREE.MeshStandardMaterial({ color: '#f5e5c7', roughness: 0.86 }),
    paperLight: new THREE.MeshStandardMaterial({ color: '#fff9ec', roughness: 0.84 }),
    ink: new THREE.MeshStandardMaterial({ color: '#2a2b2d', roughness: 0.7 }),
    inkSoft: new THREE.MeshStandardMaterial({ color: '#9c8d7e', roughness: 0.85 }),
    gold: new THREE.MeshStandardMaterial({ color: '#e8b653', roughness: 0.3, metalness: 0.55 }),
    brass: new THREE.MeshStandardMaterial({ color: '#b78b3f', roughness: 0.32, metalness: 0.7 }),
    silver: new THREE.MeshStandardMaterial({ color: '#cfd3d3', roughness: 0.34, metalness: 0.55 }),
    silverLight: new THREE.MeshStandardMaterial({ color: '#e4e6e4', roughness: 0.4, metalness: 0.4 }),
    darkMetal: new THREE.MeshStandardMaterial({ color: '#25313b', roughness: 0.42, metalness: 0.5 }),
    key: new THREE.MeshStandardMaterial({ color: '#425563', roughness: 0.5, metalness: 0.2 }),
    laptopLid: new THREE.MeshStandardMaterial({ color: '#c9cfce', roughness: 0.38, metalness: 0.52 }),
    laptopGlow: new THREE.MeshStandardMaterial({ color: '#f2bf59', roughness: 0.5, emissive: '#e7aa45', emissiveIntensity: 0.35 }),
    mug: new THREE.MeshStandardMaterial({ color: '#df473f', roughness: 0.42 }),
    mugInside: new THREE.MeshStandardMaterial({ color: '#8f2f2c', roughness: 0.72, side: THREE.BackSide }),
    coffee: new THREE.MeshStandardMaterial({ color: '#4c2e1e', roughness: 0.28 }),
    pot: new THREE.MeshStandardMaterial({ color: '#c37352', roughness: 0.8 }),
    leaf: new THREE.MeshStandardMaterial({ color: '#5e8a56', roughness: 0.74, side: THREE.DoubleSide }),
    leafLight: new THREE.MeshStandardMaterial({ color: '#83a66d', roughness: 0.76, side: THREE.DoubleSide }),
    stem: new THREE.MeshStandardMaterial({ color: '#53734d', roughness: 0.8 }),
    cork: new THREE.MeshStandardMaterial({ color: '#c18c5d', roughness: 0.96 }),
    bookRed: new THREE.MeshStandardMaterial({ color: '#b94138', roughness: 0.82 }),
    bookNavy: new THREE.MeshStandardMaterial({ color: '#253e58', roughness: 0.82 }),
    bookGold: new THREE.MeshStandardMaterial({ color: '#c19143', roughness: 0.82 }),
    bookCream: new THREE.MeshStandardMaterial({ color: '#ecdcbd', roughness: 0.84 }),
    bookMint: new THREE.MeshStandardMaterial({ color: '#7e9f8d', roughness: 0.84 }),
    phoneBody: new THREE.MeshStandardMaterial({ color: '#1b252e', roughness: 0.38, metalness: 0.45 }),
    phoneEdge: new THREE.MeshStandardMaterial({ color: '#68747c', roughness: 0.36, metalness: 0.55 }),
    lampShade: new THREE.MeshStandardMaterial({
      color: '#4e8f79',
      roughness: 0.34,
      metalness: 0.08,
      emissive: '#f1b25c',
      emissiveIntensity: 0.32,
    }),
    lampGlow: new THREE.MeshBasicMaterial({ color: '#ffe1a4', toneMapped: false }),
    dark: new THREE.MeshStandardMaterial({ color: '#2e3337', roughness: 0.65 }),
    radioCase: new THREE.MeshStandardMaterial({ color: '#d39d48', roughness: 0.56 }),
    radioFace: new THREE.MeshStandardMaterial({ color: '#f0dfbf', roughness: 0.68 }),
    radioGrille: new THREE.MeshStandardMaterial({ color: '#5d4738', roughness: 0.62, metalness: 0.18 }),
    radioTrim: new THREE.MeshStandardMaterial({ color: '#4b352a', roughness: 0.64 }),
    radioDial: new THREE.MeshStandardMaterial({ color: '#ead4aa', roughness: 0.58 }),
    radioKnob: new THREE.MeshStandardMaterial({ color: '#2d3133', roughness: 0.42, metalness: 0.22 }),
    radioButton: new THREE.MeshStandardMaterial({ color: '#2f393c', roughness: 0.46, metalness: 0.2 }),
    radioAntenna: new THREE.MeshStandardMaterial({ color: '#d4d6d2', roughness: 0.34, metalness: 0.66 }),
    radioIcon: new THREE.MeshBasicMaterial({ color: '#f9e8c7', toneMapped: false }),
    radioPipOn: new THREE.MeshBasicMaterial({ color: '#ffd27d', toneMapped: false }),
    radioPipOff: new THREE.MeshBasicMaterial({ color: '#735b44', toneMapped: false }),
    radioLed: new THREE.MeshBasicMaterial({ color: '#694a39', toneMapped: false }),
    radioTuningLine: new THREE.MeshBasicMaterial({ color: '#b64137', toneMapped: false }),
    radioHit: new THREE.MeshBasicMaterial({ visible: false }),
  };

  const outlineMaterial = new THREE.MeshBasicMaterial({
    color: '#35241f',
    side: THREE.BackSide,
    toneMapped: false,
  });

  const unitSphere = new THREE.SphereGeometry(1, 28, 20);

  function addMesh(parent, geometry, material, x = 0, y = 0, z = 0, options = {}) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    if (options.rotation) object.rotation.set(...options.rotation);
    if (options.scale) object.scale.set(...options.scale);
    object.castShadow = options.castShadow ?? true;
    object.receiveShadow = options.receiveShadow ?? false;
    parent.add(object);
    return object;
  }

  function box(parent, width, height, depth, radius, material, x, y, z, options = {}) {
    const safeRadius = Math.max(0.001, Math.min(radius, width / 2 - 0.001, height / 2 - 0.001, depth / 2 - 0.001));
    const geometry = new RoundedBoxGeometry(width, height, depth, options.segments ?? 3, safeRadius);
    return addMesh(parent, geometry, material, x, y, z, options);
  }

  function oval(parent, rx, ry, rz, material, x, y, z, options = {}) {
    return addMesh(parent, unitSphere, material, x, y, z, {
      ...options,
      scale: [rx, ry, rz],
    });
  }

  function addOutline(meshObject, grow = 1.02) {
    const outline = new THREE.Mesh(meshObject.geometry, outlineMaterial);
    outline.scale.setScalar(grow);
    outline.castShadow = false;
    outline.receiveShadow = false;
    meshObject.add(outline);
    return outline;
  }

  const skyTexture = makeSkyTexture();
  const wallFinish = new THREE.MeshBasicMaterial({ map: materials.wall.map, color: '#fbf3e4' });
  const wainscotFinish = new THREE.MeshBasicMaterial({ color: '#c6d0bd' });
  const trimFinish = new THREE.MeshBasicMaterial({ color: '#6a4630' });
  const laptopTexture = makeLaptopTexture();
  const phoneTexture = makePhoneTexture();
  const stampTexture = makeStampTexture();
  const steamTexture = makeSteamTexture();

  // Lighting: warm late-afternoon key, cool window fill and a small practical lamp.
  const hemisphere = new THREE.HemisphereLight('#ffe8c9', '#6f6056', 1.45);
  scene.add(hemisphere);

  const ambient = new THREE.AmbientLight('#fff0da', 0.38);
  scene.add(ambient);

  const keyLight = new THREE.DirectionalLight('#ffd6ae', 2.7);
  keyLight.position.set(-6.2, 9.5, 8.4);
  keyLight.target.position.set(0, 2.1, 0.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -8.5;
  keyLight.shadow.camera.right = 8.5;
  keyLight.shadow.camera.top = 8.5;
  keyLight.shadow.camera.bottom = -7.5;
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 28;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.028;
  scene.add(keyLight, keyLight.target);

  const windowFill = new THREE.DirectionalLight('#9dd0ec', 1.15);
  windowFill.position.set(6.5, 5.2, 4.5);
  scene.add(windowFill);

  const lampLight = new THREE.PointLight('#ffb45f', 6.5, 5.6, 2);
  lampLight.position.set(2.86, 2.06 - 0.3, 1.18);
  scene.add(lampLight);

  // Room shell.
  const room = new THREE.Group();
  scene.add(room);

  box(room, 24, 14, 0.3, 0.08, wallFinish, 0, 3.2, -3.58, {
    castShadow: false,
    receiveShadow: true,
    segments: 4,
  });

  box(room, 24, 2.2, 0.16, 0.05, wainscotFinish, 0, 0.77, -3.38, {
    castShadow: false,
    receiveShadow: true,
  });
  box(room, 24, 0.13, 0.24, 0.045, trimFinish, 0, 1.9, -3.28, {
    castShadow: false,
    receiveShadow: true,
  });
  box(room, 24, 0.18, 0.24, 0.04, trimFinish, 0, -0.25, -3.3, {
    castShadow: false,
    receiveShadow: true,
  });

  for (let x = -11; x <= 11; x += 2) {
    box(room, 0.045, 2.2, 0.035, 0.014, trimFinish, x, 0.77, -3.295, {
      castShadow: false,
      receiveShadow: false,
      segments: 2,
    });
  }

  box(room, 26, 0.16, 22, 0.08, materials.floor, 0, -0.42, -1.0, {
    castShadow: false,
    receiveShadow: true,
    segments: 3,
  });

  // Left and right side walls, finished exactly like the back wall so the room
  // reads as one uniform paint + sage wainscoting + wood trim all the way round.
  // Each side wall starts inside the back wall so the corners have no gaps.
  {
    const sideInnerX = 12;
    const sideThickness = 0.3;
    const sideBackZ = -3.7;
    const sideFrontZ = 40;
    const sideDepth = sideFrontZ - sideBackZ;
    const sideCenterZ = (sideFrontZ + sideBackZ) / 2;
    [-1, 1].forEach((side) => {
      const wallX = side * (sideInnerX + sideThickness / 2);
      box(room, sideThickness, 14, sideDepth, 0.08, wallFinish, wallX, 3.2, sideCenterZ, {
        castShadow: false,
        receiveShadow: true,
        segments: 2,
      });
      // Trim pieces sit just proud of the inner face, matching the back wall offsets.
      const inner = (offset) => side * (sideInnerX - offset);
      box(room, 0.16, 2.2, sideDepth, 0.05, wainscotFinish, inner(0.05), 0.77, sideCenterZ, {
        castShadow: false,
        receiveShadow: true,
      });
      box(room, 0.24, 0.13, sideDepth, 0.045, trimFinish, inner(0.14), 1.9, sideCenterZ, {
        castShadow: false,
        receiveShadow: true,
      });
      box(room, 0.24, 0.18, sideDepth, 0.04, trimFinish, inner(0.14), -0.25, sideCenterZ, {
        castShadow: false,
        receiveShadow: true,
      });
      for (let z = -1; z <= sideFrontZ; z += 2) {
        box(room, 0.035, 2.2, 0.045, 0.014, trimFinish, inner(0.135), 0.77, z, {
          castShadow: false,
          receiveShadow: false,
          segments: 2,
        });
      }
    });
  }

  // The big office window behind Kitty.
  const windowGroup = new THREE.Group();
  room.add(windowGroup);

  const skyMaterial = new THREE.MeshBasicMaterial({
    map: skyTexture,
    toneMapped: false,
  });
  const skyPane = addMesh(windowGroup, new THREE.PlaneGeometry(6.7, 3.95), skyMaterial, 0, 4.15, -3.37, {
    castShadow: false,
    receiveShadow: false,
  });
  skyPane.name = 'officeWindowSky';
  skyPane.userData.action = 'window';
  skyPane.userData.interactive = true;

  const frameZ = -3.27;
  box(windowGroup, 7.08, 0.17, 0.18, 0.05, materials.woodDark, 0, 6.23, frameZ, {
    castShadow: false,
    receiveShadow: true,
  });
  box(windowGroup, 7.08, 0.17, 0.18, 0.05, materials.woodDark, 0, 2.07, frameZ, {
    castShadow: false,
    receiveShadow: true,
  });
  box(windowGroup, 0.18, 4.36, 0.18, 0.05, materials.woodDark, -3.53, 4.15, frameZ, {
    castShadow: false,
    receiveShadow: true,
  });
  box(windowGroup, 0.18, 4.36, 0.18, 0.05, materials.woodDark, 3.53, 4.15, frameZ, {
    castShadow: false,
    receiveShadow: true,
  });

  box(windowGroup, 0.11, 4.16, 0.11, 0.04, materials.woodDark, -2.22, 4.15, -3.29, {
    castShadow: false,
    receiveShadow: true,
  });
  box(windowGroup, 0.11, 4.16, 0.11, 0.04, materials.woodDark, 2.22, 4.15, -3.29, {
    castShadow: false,
    receiveShadow: true,
  });
  box(windowGroup, 6.9, 0.1, 0.11, 0.04, materials.woodDark, 0, 5.32, -3.29, {
    castShadow: false,
    receiveShadow: true,
  });
  box(windowGroup, 7.24, 0.14, 0.4, 0.055, materials.woodLight, 0, 1.99, -3.07, {
    castShadow: false,
    receiveShadow: true,
  });

  // Pinboard on the right wall.
  const pinboard = new THREE.Group();
  pinboard.position.set(4.97, 4.48, -3.21);
  room.add(pinboard);
  box(pinboard, 2.68, 2.28, 0.15, 0.07, materials.woodDark, 0, 0, 0, {
    castShadow: false,
    receiveShadow: true,
  });
  box(pinboard, 2.4, 2.0, 0.045, 0.035, materials.cork, 0, 0, 0.085, {
    castShadow: false,
    receiveShadow: true,
  });

  function addPinNote(x, y, width, height, colorMaterial, rotation, lineCount) {
    const note = new THREE.Group();
    note.position.set(x, y, 0.12);
    note.rotation.z = rotation;
    pinboard.add(note);
    box(note, width, height, 0.018, 0.025, colorMaterial, 0, 0, 0, {
      castShadow: false,
      receiveShadow: false,
      segments: 2,
    });
    for (let index = 0; index < lineCount; index += 1) {
      box(note, width * 0.62, 0.018, 0.014, 0.007, materials.inkSoft, -width * 0.09, height * (0.19 - index * 0.14), 0.014, {
        castShadow: false,
        receiveShadow: false,
        segments: 2,
      });
    }
    oval(note, 0.038, 0.038, 0.024, materials.bow, 0, height / 2 - 0.08, 0.03, {
      castShadow: false,
      receiveShadow: false,
    });
  }

  addPinNote(-0.68, 0.46, 0.68, 0.64, materials.paperLight, 0.06, 3);
  addPinNote(0.1, 0.54, 0.72, 0.54, materials.brass, -0.04, 2);
  addPinNote(-0.42, -0.45, 0.74, 0.58, materials.paper, -0.05, 2);
  addPinNote(0.56, -0.38, 0.62, 0.7, materials.chair, 0.07, 3);
  box(pinboard, 0.9, 0.16, 0.03, 0.025, materials.paperLight, 0.56, -0.38, 0.15, {
    castShadow: false,
    receiveShadow: false,
    segments: 2,
  }).rotation.z = 0.07;

  // The bookcase sits close enough to the desk that its right edge stays in
  // the phone frame; the radio lives on the third shelf in that corner.
  const shelf = new THREE.Group();
  shelf.position.set(-4.15, 0, -3.17);
  room.add(shelf);

  box(shelf, 2.16, 3.86, 0.07, 0.04, materials.woodDark, 0, 3.56, -0.12, {
    castShadow: false,
    receiveShadow: true,
  });
  [-1.05, 1.05].forEach((x) => {
    box(shelf, 0.14, 3.98, 0.48, 0.04, materials.woodDark, x, 3.56, 0.05, {
      castShadow: false,
      receiveShadow: true,
      segments: 2,
    });
  });
  [1.68, 2.75, 3.82, 4.89, 5.48].forEach((y) => {
    box(shelf, 2.08, 0.12, 0.48, 0.035, materials.woodDark, 0, y, 0.05, {
      castShadow: false,
      receiveShadow: true,
      segments: 2,
    });
  });

  const bookMaterials = [
    materials.bookRed,
    materials.bookNavy,
    materials.bookGold,
    materials.bookCream,
    materials.bookMint,
  ];
  [
    [1.68, [0.32, 0.36, 0.3, 0.34, 0.28]],
    [2.75, [0.34, 0.3, 0.36, 0.32, 0.28]],
    [3.82, [0.26, 0.24]],
    [4.89, [0.32, 0.36, 0.3, 0.34, 0.3]],
  ].forEach(([shelfY, widths], rowIndex) => {
    let cursor = -0.86;
    widths.forEach((width, index) => {
      const height = 0.34 + ((index + rowIndex) % 3) * 0.055;
      const depth = 0.26 + ((index + rowIndex) % 2) * 0.035;
      const material = bookMaterials[(index + rowIndex * 2) % bookMaterials.length];
      cursor += width / 2 + 0.018;
      const book = box(shelf, width, height, depth, 0.028, material, cursor, shelfY + 0.07 + height / 2, 0.08, {
        castShadow: false,
        receiveShadow: true,
        segments: 2,
      });
      if ((index + rowIndex) % 3 === 0) book.rotation.z = -0.05;
      cursor += width / 2 + 0.035;
    });
  });

  // A tiny retro radio on the third shelf. Every sound is synthesized with
  // Web Audio; the AudioContext is not created until the play switch is pressed.
  const radioVolumeLevels = [0.2, 0.4, 0.6, 0.8, 1.0];

  function readSavedRadioVolumeIndex() {
    try {
      const saved = Number.parseFloat(window.localStorage.getItem('office-kitty-radio-volume') || '');
      if (Number.isFinite(saved)) {
        let closestIndex = 0;
        let closestDistance = Infinity;
        radioVolumeLevels.forEach((level, index) => {
          const distance = Math.abs(level - saved);
          if (distance < closestDistance) {
            closestIndex = index;
            closestDistance = distance;
          }
        });
        return closestIndex;
      }
    } catch {
      // Private modes and storage-disabled browsers simply get the default.
    }
    return 2;
  }

  function saveRadioVolume() {
    try {
      window.localStorage.setItem('office-kitty-radio-volume', String(radioVolumeLevels[radioVolumeIndex]));
    } catch {
      // The radio still works if the setting cannot be stored.
    }
  }

  let radioVolumeIndex = readSavedRadioVolumeIndex();
  const radioState = { playing: false };
  let radioEngine = null;
  let radioStarting = false;
  let radioLed = null;
  let radioKnobIndicator = null;
  let playIcon = null;
  let pauseIcon = null;
  const radioVolumePips = [];

  function createRadioEngine(initialVolume) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) throw new Error('Web Audio is not available');

    const audioContext = new AudioContextClass();
    let volume = clamp(initialVolume, 0, 1);
    let running = false;
    let startingPromise = null;
    let padTimer = null;
    let pluckTimer = null;
    const activeSources = new Set();

    const master = audioContext.createGain();
    master.gain.value = 0;
    master.connect(audioContext.destination);

    // A one-sample silent buffer helps older iOS builds unlock audio from the
    // same gesture that created the context. It is not audible.
    try {
      const unlockBuffer = audioContext.createBuffer(1, 1, audioContext.sampleRate);
      const unlockSource = audioContext.createBufferSource();
      unlockSource.buffer = unlockBuffer;
      unlockSource.connect(audioContext.destination);
      unlockSource.start(0);
    } catch {
      // Unlocking is optional; resume() below is the real start.
    }

    const delay = audioContext.createDelay(1.0);
    delay.delayTime.value = 0.44;
    const delayFilter = audioContext.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 1500;
    delayFilter.Q.value = 0.4;
    const feedback = audioContext.createGain();
    feedback.gain.value = 0.28;
    const wetGain = audioContext.createGain();
    wetGain.gain.value = 0.25;
    delay.connect(delayFilter);
    delayFilter.connect(feedback);
    feedback.connect(delay);
    delayFilter.connect(wetGain);
    wetGain.connect(master);

    const rainHighpass = audioContext.createBiquadFilter();
    rainHighpass.type = 'highpass';
    rainHighpass.frequency.value = 300;
    rainHighpass.Q.value = 0.35;
    const rainLowpass = audioContext.createBiquadFilter();
    rainLowpass.type = 'lowpass';
    rainLowpass.frequency.value = 1850;
    rainLowpass.Q.value = 0.35;
    const rainGain = audioContext.createGain();
    rainGain.gain.value = 0.13;
    rainHighpass.connect(rainLowpass);
    rainLowpass.connect(rainGain);
    rainGain.connect(master);

    const rainBuffer = audioContext.createBuffer(
      1,
      Math.floor(audioContext.sampleRate * 5),
      audioContext.sampleRate,
    );
    const rainSamples = rainBuffer.getChannelData(0);
    for (let index = 0; index < rainSamples.length; index += 1) {
      rainSamples[index] = Math.random() * 2 - 1;
    }

    const chords = [
      [130.81, 196.0, 246.94, 329.63],
      [110.0, 164.81, 196.0, 261.63],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 349.23],
    ];
    const pluckPattern = [
      523.25, null, 659.25, 783.99, null, 587.33, 440.0, null,
      523.25, 659.25, null, 783.99, 587.33, null, 659.25, null,
    ];
    let chordIndex = 0;
    let pluckStep = 0;

    function targetGain() {
      return volume * 0.62;
    }

    function rampMaster(target, duration = 0.18) {
      const now = audioContext.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(Math.max(0, target), now + duration);
    }

    function trackSource(source) {
      activeSources.add(source);
      source.addEventListener('ended', () => activeSources.delete(source), { once: true });
    }

    function startRain(now) {
      const rainSource = audioContext.createBufferSource();
      rainSource.buffer = rainBuffer;
      rainSource.loop = true;
      rainSource.connect(rainHighpass);

      const rainLfo = audioContext.createOscillator();
      rainLfo.type = 'sine';
      rainLfo.frequency.value = 0.06;
      const rainLfoGain = audioContext.createGain();
      rainLfoGain.gain.value = 0.028;
      rainLfo.connect(rainLfoGain);
      rainLfoGain.connect(rainGain.gain);

      rainSource.start(now);
      rainLfo.start(now);
      trackSource(rainSource);
      trackSource(rainLfo);
    }

    function playPadChord() {
      if (!running) return;
      const now = audioContext.currentTime + 0.04;
      const chord = chords[chordIndex % chords.length];
      chordIndex += 1;

      chord.forEach((frequency, index) => {
        const oscillator = audioContext.createOscillator();
        oscillator.type = index === 0 ? 'sine' : 'triangle';
        oscillator.frequency.setValueAtTime(frequency, now);
        oscillator.detune.setValueAtTime(index % 2 === 0 ? -3 : 3, now);

        const tone = audioContext.createBiquadFilter();
        tone.type = 'lowpass';
        tone.frequency.setValueAtTime(620 + index * 95, now);
        tone.Q.setValueAtTime(0.35, now);

        const gain = audioContext.createGain();
        const level = index === 0 ? 0.042 : 0.026;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(level, now + 1.7);
        gain.gain.setValueAtTime(level, now + 6.8);
        gain.gain.linearRampToValueAtTime(0.0001, now + 8.85);

        oscillator.connect(tone);
        tone.connect(gain);
        gain.connect(master);
        oscillator.start(now);
        oscillator.stop(now + 8.95);
        trackSource(oscillator);
      });
    }

    function playPluckStep() {
      if (!running) return;
      const frequency = pluckPattern[pluckStep % pluckPattern.length];
      pluckStep += 1;
      if (!frequency) return;

      const now = audioContext.currentTime + 0.03;
      const output = audioContext.createGain();
      output.gain.value = 0.9;
      output.connect(master);
      output.connect(delay);

      const mainOscillator = audioContext.createOscillator();
      mainOscillator.type = 'sine';
      mainOscillator.frequency.setValueAtTime(frequency, now);
      const shimmerOscillator = audioContext.createOscillator();
      shimmerOscillator.type = 'triangle';
      shimmerOscillator.frequency.setValueAtTime(frequency * 2.002, now);
      shimmerOscillator.detune.setValueAtTime(4, now);

      const tone = audioContext.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.setValueAtTime(1800, now);
      tone.Q.setValueAtTime(0.3, now);

      const mainGain = audioContext.createGain();
      mainGain.gain.setValueAtTime(0.0001, now);
      mainGain.gain.exponentialRampToValueAtTime(0.06, now + 0.035);
      mainGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);
      mainOscillator.connect(mainGain);
      mainGain.connect(tone);

      const shimmerGain = audioContext.createGain();
      shimmerGain.gain.setValueAtTime(0.0001, now);
      shimmerGain.gain.exponentialRampToValueAtTime(0.01, now + 0.035);
      shimmerGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
      shimmerOscillator.connect(shimmerGain);
      shimmerGain.connect(tone);

      tone.connect(output);
      mainOscillator.start(now);
      mainOscillator.stop(now + 1.95);
      shimmerOscillator.start(now);
      shimmerOscillator.stop(now + 1.95);
      trackSource(mainOscillator);
      trackSource(shimmerOscillator);
    }

    function start() {
      if (running) return Promise.resolve();
      if (startingPromise) return startingPromise;
      startingPromise = (async () => {
        if (audioContext.state !== 'running') {
          await Promise.race([
            audioContext.resume(),
            new Promise((resolve, reject) => {
              window.setTimeout(
                () => reject(new Error('Audio context did not start in time')),
                1800,
              );
            }),
          ]);
        }
        if (audioContext.state !== 'running') throw new Error('Audio context did not start');
        running = true;
        const now = audioContext.currentTime;
        master.gain.cancelScheduledValues(now);
        master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
        master.gain.linearRampToValueAtTime(targetGain(), now + 0.24);
        startRain(now);
        playPadChord();
        padTimer = window.setInterval(playPadChord, 8000);
        pluckTimer = window.setInterval(playPluckStep, 1400);
      })().finally(() => {
        startingPromise = null;
      });
      return startingPromise;
    }

    function stop() {
      if (!running) return;
      running = false;
      window.clearInterval(padTimer);
      window.clearInterval(pluckTimer);
      padTimer = null;
      pluckTimer = null;
      const now = audioContext.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0, now + 0.18);
      const sourcesToStop = Array.from(activeSources);
      window.setTimeout(() => {
        sourcesToStop.forEach((source) => {
          try {
            source.stop();
          } catch {
            // The source has already ended.
          }
        });
      }, 220);
    }

    function setVolume(value) {
      volume = clamp(value, 0, 1);
      if (running) rampMaster(targetGain(), 0.12);
    }

    return {
      start,
      stop,
      setVolume,
      isRunning: () => running,
    };
  }

  const radio = new THREE.Group();
  radio.position.set(0.39, 3.885, 0.12);
  shelf.add(radio);

  const radioBody = box(radio, 1.15, 0.68, 0.36, 0.09, materials.radioCase, 0, 0.34, 0, {
    castShadow: true,
    receiveShadow: true,
    segments: 4,
  });
  radioBody.userData.action = 'radioPlay';

  box(radio, 1.03, 0.58, 0.012, 0.04, materials.radioFace, 0, 0.34, 0.186, {
    castShadow: false,
    receiveShadow: true,
    segments: 3,
  });

  box(radio, 0.25, 0.33, 0.014, 0.04, materials.radioGrille, -0.36, 0.36, 0.199, {
    castShadow: false,
    receiveShadow: false,
    segments: 3,
  });
  for (let index = 0; index < 4; index += 1) {
    box(radio, 0.19, 0.014, 0.012, 0.005, materials.brass, -0.36, 0.27 + index * 0.06, 0.21, {
      castShadow: false,
      receiveShadow: false,
      segments: 2,
    });
  }

  box(radio, 0.2, 0.125, 0.018, 0.022, materials.radioTrim, -0.08, 0.5, 0.196, {
    castShadow: false,
    receiveShadow: false,
    segments: 2,
  });
  box(radio, 0.15, 0.085, 0.01, 0.016, materials.radioDial, -0.08, 0.5, 0.21, {
    castShadow: false,
    receiveShadow: false,
    segments: 2,
  });
  box(radio, 0.014, 0.068, 0.008, 0.005, materials.radioTuningLine, -0.08, 0.5, 0.218, {
    castShadow: false,
    receiveShadow: false,
    segments: 2,
  });

  radioLed = oval(radio, 0.02, 0.02, 0.011, materials.radioLed, 0.41, 0.57, 0.2, {
    castShadow: false,
    receiveShadow: false,
  });

  box(radio, 0.19, 0.205, 0.03, 0.04, materials.radioButton, 0.17, 0.35, 0.205, {
    castShadow: true,
    receiveShadow: true,
    segments: 3,
  });

  const playShape = new THREE.Shape();
  playShape.moveTo(-0.04, -0.056);
  playShape.lineTo(0.064, 0);
  playShape.lineTo(-0.04, 0.056);
  playShape.closePath();
  playIcon = addMesh(radio, new THREE.ShapeGeometry(playShape, 8), materials.radioIcon, 0.17, 0.35, 0.225, {
    castShadow: false,
    receiveShadow: false,
  });

  pauseIcon = new THREE.Group();
  pauseIcon.position.set(0.17, 0.35, 0.225);
  pauseIcon.visible = false;
  radio.add(pauseIcon);
  [-0.034, 0.034].forEach((x) => {
    box(pauseIcon, 0.028, 0.09, 0.01, 0.007, materials.radioIcon, x, 0, 0, {
      castShadow: false,
      receiveShadow: false,
      segments: 2,
    });
  });

  addMesh(
    radio,
    new THREE.CylinderGeometry(0.094, 0.094, 0.056, 28),
    materials.radioKnob,
    0.41,
    0.35,
    0.214,
    { rotation: [Math.PI / 2, 0, 0], castShadow: true, receiveShadow: true },
  );
  addMesh(
    radio,
    new THREE.TorusGeometry(0.1, 0.012, 10, 28),
    materials.brass,
    0.41,
    0.35,
    0.24,
    { castShadow: false, receiveShadow: false },
  );

  radioKnobIndicator = new THREE.Group();
  radioKnobIndicator.position.set(0.41, 0.35, 0.248);
  radio.add(radioKnobIndicator);
  box(radioKnobIndicator, 0.012, 0.064, 0.009, 0.005, materials.radioIcon, 0, 0.034, 0, {
    castShadow: false,
    receiveShadow: false,
    segments: 2,
  });

  [0.08, 0.165, 0.25, 0.335, 0.42].forEach((x) => {
    const pip = oval(radio, 0.021, 0.021, 0.011, materials.radioPipOff, x, 0.175, 0.198, {
      castShadow: false,
      receiveShadow: false,
    });
    radioVolumePips.push(pip);
  });

  addMesh(
    radio,
    new THREE.CylinderGeometry(0.006, 0.012, 0.22, 10),
    materials.radioAntenna,
    0.495,
    0.79,
    0,
    { rotation: [0, 0, -0.14], castShadow: false, receiveShadow: false },
  );
  oval(radio, 0.022, 0.022, 0.022, materials.radioAntenna, 0.51, 0.9, 0, {
    castShadow: false,
    receiveShadow: false,
  });

  const radioPlayHit = addMesh(
    radio,
    new THREE.PlaneGeometry(0.24, 0.3),
    materials.radioHit,
    0.15,
    0.35,
    0.258,
    { castShadow: false, receiveShadow: false },
  );
  radioPlayHit.userData.action = 'radioPlay';

  const radioVolumeHit = addMesh(
    radio,
    new THREE.PlaneGeometry(0.27, 0.3),
    materials.radioHit,
    0.42,
    0.35,
    0.258,
    { castShadow: false, receiveShadow: false },
  );
  radioVolumeHit.userData.action = 'radioVolume';

  const radioPipsHit = addMesh(
    radio,
    new THREE.PlaneGeometry(0.55, 0.18),
    materials.radioHit,
    0.25,
    0.175,
    0.232,
    { castShadow: false, receiveShadow: false },
  );
  radioPipsHit.userData.action = 'radioVolume';

  function updateRadioVisuals() {
    const volumePercent = Math.round(radioVolumeLevels[radioVolumeIndex] * 100);
    if (radioLed) radioLed.material.color.set(radioState.playing ? '#b8f3a5' : '#694a39');
    if (playIcon) playIcon.visible = !radioState.playing;
    if (pauseIcon) pauseIcon.visible = radioState.playing;
    if (radioKnobIndicator) radioKnobIndicator.rotation.z = -1.9 + radioVolumeIndex * 0.95;
    radioVolumePips.forEach((pip, index) => {
      pip.material = index <= radioVolumeIndex ? materials.radioPipOn : materials.radioPipOff;
    });
    canvas.setAttribute(
      'aria-label',
      `A Hello Kitty office diorama. Drag to look around. The tiny radio on the bookcase is ${
        radioState.playing ? 'playing' : 'paused'
      } at ${volumePercent} percent volume. Click Kitty, the coffee mug, paperwork, phone, laptop or the radio controls.`,
    );
    onRadioChange?.({
      playing: radioState.playing,
      volumeIndex: radioVolumeIndex,
      volumeLevel: radioVolumeLevels[radioVolumeIndex],
      volumePercent,
    });
  }

  async function toggleRadioPlay() {
    if (radioStarting) return;
    if (radioState.playing) {
      radioEngine?.stop();
      radioState.playing = false;
      updateRadioVisuals();
      return;
    }

    radioStarting = true;
    try {
      if (!radioEngine) radioEngine = createRadioEngine(radioVolumeLevels[radioVolumeIndex]);
      await radioEngine.start();
      radioState.playing = true;
    } catch (error) {
      console.warn('Office Kitty radio could not start:', error);
      radioState.playing = false;
      onObjectClick?.({ action: 'radio', line: 'The office radio needs Web Audio, and this browser would not start it. Try tapping play again or reloading.' });
    } finally {
      radioStarting = false;
      updateRadioVisuals();
    }
  }

  function cycleRadioVolume() {
    radioVolumeIndex = (radioVolumeIndex + 1) % radioVolumeLevels.length;
    saveRadioVolume();
    radioEngine?.setVolume(radioVolumeLevels[radioVolumeIndex]);
    updateRadioVisuals();
  }

  updateRadioVisuals();

  // A little plant on top of the bookcase.
  const shelfPlant = new THREE.Group();
  shelfPlant.position.set(-4.55, 5.56, 0.08);
  shelf.add(shelfPlant);
  box(shelfPlant, 0.46, 0.32, 0.4, 0.09, materials.pot, 0, 0.16, 0, {
    castShadow: false,
    receiveShadow: true,
    segments: 2,
  });
  [
    [-0.2, 0.77, 0.01, -0.55],
    [0.03, 0.9, -0.03, 0.05],
    [0.23, 0.74, 0.05, 0.62],
    [0.12, 0.64, 0.15, -0.35],
  ].forEach(([x, y, z, rotation]) => {
    const leaf = oval(shelfPlant, 0.2, 0.34, 0.05, materials.leaf, x, y, z, {
      castShadow: false,
      receiveShadow: false,
      rotation: [0.25, 0, rotation],
    });
    leaf.scale.set(0.18, 0.33, 0.045);
  });

  // Leaf shape for the big floor plant.
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.bezierCurveTo(0.28, 0.16, 0.32, 0.58, 0, 0.9);
  leafShape.bezierCurveTo(-0.32, 0.58, -0.28, 0.16, 0, 0);
  const leafGeometry = new THREE.ExtrudeGeometry(leafShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelSize: 0.025,
    bevelThickness: 0.018,
    bevelSegments: 2,
    curveSegments: 10,
  });
  leafGeometry.translate(0, 0, -0.0225);

  const plant = new THREE.Group();
  plant.position.set(-3.08, -0.34, -0.52);
  room.add(plant);

  addMesh(plant, new THREE.CylinderGeometry(0.36, 0.27, 0.58, 28), materials.pot, 0, 0.29, 0, {
    castShadow: true,
    receiveShadow: true,
  });
  addMesh(plant, new THREE.CylinderGeometry(0.31, 0.31, 0.04, 28), materials.woodDark, 0, 0.58, 0, {
    castShadow: false,
    receiveShadow: true,
  });

  const leafSpecs = [
    [-0.34, 0.58, 0.04, 0.62, 0.9, 1.42, -0.76, materials.leaf],
    [0.26, 0.58, -0.04, -0.56, 0.76, 1.28, 0.72, materials.leafLight],
    [-0.1, 0.6, 0.06, 0.08, 1.05, 1.7, -0.12, materials.leaf],
    [0.28, 0.56, 0.14, -0.92, 0.7, 1.1, 1.04, materials.leafLight],
    [-0.38, 0.52, 0.16, 0.98, 0.62, 0.96, 1.18, materials.leaf],
    [0.04, 0.57, -0.13, -0.22, 0.76, 1.46, 2.78, materials.leafLight],
  ];
  leafSpecs.forEach(([x, y, z, rotY, rotZ, scale, ...rest]) => {
    const leafMaterial = rest[rest.length - 1];
    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    holder.rotation.set(0.16, rotY, rotZ);
    plant.add(holder);
    const leaf = addMesh(holder, leafGeometry, leafMaterial, 0, 0, 0, {
      scale: [scale * 0.88, scale, 1],
      castShadow: true,
      receiveShadow: false,
    });
    leaf.rotation.x = 0.05;
    addMesh(holder, new THREE.CylinderGeometry(0.022, 0.028, scale * 0.46, 8), materials.stem, 0, scale * 0.19, -0.01, {
      castShadow: false,
      receiveShadow: false,
    });
  });

  // Desk and the tiny life on it.
  // Standing desk: lower the desktop so it sits around standing Kitty's waist.
  const FLOOR_TOP_Y = -0.34;
  const DESK_DROP = 0.3;
  const desk = new THREE.Group();
  scene.add(desk);

  box(desk, 8.2, 0.18, 2.5, 0.12, materials.wood, 0, 1.33 - DESK_DROP, 1.55, {
    castShadow: true,
    receiveShadow: true,
    segments: 4,
  });
  box(desk, 8.0, 0.07, 2.3, 0.05, materials.woodLight, 0, 1.425 - DESK_DROP, 1.55, {
    castShadow: false,
    receiveShadow: true,
    segments: 2,
  });

  [
    [-3.55, 0.75],
    [3.55, 0.75],
    [-3.55, 2.35],
    [3.55, 2.35],
  ].forEach(([x, z]) => {
    // Shorten legs from the top so their feet stay on the floor.
    const legTop = 0.45 + 1.58 / 2 - DESK_DROP;
    const legHeight = legTop - FLOOR_TOP_Y;
    box(desk, 0.26, legHeight, 0.28, 0.035, materials.woodDark, x, FLOOR_TOP_Y + legHeight / 2, z, {
      castShadow: false,
      receiveShadow: true,
      segments: 2,
    });
  });

  box(desk, 1.05, 1.14 - DESK_DROP, 1.6, 0.07, materials.woodDark, 3.2, 0.67 - DESK_DROP / 2, 1.52, {
    castShadow: false,
    receiveShadow: true,
    segments: 2,
  });

  // Dark green desk pad.
  box(desk, 3.05, 0.035, 1.5, 0.055, materials.wainscot, -0.1, 1.43 - DESK_DROP, 1.4, {
    castShadow: false,
    receiveShadow: true,
    segments: 3,
  });

  // Inbox tray on the far left.
  const tray = new THREE.Group();
  tray.position.set(-3.5, 1.45 - DESK_DROP, 1.03);
  desk.add(tray);
  box(tray, 1.04, 0.055, 0.8, 0.035, materials.suitShade, 0, 0.028, 0, {
    castShadow: true,
    receiveShadow: true,
    segments: 2,
  });
  box(tray, 1.04, 0.2, 0.055, 0.03, materials.suitShade, 0, 0.12, -0.37, {
    castShadow: true,
    receiveShadow: true,
    segments: 2,
  });
  box(tray, 1.04, 0.1, 0.055, 0.03, materials.suitShade, 0, 0.07, 0.37, {
    castShadow: true,
    receiveShadow: true,
    segments: 2,
  });
  box(tray, 0.055, 0.2, 0.76, 0.03, materials.suitShade, -0.5, 0.12, 0, {
    castShadow: true,
    receiveShadow: true,
    segments: 2,
  });
  box(tray, 0.055, 0.2, 0.76, 0.03, materials.suitShade, 0.5, 0.12, 0, {
    castShadow: true,
    receiveShadow: true,
    segments: 2,
  });
  [0.075, 0.105, 0.135].forEach((y, index) => {
    box(tray, 0.82, 0.022, 0.58, 0.025, materials.paper, index % 2 === 0 ? -0.02 : 0.03, y, 0.02, {
      castShadow: false,
      receiveShadow: true,
      rotation: [0, index * 0.035 - 0.03, 0],
      segments: 2,
    });
  });

  // A chunky banker's lamp at the right edge.
  const lamp = new THREE.Group();
  lamp.position.set(3.36, 1.45 - DESK_DROP, 1.06);
  desk.add(lamp);
  addMesh(lamp, new THREE.CylinderGeometry(0.22, 0.25, 0.065, 28), materials.brass, 0, 0.035, 0, {
    castShadow: true,
    receiveShadow: true,
  });
  addMesh(lamp, new THREE.CylinderGeometry(0.036, 0.045, 0.58, 14), materials.brass, 0, 0.34, 0, {
    castShadow: true,
    receiveShadow: true,
  });
  const lampArm = addMesh(lamp, new THREE.CapsuleGeometry(0.035, 0.48, 6, 12), materials.brass, -0.25, 0.65, 0, {
    rotation: [0, 0, Math.PI / 2 + 0.16],
    castShadow: true,
    receiveShadow: true,
  });
  lampArm.name = 'lampArm';
  const shade = box(lamp, 0.82, 0.3, 0.46, 0.12, materials.lampShade, -0.52, 0.8, 0.04, {
    rotation: [0, 0.06, -0.12],
    castShadow: true,
    receiveShadow: false,
  });
  shade.name = 'lampShade';
  const lampUnderside = box(lamp, 0.64, 0.035, 0.34, 0.025, materials.lampGlow, -0.52, 0.635, 0.04, {
    rotation: [0, 0.06, -0.12],
    castShadow: false,
    receiveShadow: false,
    segments: 2,
  });
  lampUnderside.name = 'lampUnderside';

  // The laptop.
  const laptop = new THREE.Group();
  laptop.position.set(-2.12, 1.44 - DESK_DROP, 1.34);
  // Angle the laptop slightly inward toward Kitty.
  laptop.rotation.y = 0.14;
  desk.add(laptop);

  const laptopBase = box(laptop, 1.72, 0.075, 1.04, 0.055, materials.silver, 0, 0.0375, 0, {
    castShadow: true,
    receiveShadow: true,
  });
  box(laptop, 1.38, 0.02, 0.45, 0.03, materials.dark, 0, 0.079, 0.11, {
    castShadow: false,
    receiveShadow: false,
    segments: 2,
  });

  const keyGeometry = new RoundedBoxGeometry(0.1, 0.016, 0.078, 2, 0.015);
  for (let row = 0; row < 4; row += 1) {
    for (let column = 0; column < 9; column += 1) {
      addMesh(
        laptop,
        keyGeometry,
        materials.key,
        -0.53 + column * 0.1325,
        0.097,
        -0.045 + row * 0.105,
        { castShadow: false, receiveShadow: false },
      );
    }
  }
  box(laptop, 0.5, 0.012, 0.25, 0.035, materials.silverLight, 0, 0.082, 0.37, {
    castShadow: false,
    receiveShadow: false,
    segments: 2,
  });

  const laptopLidRig = new THREE.Group();
  laptopLidRig.position.set(0, 0.07, -0.47);
  laptopLidRig.rotation.x = -0.17;
  laptop.add(laptopLidRig);

  const laptopLid = box(laptopLidRig, 1.66, 1.04, 0.07, 0.075, materials.laptopLid, 0, 0.51, 0, {
    castShadow: true,
    receiveShadow: true,
    segments: 3,
  });
  box(laptopLidRig, 1.5, 0.88, 0.018, 0.04, materials.dark, 0, 0.52, 0.044, {
    castShadow: false,
    receiveShadow: false,
    segments: 2,
  });
  const laptopScreen = addMesh(
    laptopLidRig,
    new THREE.PlaneGeometry(1.36, 0.765),
    new THREE.MeshBasicMaterial({ map: laptopTexture, toneMapped: false }),
    0,
    0.52,
    0.057,
    { castShadow: false, receiveShadow: false },
  );
  laptopScreen.name = 'laptopScreen';
  oval(laptopLidRig, 0.085, 0.085, 0.022, materials.laptopGlow, 0, 0.07, 0.045, {
    castShadow: false,
    receiveShadow: false,
  });

  // Paperwork in the middle-right.
  const paperGroup = new THREE.Group();
  paperGroup.position.set(0.78, 1.44 - DESK_DROP, 1.6);
  paperGroup.rotation.y = -0.075;
  desk.add(paperGroup);

  box(paperGroup, 1.05, 0.024, 0.81, 0.035, materials.paper, -0.018, 0.014, 0.012, {
    rotation: [0, 0.025, 0],
    castShadow: true,
    receiveShadow: true,
    segments: 2,
  });
  box(paperGroup, 1.04, 0.024, 0.8, 0.035, materials.paper, 0.014, 0.04, -0.006, {
    rotation: [0, -0.018, 0],
    castShadow: true,
    receiveShadow: true,
    segments: 2,
  });
  const paperTop = box(paperGroup, 1.04, 0.024, 0.8, 0.035, materials.paperLight, 0, 0.066, 0, {
    castShadow: true,
    receiveShadow: true,
    segments: 2,
  });

  [-0.21, -0.09, 0.03, 0.15].forEach((z, index) => {
    box(paperGroup, 0.62 - index * 0.06, 0.008, 0.016, 0.006, materials.inkSoft, -0.13, 0.082, z, {
      castShadow: false,
      receiveShadow: false,
      segments: 2,
    });
  });
  box(paperGroup, 0.08, 0.01, 0.08, 0.012, materials.bow, -0.35, 0.083, -0.25, {
    castShadow: false,
    receiveShadow: false,
    segments: 2,
  });

  const stampMark = addMesh(
    paperGroup,
    new THREE.PlaneGeometry(0.5, 0.5),
    new THREE.MeshBasicMaterial({
      map: stampTexture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
    0.24,
    0.087,
    0.06,
    {
      rotation: [-Math.PI / 2, 0, -0.28],
      castShadow: false,
      receiveShadow: false,
    },
  );
  stampMark.visible = false;

  // Coffee mug with a heart and lazy steam.
  const mugBase = new THREE.Vector3(1.96, 1.44 - DESK_DROP, 1.53);
  const mugGroup = new THREE.Group();
  mugGroup.position.copy(mugBase);
  desk.add(mugGroup);

  const mugBody = addMesh(
    mugGroup,
    new THREE.CylinderGeometry(0.25, 0.22, 0.45, 32, 1, true),
    materials.mug,
    0,
    0.225,
    0,
    { castShadow: true, receiveShadow: true },
  );
  mugBody.name = 'mugBody';
  addMesh(mugGroup, new THREE.CylinderGeometry(0.22, 0.22, 0.03, 28), materials.mug, 0, 0.015, 0, {
    castShadow: true,
    receiveShadow: true,
  });
  addMesh(mugGroup, new THREE.CylinderGeometry(0.235, 0.235, 0.018, 28), materials.mug, 0, 0.447, 0, {
    castShadow: false,
    receiveShadow: false,
  });
  const mugInside = addMesh(
    mugGroup,
    new THREE.CylinderGeometry(0.226, 0.198, 0.43, 28, 1, true),
    materials.mugInside,
    0,
    0.225,
    0,
    { castShadow: false, receiveShadow: false },
  );
  mugInside.material.side = THREE.BackSide;
  addMesh(mugGroup, new THREE.CylinderGeometry(0.2, 0.2, 0.018, 28), materials.coffee, 0, 0.405, 0, {
    castShadow: false,
    receiveShadow: false,
  });
  addMesh(
    mugGroup,
    new THREE.TorusGeometry(0.17, 0.045, 10, 28, Math.PI),
    materials.mug,
    0.21,
    0.225,
    0,
    { rotation: [0, 0, -Math.PI / 2], castShadow: true, receiveShadow: true },
  );

  const heartShape = new THREE.Shape();
  heartShape.moveTo(0, 0.11);
  heartShape.bezierCurveTo(-0.25, 0.31, -0.25, -0.08, 0, -0.23);
  heartShape.bezierCurveTo(0.25, -0.08, 0.25, 0.31, 0, 0.11);
  addMesh(mugGroup, new THREE.ShapeGeometry(heartShape, 18), materials.shirt, 0, 0.22, 0.246, {
    scale: [0.64, 0.64, 1],
    castShadow: false,
    receiveShadow: false,
  });

  const steamSprites = [];
  for (let index = 0; index < 3; index += 1) {
    const steamMaterial = new THREE.SpriteMaterial({
      map: steamTexture,
      color: '#fff8e9',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(steamMaterial);
    sprite.scale.set(0.38, 0.5, 1);
    mugGroup.add(sprite);
    steamSprites.push(sprite);
  }

  // The phone, face up and full of little nudges.
  const phoneGroup = new THREE.Group();
  phoneGroup.position.set(2.74, 1.44 - DESK_DROP, 1.72);
  phoneGroup.rotation.y = -0.18;
  desk.add(phoneGroup);

  const phoneBody = box(phoneGroup, 0.48, 0.072, 0.84, 0.085, materials.phoneBody, 0, 0.036, 0, {
    castShadow: true,
    receiveShadow: true,
  });
  box(phoneGroup, 0.505, 0.048, 0.86, 0.075, materials.phoneEdge, 0, 0.037, 0, {
    castShadow: false,
    receiveShadow: true,
    segments: 2,
  });
  const phoneScreen = addMesh(
    phoneGroup,
    new THREE.PlaneGeometry(0.39, 0.65),
    new THREE.MeshBasicMaterial({ map: phoneTexture, toneMapped: false }),
    0,
    0.079,
    0,
    { rotation: [-Math.PI / 2, 0, 0], castShadow: false, receiveShadow: false },
  );
  phoneScreen.name = 'phoneScreen';
  oval(phoneGroup, 0.035, 0.015, 0.07, materials.bow, 0.16, 0.079, -0.26, {
    castShadow: false,
    receiveShadow: false,
  });

  // Kitty's chair sits behind her, framing the silhouette in dusty pink.
  const chair = new THREE.Group();
  scene.add(chair);
  // Kitty now stands on the floor, so the chair is hidden.
  chair.visible = false;
  const chairBack = box(chair, 2.35, 3.12, 0.34, 0.26, materials.chair, 0, 2.48, -1.19, {
    castShadow: true,
    receiveShadow: true,
    segments: 4,
  });
  chairBack.rotation.x = -0.04;
  box(chair, 2.5, 0.26, 0.82, 0.18, materials.chair, 0, 1.36, -0.94, {
    castShadow: true,
    receiveShadow: true,
    segments: 3,
  });

  // Build Kitty.
  const kitty = new THREE.Group();
  scene.add(kitty);

  const torso = addMesh(
    kitty,
    new THREE.CapsuleGeometry(0.78, 0.55, 8, 24),
    materials.suit,
    0,
    2.08,
    0.22,
    { scale: [0.98, 1, 0.72], castShadow: true, receiveShadow: true },
  );
  addOutline(torso, 1.015);

  const shirtShape = new THREE.Shape();
  shirtShape.moveTo(-0.36, 2.6);
  shirtShape.lineTo(0, 1.95);
  shirtShape.lineTo(0.36, 2.6);
  shirtShape.closePath();
  addMesh(kitty, new THREE.ShapeGeometry(shirtShape, 12), materials.shirt, 0, 0, 0.792, {
    castShadow: false,
    receiveShadow: false,
  });

  function addLapel(sign) {
    const shape = new THREE.Shape();
    shape.moveTo(-0.36 * sign, 2.45);
    shape.lineTo(-0.13 * sign, 2.19);
    shape.lineTo(-0.29 * sign, 1.9);
    shape.lineTo(-0.66 * sign, 2.22);
    shape.closePath();
    addMesh(kitty, new THREE.ShapeGeometry(shape, 12), materials.suitShade, 0, 0, 0.801, {
      castShadow: false,
      receiveShadow: false,
    });
  }
  addLapel(1);
  addLapel(-1);

  function addCollar(sign) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(-0.31 * sign, 0.06);
    shape.lineTo(-0.12 * sign, -0.28);
    shape.closePath();
    addMesh(kitty, new THREE.ShapeGeometry(shape, 10), materials.shirt, -0.01 * sign, 2.53, 0.815, {
      castShadow: false,
      receiveShadow: false,
    });
  }
  addCollar(1);
  addCollar(-1);

  const tieShape = new THREE.Shape();
  tieShape.moveTo(-0.075, 0);
  tieShape.lineTo(0.075, 0);
  tieShape.lineTo(0.165, -0.53);
  tieShape.lineTo(0, -0.67);
  tieShape.lineTo(-0.165, -0.53);
  tieShape.closePath();
  addMesh(kitty, new THREE.ShapeGeometry(tieShape, 12), materials.tie, 0, 2.33, 0.827, {
    castShadow: false,
    receiveShadow: false,
  });
  box(kitty, 0.21, 0.16, 0.07, 0.035, materials.tie, 0, 2.37, 0.842, {
    castShadow: false,
    receiveShadow: false,
    segments: 2,
  });
  box(kitty, 0.22, 0.024, 0.032, 0.008, materials.gold, 0, 2.03, 0.842, {
    castShadow: false,
    receiveShadow: false,
    segments: 2,
  }).rotation.z = 0;
  oval(kitty, 0.05, 0.05, 0.025, materials.gold, 0, 1.57, 0.796, {
    castShadow: false,
    receiveShadow: false,
  });

  function buildArm(sign) {
    const arm = new THREE.Group();
    arm.position.set(0.83 * sign, 2.68, 0.22);
    kitty.add(arm);

    addMesh(
      arm,
      new THREE.CapsuleGeometry(0.25, 0.52, 8, 20),
      materials.suit,
      0,
      -0.38,
      0.4,
      { rotation: [-0.52, 0, 0], castShadow: true, receiveShadow: true },
    );
    addMesh(
      arm,
      new THREE.CylinderGeometry(0.268, 0.268, 0.12, 24),
      materials.shirt,
      0,
      -0.85,
      0.68,
      { rotation: [-0.52, 0, 0], castShadow: true, receiveShadow: true },
    );
    const paw = oval(arm, 0.3, 0.22, 0.34, materials.white, 0, -0.98, 1.05, {
      castShadow: true,
      receiveShadow: true,
    });
    addOutline(paw, 1.025);
    return { arm, paw };
  }

  const leftArmParts = buildArm(-1);
  const rightArmParts = buildArm(1);
  const leftArm = leftArmParts.arm;
  const rightArm = rightArmParts.arm;

  // Head and all of its features share one rig so she can look around and react.
  const HEAD_BASE = new THREE.Vector3(0, 3.76, 0.24);
  const headRig = new THREE.Group();
  headRig.position.copy(HEAD_BASE);
  kitty.add(headRig);

  const headMesh = addMesh(
    headRig,
    new THREE.SphereGeometry(1.4, 48, 32),
    materials.white,
    0,
    0,
    0,
    { scale: [1.12, 1.01, 0.94], castShadow: true, receiveShadow: false },
  );
  addOutline(headMesh, 1.022);

  [-1, 1].forEach((sign) => {
    const ear = addMesh(
      headRig,
      new THREE.ConeGeometry(0.46, 0.78, 36),
      materials.white,
      0.92 * sign,
      1.38,
      0.02,
      {
        scale: [1, 1, 0.62],
        rotation: [0, 0, -0.16 * sign],
        castShadow: true,
        receiveShadow: false,
      },
    );
    addOutline(ear, 1.03);

    addMesh(
      headRig,
      new THREE.SphereGeometry(1, 20, 14),
      materials.earPink,
      0.92 * sign,
      1.22,
      0.285,
      {
        scale: [0.18, 0.2, 0.05],
        rotation: [-0.35, 0, -0.16 * sign],
        castShadow: false,
        receiveShadow: false,
      },
    );
  });

  const leftEye = oval(headRig, 0.085, 0.15, 0.055, materials.eye, -0.54, 0.04, 1.242, {
    castShadow: false,
    receiveShadow: false,
  });
  const rightEye = oval(headRig, 0.085, 0.15, 0.055, materials.eye, 0.54, 0.04, 1.242, {
    castShadow: false,
    receiveShadow: false,
  });
  oval(headRig, 0.135, 0.105, 0.11, materials.nose, 0, -0.24, 1.325, {
    castShadow: false,
    receiveShadow: false,
  });

  oval(headRig, 0.27, 0.125, 0.032, materials.blush, -0.91, -0.22, 1.09, {
    castShadow: false,
    receiveShadow: false,
  });
  oval(headRig, 0.27, 0.125, 0.032, materials.blush, 0.91, -0.22, 1.09, {
    castShadow: false,
    receiveShadow: false,
  });

  const whiskerGeometry = new RoundedBoxGeometry(0.58, 0.036, 0.036, 2, 0.017);
  [-1, 1].forEach((sign) => {
    const angles = [0.16, 0, -0.16];
    const heights = [0.21, -0.1, -0.38];
    heights.forEach((y, index) => {
      addMesh(
        headRig,
        whiskerGeometry,
        materials.eye,
        1.62 * sign,
        y,
        0.69,
        {
          rotation: [0, 0, angles[index] * sign],
          castShadow: false,
          receiveShadow: false,
        },
      );
    });
  });

  const bow = new THREE.Group();
  bow.position.set(1.03, 0.95, 0.69);
  bow.rotation.set(-0.08, 0.46, -0.14);
  headRig.add(bow);

  const bowLobeGeometry = new THREE.SphereGeometry(0.42, 28, 20);
  [-1, 1].forEach((sign) => {
    const lobe = addMesh(
      bow,
      bowLobeGeometry,
      materials.bow,
      0.37 * sign,
      0,
      -0.02,
      {
        scale: [0.9, 0.63, 0.36],
        rotation: [0, 0, 0.52 * sign],
        castShadow: true,
        receiveShadow: false,
      },
    );
    addOutline(lobe, 1.04);
  });
  const knot = oval(bow, 0.19, 0.17, 0.16, materials.bowShade, 0, 0.015, 0.13, {
    castShadow: true,
    receiveShadow: false,
  });
  addOutline(knot, 1.04);

  // Custom Hello Kitty GLB replaces the procedural character once it loads.
  const proceduralKittyParts = [...kitty.children];
  const kittyModel = new THREE.Group();
  kittyModel.name = 'helloKittyGlb';
  kittyModel.visible = false;
  kitty.add(kittyModel);
  let kittyModelReady = false;
  const kittyPickables = [];
  {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
  }
  const KITTY_TARGET_HEIGHT = 4.35;
  new GLTFLoader().load(
    '/models/hello-kitty.glb',
    (gltf) => {
      if (destroyed) return;
      const model = gltf.scene;
      // The Sketchfab export faces -X; rotate so she faces +Z toward the viewer.
      model.rotation.y = Math.PI / 2;
      model.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (!m) return;
          m.envMapIntensity = 0.55;
          if (m.name === 'kitty.001') m.color.set('#fffaf6');
          m.needsUpdate = true;
        });
        obj.userData.action = 'kitty';
        obj.userData.interactive = true;
        kittyPickables.push(obj);
      });
      const fit = new THREE.Group();
      fit.add(model);
      fit.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(fit);
      const size = box.getSize(new THREE.Vector3());
      const scale = KITTY_TARGET_HEIGHT / Math.max(size.y, 0.001);
      fit.scale.setScalar(scale);
      fit.updateMatrixWorld(true);
      const scaled = new THREE.Box3().setFromObject(fit);
      const center = scaled.getCenter(new THREE.Vector3());
      // Sit on the chair seat, centered behind the desk like the original Kitty.
      // Stand on the office floor right behind the desk.
      fit.position.set(-center.x, FLOOR_TOP_Y - scaled.min.y, 0.02 - center.z);
      kittyModel.add(fit);
      kittyModel.visible = true;
      proceduralKittyParts.forEach((part) => {
        part.visible = false;
      });
      kittyModelReady = true;
      pickables.push(...kittyPickables);
      stage.dataset.kittyModel = 'glb';
    },
    undefined,
    (err) => {
      console.error('Hello Kitty GLB failed to load:', err);
      stage.dataset.kittyModel = 'error';
    },
  );

  // Pickable objects and their office replies.
  const pickables = [
    headMesh,
    torso,
    leftArmParts.paw,
    rightArmParts.paw,
    laptopBase,
    laptopScreen,
    mugBody,
    paperTop,
    phoneBody,
    phoneScreen,
    radioBody,
    radioPlayHit,
    radioVolumeHit,
    radioPipsHit,
    skyPane,
  ];
  headMesh.userData.action = 'kitty';
  torso.userData.action = 'kitty';
  leftArmParts.paw.userData.action = 'kitty';
  rightArmParts.paw.userData.action = 'kitty';
  laptopBase.userData.action = 'laptop';
  laptopScreen.userData.action = 'laptop';
  mugBody.userData.action = 'mug';
  paperTop.userData.action = 'paper';
  phoneBody.userData.action = 'phone';
  phoneScreen.userData.action = 'phone';

  const clickLines = {
    kitty: [
      'Hello. I am on the clock and ready to help. What are we getting done?',
      'You caught me between tabs. Ask me anything about your workday.',
      'Paw raised. Tell me what needs sorting, writing or deciding.',
      'At your service. The coffee is hot and the calendar is listening.',
    ],
    laptop: [
      'Inbox zero is a myth. "Nothing on fire" is the real goal.',
      'The reply queue is down to twelve. We are calling that progress, not perfection.',
      'One tab, one task. The rest are just tabs with ambition.',
    ],
    mug: [
      'The mug and I have an arrangement: it keeps me employed and I keep it warm.',
      'Fresh cup of get-it-done. No foam, no fuss.',
      'Caffeine is a tool, not a personality. This one is doing excellent work.',
    ],
    phone: [
      'Two meetings and a deadline walked into your inbox. I would answer the one that costs the most to ignore.',
      'That buzz can wait until you finish the thought you are typing. I checked: it is not an emergency.',
      'I screened the notifications. Three are useful, two are someone circling back, one is just "quick question" in disguise.',
    ],
    paper: [
      'Approved. The pile is smaller already.',
    ],
  };
  let clickIndex = 0;
  function nextClickLine(action) {
    const lines = clickLines[action] || clickLines.kitty;
    const line = lines[clickIndex % lines.length];
    clickIndex += 1;
    return line;
  }

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  function pickActionAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -(((clientY - rect.top) / rect.height) * 2 - 1);
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(pickables, false);
    for (const hit of hits) {
      if (hit.object.userData.action) return hit.object.userData.action;
    }
    return null;
  }

  let elapsed = 0;
  let stamped = false;
  let stampAnim = 0;
  let paperKick = 0;
  let phonePulse = 0;
  let waveBlend = 0;
  let waveUntil = 0;
  let nextBlink = 2.6;
  let blinkEnd = 0;
  const mood = { tilt: 0, tiltTarget: 0, hop: 0 };
  const sip = { active: false, time: 0 };
  const PAPER_BASE_Y = paperGroup.position.y;
  const idleMotion = reduceMotion ? 0 : 1;

  function setReaction(kind) {
    if (kind === 'wave') {
      if (!reduceMotion) {
        waveUntil = elapsed + 1.32;
        mood.hop = Math.max(mood.hop, 0.1);
        mood.tiltTarget = -0.035;
      }
      return;
    }
    if (reduceMotion) return;
    if (kind === 'nod') {
      mood.hop = Math.max(mood.hop, 0.055);
      mood.tiltTarget = 0.02;
    } else if (kind === 'sip') {
      mood.tiltTarget = 0.05;
    } else if (kind === 'stamp') {
      mood.hop = Math.max(mood.hop, 0.09);
      mood.tiltTarget = 0.045;
    }
  }

  function stampPaper() {
    stamped = true;
    stampMark.visible = true;
    stampAnim = 1;
    paperKick = 1;
    setReaction('stamp');
  }

  function startSip() {
    if (sip.active) return;
    sip.active = true;
    sip.time = 0;
    setReaction('sip');
  }

  reactionBridge.trigger = (question) => {
    const text = question.toLowerCase();
    if (/^(hi|hello|hey|hiya|good morning|morning)\b/.test(text) || /\bwave\b/.test(text)) {
      setReaction('wave');
    } else if (/\b(thank|bye|goodbye|see you|joke|funny)\b/.test(text)) {
      setReaction('nod');
    } else {
      mood.hop = Math.max(mood.hop, 0.04);
      mood.tiltTarget = 0.012;
    }
  };

  function handleClick(clientX, clientY) {
    const action = pickActionAt(clientX, clientY);
    if (!action) return;

    if (action === 'radioPlay') {
      void toggleRadioPlay();
      return;
    }
    if (action === 'radioVolume') {
      cycleRadioVolume();
      return;
    }

    if (action === 'mug') {
      onObjectClick?.({ action: 'mug', line: nextClickLine('mug') });
      startSip();
      return;
    }
    if (action === 'paper') {
      const reply = stamped
        ? 'Already approved. That is how we clear a desk.'
        : nextClickLine('paper');
      onObjectClick?.({ action: 'paper', line: reply });
      stampPaper();
      return;
    }
    if (action === 'phone') {
      phonePulse = 1;
      setReaction('nod');
      onObjectClick?.({ action: 'phone', line: nextClickLine('phone') });
      return;
    }
    if (action === 'laptop') {
      setReaction('nod');
      onObjectClick?.({ action: 'laptop', line: nextClickLine('laptop') });
      return;
    }
    if (action === 'window') {
      cycleSkyMode();
      return;
    }
    if (action === 'kitty') {
      const reply = nextClickLine('kitty');
      onObjectClick?.({ action: 'kitty', line: reply });
      setReaction('wave');
    }
  }

  function updatePointerTarget(event) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
    pointer.targetX = clamp(nx, -1, 1);
    pointer.targetY = clamp(ny, -1, 1);
  }

  let lastHoverTime = 0;

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    updatePointerTarget(event);
    view.dragging = true;
    view.pointerId = event.pointerId;
    view.startX = event.clientX;
    view.startY = event.clientY;
    view.startYaw = view.targetYaw;
    view.startPitch = view.targetPitch;
    view.moved = false;
    canvas.classList.add('is-dragging');
    canvas.classList.remove('is-pointing');
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is a nice-to-have; drag still works without it.
    }
  });

  canvas.addEventListener('pointermove', (event) => {
    updatePointerTarget(event);

    if (view.dragging && event.pointerId === view.pointerId) {
      const dx = event.clientX - view.startX;
      const dy = event.clientY - view.startY;
      if (Math.hypot(dx, dy) > 6) view.moved = true;
      const rect = canvas.getBoundingClientRect();
      view.targetYaw = clamp(view.startYaw - (dx / Math.max(1, rect.width)) * 0.34, -0.14, 0.14);
      view.targetPitch = clamp(view.startPitch + (dy / Math.max(1, rect.height)) * 0.1, -0.027, 0.027);
      return;
    }

    if (event.pointerType === 'touch' || view.dragging) return;
    const now = performance.now();
    if (now - lastHoverTime < 65) return;
    lastHoverTime = now;
    const action = pickActionAt(event.clientX, event.clientY);
    canvas.classList.toggle('is-pointing', Boolean(action));
  });

  function finishPointer(event, cancelled = false) {
    if (!view.dragging) return;
    const wasClick = !view.moved && !cancelled && event.type === 'pointerup';
    view.dragging = false;
    view.pointerId = null;
    view.targetYaw = 0;
    view.targetPitch = 0;
    canvas.classList.remove('is-dragging');
    try {
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    } catch {
      // Nothing to release.
    }
    if (wasClick) {
      handleClick(event.clientX, event.clientY);
      if (event.pointerType === 'touch') {
        window.setTimeout(() => {
          if (!view.dragging) {
            pointer.targetX = 0;
            pointer.targetY = 0;
          }
        }, 650);
      }
    }
  }

  const onPointerUp = (event) => finishPointer(event);
  const onPointerCancel = (event) => finishPointer(event, true);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('pointerleave', () => {
    if (!view.dragging) {
      pointer.targetX = 0;
      pointer.targetY = 0;
      canvas.classList.remove('is-pointing');
    }
  });

  let desktopPanelOffset = initialPanelOffset;
  let narrowStage = false;
  let stageWidth = 1;
  let stageHeight = 1;
  let chatPanelOpen = true;
  let panelOffsetTarget = initialPanelOffset;
  let panelOffsetCurrent = initialPanelOffset;
  const BASE_TARGET_Y = cameraTarget.y;
  let targetYTarget = BASE_TARGET_Y;
  let targetYCurrent = BASE_TARGET_Y;
  let cameraRadiusEffective = 13;
  let cameraRadiusCurrent = 13;

  // Camera framing: half of a desktop screen, or the top half of a phone.
  function resize() {
    const rect = stage.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    aspect = width / height;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarsePointer ? 1.65 : 1.9));
    renderer.setSize(width, height, false);

    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    stageWidth = width;
    stageHeight = height;
    narrowStage = width <= 820;

    let fitHeight = 7.95;
    let fitWidth = 7.5;
    if (aspect < 1.15) fitWidth = 6.05;
    if (aspect < 0.7) fitWidth = 5.25;

    if (narrowStage) {
      // Narrow / portrait panes: keep the whole diorama (bookcase radio on the
      // left through the desk and pinboard on the right) inside the frame.
      fitWidth = 9.9;
      fitHeight = 8.3;
    }

    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const byHeight = fitHeight / (2 * Math.tan(vFov / 2));
    const byWidth = fitWidth / (2 * Math.tan(hFov / 2));
    cameraRadius = Math.max(byHeight, byWidth) * 1.01;

    if (narrowStage && aspect < 1.35) {
      // Pull back smoothly on tall/portrait panes so Kitty isn't cropped.
      cameraRadius *= clamp(1.35 / aspect, 1, 1.45);
    }
    updateFramingTargets();
  }

  // Horizontal: on desktop the docked chat panel sits on the right, so shift
  // the scene left; on narrow screens the chat sits at the bottom, so center.
  // Vertical: on narrow screens with the chat open, drop the look-at point so
  // Kitty and her desk sit in the visible strip above the chat card.
  function measureChatCoverage() {
    const panel = stage.querySelector('.kb-office-chat-panel');
    if (!panel) return 0;
    const stageRect = stage.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    if (stageRect.height <= 0 || panelRect.height <= 0) return 0;
    // Only a bottom-docked panel (narrow layout) covers the lower part of the scene.
    if (panelRect.width < stageRect.width * 0.8) return 0;
    const covered = (stageRect.bottom - panelRect.top) / stageRect.height;
    return clamp(covered, 0, 0.8);
  }

  function updateFramingTargets() {
    panelOffsetTarget = narrowStage ? 0 : desktopPanelOffset;
    let yTarget = BASE_TARGET_Y;
    cameraRadiusEffective = cameraRadius;
    if (narrowStage && chatPanelOpen) {
      const covered = measureChatCoverage();
      const visible = Math.max(0.25, 1 - covered);
      // Fit the diorama into the visible strip above the bottom chat card.
      // Scale down only as much as needed; the vertical shift does the rest.
      cameraRadiusEffective = cameraRadius * clamp(1 / visible * 0.62, 1, 1.7);
      if (stageHeight < 420) cameraRadiusEffective *= 1.22;
      const vFov = THREE.MathUtils.degToRad(camera.fov);
      const halfVisibleHeight = cameraRadiusEffective * Math.tan(vFov / 2);
      // Move the look-at point up so the scene drops into the top strip.
      yTarget = BASE_TARGET_Y - halfVisibleHeight * covered * (stageHeight < 420 ? 0.82 : 0.78);
    }
    targetYTarget = yTarget;
  }

  function updateCamera() {
    const elevation = baseElevation + view.pitch;
    const horizontal = cameraRadiusCurrent * Math.cos(elevation);
    camera.position.set(
      cameraTarget.x + Math.sin(view.yaw) * horizontal,
      cameraTarget.y + cameraRadiusCurrent * Math.sin(elevation),
      cameraTarget.z + Math.cos(view.yaw) * horizontal,
    );
    camera.lookAt(cameraTarget);
  }

  let resizeObserver = null;
  try {
    if ('ResizeObserver' in window) {
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(stage);
      const chatPanelEl = stage.querySelector('.kb-office-chat-panel');
      if (chatPanelEl) resizeObserver.observe(chatPanelEl);
    }
  } catch {
    // The window resize listener below still keeps the framing usable.
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);

  resize();
  cameraRadiusCurrent = cameraRadiusEffective;
  targetYCurrent = targetYTarget;
  updateCamera();

  const clock = new THREE.Clock();
  let frameCount = 0;

  let destroyed = false;
  let rafId = 0;
  let officeState = 'idle';


  // ---------------------------------------------------------------------
  // Dynamic time-of-day skyline: the window sky follows the visitor's local
  // clock, and clicking the window previews Dawn / Day / Sunset / Night.
  // ---------------------------------------------------------------------
  const skyCanvas = skyTexture.image;
  const skyCtx = skyCanvas.getContext('2d');
  const SKY_W = skyCanvas.width;
  const SKY_H = skyCanvas.height;

  // Pre-rendered crescent moon: the shadow disc is punched out of the moon disc
  // with destination-out on a dedicated offscreen canvas, so it can never leave
  // a stray rim outside the moon (unlike an evenodd double-arc fill).
  const moonCanvas = document.createElement('canvas');
  moonCanvas.width = 128;
  moonCanvas.height = 128;
  const moonCtx = moonCanvas.getContext('2d');
  moonCtx.clearRect(0, 0, 128, 128);
  moonCtx.fillStyle = '#f6f4de';
  moonCtx.beginPath();
  moonCtx.arc(64, 64, 38, 0, Math.PI * 2);
  moonCtx.fill();
  moonCtx.globalCompositeOperation = 'destination-out';
  moonCtx.fillStyle = '#000';
  moonCtx.beginPath();
  moonCtx.arc(64 + 17, 64 - 11, 33, 0, Math.PI * 2);
  moonCtx.fill();
  moonCtx.globalCompositeOperation = 'source-over';

  // Fixed skyline layout (same seed as the original static skyline).
  const skylineBuildings = [];
  {
    let seed = 9187;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let layer = 0; layer < 2; layer += 1) {
      let x = -30;
      while (x < 1050) {
        const width = 34 + random() * 70;
        const height = 70 + random() * (layer === 0 ? 145 : 190);
        const top = SKY_H - height - (layer === 0 ? 45 : 0);
        const windows = [];
        if (layer === 1) {
          for (let wy = top + 16; wy < SKY_H - 18; wy += 24) {
            for (let wx = x + 9; wx < x + width - 9; wx += 15) {
              if (random() > 0.54) {
                const bright = random() > 0.26;
                windows.push({ x: wx, y: wy, bright, phase: random() * Math.PI * 2, hue: random() });
              } else {
                random();
              }
            }
          }
        }
        skylineBuildings.push({ layer, x, width, top, windows });
        x += width + 9 + random() * 17;
      }
    }
  }
  const skyStars = [];
  {
    let seed = 771;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 110; i += 1) {
      skyStars.push({ x: random() * SKY_W, y: random() * SKY_H * 0.72, r: 0.8 + random() * 1.8, phase: random() * Math.PI * 2 });
    }
  }
  const skyClouds = [
    { x: 170, y: 155, scale: 1.35, speed: 5.5 },
    { x: 790, y: 175, scale: 1.05, speed: 4.2 },
    { x: 490, y: 92, scale: 0.78, speed: 6.4 },
    { x: 920, y: 295, scale: 0.65, speed: 3.6 },
  ];

  // Keyframes across 24h. Colors are [r, g, b].
  const SKY_KEYS = [
    { h: 0, top: [12, 18, 48], mid: [24, 32, 74], horizon: [44, 50, 96], stars: 1, sun: 0, moon: 1, clouds: 0.12, lights: 1, cloudTint: [120, 130, 170] },
    { h: 4.6, top: [16, 22, 58], mid: [34, 40, 86], horizon: [70, 62, 104], stars: 0.9, sun: 0, moon: 0.9, clouds: 0.14, lights: 0.95, cloudTint: [130, 130, 175] },
    { h: 5.8, top: [92, 92, 160], mid: [196, 142, 176], horizon: [255, 184, 150], stars: 0.35, sun: 0.55, moon: 0.25, clouds: 0.45, lights: 0.55, cloudTint: [255, 214, 214] },
    { h: 7.2, top: [110, 160, 214], mid: [214, 190, 206], horizon: [255, 206, 170], stars: 0, sun: 0.9, moon: 0, clouds: 0.7, lights: 0.15, cloudTint: [255, 240, 232] },
    { h: 9, top: [78, 160, 222], mid: [150, 204, 234], horizon: [214, 234, 240], stars: 0, sun: 1, moon: 0, clouds: 0.85, lights: 0, cloudTint: [255, 255, 255] },
    { h: 13, top: [62, 150, 220], mid: [140, 200, 234], horizon: [206, 232, 240], stars: 0, sun: 1, moon: 0, clouds: 0.9, lights: 0, cloudTint: [255, 255, 255] },
    { h: 16.2, top: [86, 156, 216], mid: [168, 204, 226], horizon: [236, 220, 196], stars: 0, sun: 1, moon: 0, clouds: 0.8, lights: 0, cloudTint: [255, 250, 240] },
    { h: 17.6, top: [110, 120, 190], mid: [232, 150, 140], horizon: [255, 184, 112], stars: 0, sun: 1, moon: 0, clouds: 0.7, lights: 0.3, cloudTint: [255, 214, 180] },
    { h: 18.7, top: [70, 62, 130], mid: [206, 96, 116], horizon: [255, 146, 84], stars: 0.15, sun: 0.8, moon: 0.1, clouds: 0.55, lights: 0.7, cloudTint: [255, 184, 160] },
    { h: 20, top: [22, 26, 66], mid: [52, 48, 100], horizon: [110, 72, 110], stars: 0.8, sun: 0, moon: 0.8, clouds: 0.2, lights: 1, cloudTint: [140, 130, 170] },
    { h: 24, top: [12, 18, 48], mid: [24, 32, 74], horizon: [44, 50, 96], stars: 1, sun: 0, moon: 1, clouds: 0.12, lights: 1, cloudTint: [120, 130, 170] },
  ];
  const LIGHT_KEYS = [
    { h: 0, hemiSky: [150, 166, 220], hemiGround: [50, 48, 70], hemi: 0.95, amb: [170, 180, 230], ambI: 0.26, key: [150, 172, 236], keyI: 1.05, fill: [120, 150, 230], fillI: 0.7, lamp: 1.55, wall: [176, 184, 214], wainscot: [140, 154, 160], trim: [78, 66, 70] },
    { h: 4.6, hemiSky: [150, 166, 220], hemiGround: [50, 48, 70], hemi: 0.95, amb: [170, 180, 230], ambI: 0.26, key: [150, 172, 236], keyI: 1.05, fill: [120, 150, 230], fillI: 0.7, lamp: 1.5, wall: [176, 184, 214], wainscot: [140, 154, 160], trim: [78, 66, 70] },
    { h: 6, hemiSky: [255, 214, 206], hemiGround: [110, 90, 96], hemi: 1.25, amb: [255, 226, 216], ambI: 0.34, key: [255, 196, 170], keyI: 2.0, fill: [200, 190, 230], fillI: 0.9, lamp: 1.1, wall: [236, 214, 206], wainscot: [190, 196, 186], trim: [104, 74, 60] },
    { h: 8, hemiSky: [255, 236, 214], hemiGround: [111, 96, 86], hemi: 1.45, amb: [255, 242, 226], ambI: 0.38, key: [255, 226, 190], keyI: 2.7, fill: [170, 210, 236], fillI: 1.15, lamp: 0.85, wall: [251, 243, 228], wainscot: [198, 208, 189], trim: [106, 70, 48] },
    { h: 16.5, hemiSky: [255, 232, 201], hemiGround: [111, 96, 86], hemi: 1.45, amb: [255, 240, 218], ambI: 0.38, key: [255, 214, 174], keyI: 2.7, fill: [157, 208, 236], fillI: 1.15, lamp: 0.9, wall: [251, 243, 228], wainscot: [198, 208, 189], trim: [106, 70, 48] },
    { h: 18.2, hemiSky: [255, 196, 150], hemiGround: [120, 80, 70], hemi: 1.35, amb: [255, 210, 170], ambI: 0.36, key: [255, 170, 110], keyI: 2.5, fill: [255, 170, 130], fillI: 1.0, lamp: 1.1, wall: [250, 214, 182], wainscot: [196, 188, 160], trim: [112, 68, 46] },
    { h: 19.4, hemiSky: [220, 160, 160], hemiGround: [90, 66, 76], hemi: 1.1, amb: [230, 180, 180], ambI: 0.3, key: [240, 150, 130], keyI: 1.7, fill: [180, 150, 210], fillI: 0.8, lamp: 1.35, wall: [226, 190, 180], wainscot: [176, 176, 164], trim: [98, 66, 56] },
    { h: 20.5, hemiSky: [150, 166, 220], hemiGround: [50, 48, 70], hemi: 0.95, amb: [170, 180, 230], ambI: 0.26, key: [150, 172, 236], keyI: 1.05, fill: [120, 150, 230], fillI: 0.7, lamp: 1.55, wall: [176, 184, 214], wainscot: [140, 154, 160], trim: [78, 66, 70] },
    { h: 24, hemiSky: [150, 166, 220], hemiGround: [50, 48, 70], hemi: 0.95, amb: [170, 180, 230], ambI: 0.26, key: [150, 172, 236], keyI: 1.05, fill: [120, 150, 230], fillI: 0.7, lamp: 1.55, wall: [176, 184, 214], wainscot: [140, 154, 160], trim: [78, 66, 70] },
  ];

  function sampleKeys(keys, hour) {
    const h = ((hour % 24) + 24) % 24;
    let a = keys[0];
    let b = keys[keys.length - 1];
    for (let i = 0; i < keys.length - 1; i += 1) {
      if (h >= keys[i].h && h <= keys[i + 1].h) {
        a = keys[i];
        b = keys[i + 1];
        break;
      }
    }
    const t = b.h === a.h ? 0 : (h - a.h) / (b.h - a.h);
    const e = t * t * (3 - 2 * t);
    const out = {};
    Object.keys(a).forEach((k) => {
      if (k === 'h') return;
      if (Array.isArray(a[k])) out[k] = a[k].map((v, i) => v + (b[k][i] - v) * e);
      else out[k] = a[k] + (b[k] - a[k]) * e;
    });
    return out;
  }
  const rgb = (c, alpha = 1) => 'rgba(' + Math.round(c[0]) + ', ' + Math.round(c[1]) + ', ' + Math.round(c[2]) + ', ' + alpha + ')';
  const mixRgb = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

  function skyPhaseName(hour) {
    const h = ((hour % 24) + 24) % 24;
    if (h >= 5 && h < 8) return 'dawn';
    if (h >= 8 && h < 17) return 'day';
    if (h >= 17 && h < 20) return 'sunset';
    return 'night';
  }

  function softSkyCloud(x, y, scale, tint, alpha) {
    const puffs = [
      [-0.7, 0.15, 0.55],
      [-0.25, -0.08, 0.78],
      [0.3, 0.02, 0.7],
      [0.76, 0.18, 0.45],
      [0.02, 0.28, 0.6],
    ];
    puffs.forEach(([px, py, radius]) => {
      const cx = x + px * scale * 100;
      const cy = y + py * scale * 100;
      const r = radius * scale * 90;
      const glow = skyCtx.createRadialGradient(cx, cy, 0, cx, cy, r);
      glow.addColorStop(0, rgb(tint, 0.46 * alpha));
      glow.addColorStop(0.55, rgb(tint, 0.24 * alpha));
      glow.addColorStop(1, rgb(tint, 0));
      skyCtx.fillStyle = glow;
      skyCtx.beginPath();
      skyCtx.arc(cx, cy, r, 0, Math.PI * 2);
      skyCtx.fill();
    });
  }

  function drawSky(hour, time) {
    const k = sampleKeys(SKY_KEYS, hour);
    const ctx = skyCtx;
    const gradient = ctx.createLinearGradient(0, 0, 0, SKY_H);
    gradient.addColorStop(0, rgb(k.top));
    gradient.addColorStop(0.5, rgb(k.mid));
    gradient.addColorStop(1, rgb(k.horizon));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, SKY_W, SKY_H);

    // Stars.
    if (k.stars > 0.01) {
      skyStars.forEach((star) => {
        const twinkle = reduceMotion ? 0.85 : 0.65 + 0.35 * Math.sin(time * 2.2 + star.phase);
        ctx.fillStyle = 'rgba(255, 250, 230, ' + (k.stars * twinkle).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Moon travels across the sky overnight (20:00 -> 5:00).
    if (k.moon > 0.01) {
      const nightHour = hour >= 20 ? hour - 20 : hour + 4;
      const t = clamp(nightHour / 9, 0, 1);
      const mx = 150 + t * (SKY_W - 300);
      const my = 330 - Math.sin(Math.PI * t) * 210;
      const glow = ctx.createRadialGradient(mx, my, 4, mx, my, 130);
      glow.addColorStop(0, 'rgba(220, 230, 255, ' + (0.55 * k.moon).toFixed(3) + ')');
      glow.addColorStop(1, 'rgba(200, 214, 255, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, SKY_W, SKY_H);
      // Crescent from the pre-rendered offscreen moon (clean cutout).
      ctx.globalAlpha = k.moon;
      ctx.drawImage(moonCanvas, mx - 64, my - 64);
      ctx.globalAlpha = 1;
    }

    // Drifting clouds.
    if (k.clouds > 0.02) {
      skyClouds.forEach((cloud) => {
        const span = SKY_W + 300;
        const x = ((cloud.x + (reduceMotion ? 0 : time * cloud.speed)) % span + span) % span - 150;
        softSkyCloud(x, cloud.y, cloud.scale, k.cloudTint, k.clouds);
      });
    }

    // Skyline.
    skylineBuildings.forEach((b) => {
      const dayColor = b.layer === 0 ? [92, 124, 142] : [52, 80, 100];
      const nightColor = b.layer === 0 ? [30, 38, 70] : [16, 22, 46];
      const body = mixRgb(dayColor, nightColor, clamp(k.lights * 1.1, 0, 1) * (k.stars > 0.5 ? 1 : 0.85));
      const alpha = b.layer === 0 ? 0.72 : 0.94;
      ctx.fillStyle = rgb(body, alpha);
      ctx.fillRect(b.x, b.top, b.width, SKY_H - b.top);
      if (b.layer === 0) return;
      b.windows.forEach((w) => {
        // Daytime windows: faint warm reflections like the original skyline.
        const dayAlpha = w.bright ? 0.5 : 0.28;
        const dayColorW = w.bright ? [255, 212, 143] : [255, 238, 195];
        const flicker = reduceMotion ? 1 : 0.82 + 0.18 * Math.sin(time * 1.3 + w.phase);
        const lit = k.lights * flicker;
        const nightColorW = w.hue > 0.8 ? [150, 236, 255] : w.hue > 0.62 ? [255, 176, 214] : [255, 214, 120];
        const color = mixRgb(dayColorW, nightColorW, clamp(k.lights, 0, 1));
        const a = dayAlpha * (1 - k.lights) + 0.95 * lit;
        if (k.lights > 0.35) {
          ctx.fillStyle = rgb(nightColorW, 0.18 * lit);
          ctx.fillRect(w.x - 3, w.y - 3, 11, 14);
        }
        ctx.fillStyle = rgb(color, clamp(a, 0, 1));
        ctx.fillRect(w.x, w.y, 5, 8);
      });
    });

    // Sun travels left to right between 5:30 and 19:00, drawn in front of the skyline.
    if (k.sun > 0.01) {
      const t = clamp((hour - 5.5) / 13.5, 0, 1);
      // Stay in the side panes near the horizon so Kitty's head never hides the low sun.
      const sx = SKY_W * (0.24 + 0.52 * t);
      // Keep the low sun above the skyline so it stays visible at dawn and sunset.
      const sy = 400 - Math.sin(Math.PI * t) * 270;
      const warm = clamp(1 - Math.sin(Math.PI * t) * 1.2, 0, 1);
      const sunColor = mixRgb([255, 236, 180], [255, 170, 100], warm);
      const glow = ctx.createRadialGradient(sx, sy, 5, sx, sy, 190);
      glow.addColorStop(0, rgb(mixRgb(sunColor, [255, 255, 255], 0.3), 0.95 * k.sun));
      glow.addColorStop(0.28, rgb(sunColor, 0.66 * k.sun));
      glow.addColorStop(1, rgb(sunColor, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, SKY_W, SKY_H);
      ctx.fillStyle = rgb(sunColor, k.sun);
      ctx.beginPath();
      ctx.arc(sx, sy, 50, 0, Math.PI * 2);
      ctx.fill();
    }


    skyTexture.needsUpdate = true;
  }

  const SKY_MODES = ['live', 'dawn', 'day', 'sunset', 'night'];
  const SKY_MODE_HOURS = { dawn: 6.5, day: 12.5, sunset: 18.4, night: 22.5 };
  const SKY_MODE_LABELS = { live: 'Live (Auto)', dawn: 'Dawn', day: 'Day', sunset: 'Sunset', night: 'Night' };
  let skyModeIndex = 0;
  let skyDisplayHour = null;
  let skyLampFactor = 1;
  let skyLastDraw = -1;
  const tmpColorA = new THREE.Color();

  function localHourNow() {
    const now = new Date();
    return now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
  }

  function skyTargetHour() {
    const mode = SKY_MODES[skyModeIndex];
    return mode === 'live' ? localHourNow() : SKY_MODE_HOURS[mode];
  }

  function applyRoomLighting(hour) {
    const l = sampleKeys(LIGHT_KEYS, hour);
    hemisphere.color.setRGB(l.hemiSky[0] / 255, l.hemiSky[1] / 255, l.hemiSky[2] / 255, THREE.SRGBColorSpace);
    hemisphere.groundColor.setRGB(l.hemiGround[0] / 255, l.hemiGround[1] / 255, l.hemiGround[2] / 255, THREE.SRGBColorSpace);
    hemisphere.intensity = l.hemi;
    ambient.color.setRGB(l.amb[0] / 255, l.amb[1] / 255, l.amb[2] / 255, THREE.SRGBColorSpace);
    ambient.intensity = l.ambI;
    keyLight.color.setRGB(l.key[0] / 255, l.key[1] / 255, l.key[2] / 255, THREE.SRGBColorSpace);
    keyLight.intensity = l.keyI;
    windowFill.color.setRGB(l.fill[0] / 255, l.fill[1] / 255, l.fill[2] / 255, THREE.SRGBColorSpace);
    windowFill.intensity = l.fillI;
    skyLampFactor = l.lamp;
    wallFinish.color.setRGB(l.wall[0] / 255, l.wall[1] / 255, l.wall[2] / 255, THREE.SRGBColorSpace);
    wainscotFinish.color.setRGB(l.wainscot[0] / 255, l.wainscot[1] / 255, l.wainscot[2] / 255, THREE.SRGBColorSpace);
    trimFinish.color.setRGB(l.trim[0] / 255, l.trim[1] / 255, l.trim[2] / 255, THREE.SRGBColorSpace);
    // Outside the room, match the wall paint so any edge reads as the same room.
    tmpColorA.copy(wallFinish.color);
    scene.background = tmpColorA.clone();
    renderer.setClearColor(tmpColorA, 1);
  }

  function updateSky(dt) {
    const target = skyTargetHour();
    if (skyDisplayHour === null) {
      skyDisplayHour = target;
    } else {
      // Move along the shortest path around the 24h clock.
      let diff = target - skyDisplayHour;
      if (diff > 12) diff -= 24;
      if (diff < -12) diff += 24;
      const ease = reduceMotion ? 1 : 1 - Math.exp(-dt * 1.6);
      skyDisplayHour = ((skyDisplayHour + diff * ease) % 24 + 24) % 24;
      if (Math.abs(diff) < 0.002) skyDisplayHour = target;
    }
    // Redraw at ~20 fps; the sky changes slowly and this keeps SwiftShader cheap.
    if (skyLastDraw < 0 || elapsed - skyLastDraw > 0.05 || reduceMotion) {
      skyLastDraw = elapsed;
      drawSky(skyDisplayHour, elapsed);
    }
    applyRoomLighting(skyDisplayHour);
    const mode = SKY_MODES[skyModeIndex];
    stage.dataset.skyMode = mode;
    stage.dataset.skyPhase = skyPhaseName(skyDisplayHour);
    stage.dataset.skyHour = skyDisplayHour.toFixed(2);
  }

  function cycleSkyMode() {
    skyModeIndex = (skyModeIndex + 1) % SKY_MODES.length;
    const mode = SKY_MODES[skyModeIndex];
    const lines = {
      live: 'Back to live time. The window follows your local clock again.',
      dawn: 'Dawn preview. Soft peach skies and a sleepy sunrise over the city.',
      day: 'Daytime preview. Bright blue skies and fluffy clouds outside.',
      sunset: 'Golden hour preview. Warm sunset light spills across the office.',
      night: 'Night preview. Moonlight, stars and the city lights coming on.',
    };
    stage.dataset.skyMode = mode;
    onObjectClick?.({ action: 'window', line: lines[mode] + ' (Window: ' + SKY_MODE_LABELS[mode] + ')' });
  }

  function animate() {
    if (destroyed) return;
    rafId = requestAnimationFrame(animate);

    const dt = Math.min(clock.getDelta(), 0.05);
    elapsed += dt;
    frameCount += 1;

    view.yaw = damp(view.yaw, view.targetYaw, 10, dt);
    view.pitch = damp(view.pitch, view.targetPitch, 10, dt);
    panelOffsetCurrent = damp(panelOffsetCurrent, panelOffsetTarget, 6.5, dt);
    cameraTarget.x = panelOffsetCurrent;
    targetYCurrent = damp(targetYCurrent, targetYTarget, 6.5, dt);
    cameraTarget.y = targetYCurrent;
    cameraRadiusCurrent = damp(cameraRadiusCurrent, cameraRadiusEffective, 6.5, dt);
    updateCamera();

    const pointerEase = 1 - Math.exp(-dt * 3.8);
    pointer.x += (pointer.targetX - pointer.x) * pointerEase;
    pointer.y += (pointer.targetY - pointer.y) * pointerEase;

    mood.hop *= Math.exp(-dt * 7.2);
    mood.tiltTarget *= Math.exp(-dt * 2.1);
    mood.tilt = damp(mood.tilt, mood.tiltTarget, 10, dt);

    const waveTarget = elapsed < waveUntil ? 1 : 0;
    waveBlend = damp(waveBlend, waveTarget, 11, dt);

    // Head follows the pointer a little, breathes and bobs gently while working.
    const idleBob = Math.sin(elapsed * 1.45) * 0.02 * idleMotion;
    headRig.position.set(
      HEAD_BASE.x + pointer.x * 0.05,
      HEAD_BASE.y + idleBob + pointer.y * 0.02 * idleMotion + mood.hop,
      HEAD_BASE.z,
    );
    headRig.rotation.set(
      -pointer.y * 0.028 * idleMotion + Math.sin(elapsed * 0.8) * 0.004 * idleMotion,
      pointer.x * 0.072 * idleMotion + Math.sin(elapsed * 0.55) * 0.006 * idleMotion,
      mood.tilt + Math.sin(elapsed * 0.9) * 0.006 * idleMotion,
    );

    if (elapsed > nextBlink) {
      blinkEnd = elapsed + 0.13;
      nextBlink = elapsed + 2.7 + Math.random() * 3.1;
    }
    const blinkScale = elapsed < blinkEnd ? 0.11 : 1;
    leftEye.scale.y = 0.15 * blinkScale;
    rightEye.scale.y = 0.15 * blinkScale;

    if (kittyModelReady) {
      // Drive the GLB with the same mood/idle signals as the procedural head.
      const happy = officeState === 'happy';
      const thinkingNow = officeState === 'thinking';
      const talkingNow = officeState === 'talking';
      const sway = Math.sin(elapsed * 0.7) * 0.012 * idleMotion;
      const breathe = Math.sin(elapsed * 1.55) * 0.008 * idleMotion;
      let bob = idleBob * 0.8;
      let tilt = mood.tilt + sway;
      let nod = -pointer.y * 0.03 * idleMotion;
      let turn = pointer.x * 0.09 * idleMotion;
      if (thinkingNow) {
        bob += Math.sin(elapsed * 4.4) * 0.025 * idleMotion;
        tilt += Math.sin(elapsed * 2.2) * 0.05 * idleMotion;
      }
      if (talkingNow) {
        bob += Math.abs(Math.sin(elapsed * 6.5)) * 0.045 * idleMotion;
        nod += Math.sin(elapsed * 6.5) * 0.05 * idleMotion;
        tilt += Math.sin(elapsed * 3.8) * 0.03 * idleMotion;
      }
      if (happy) bob += Math.abs(Math.sin(elapsed * 5.2)) * 0.06 * idleMotion;
      bob += waveBlend * Math.abs(Math.sin(elapsed * 7)) * 0.07;
      tilt += waveBlend * Math.sin(elapsed * 7) * 0.06;
      if (sip.active) nod += 0.08 * Math.sin(Math.PI * clamp(sip.time / 1.35, 0, 1));
      kittyModel.position.set(pointer.x * 0.03, bob + mood.hop + breathe, 0);
      kittyModel.rotation.set(nod, turn, tilt);
      const squash = 1 + breathe;
      kittyModel.scale.set(1, squash, 1);
    }

    // Torso breathes.
    const breath = 1 + Math.sin(elapsed * 1.55) * 0.006 * idleMotion;
    torso.scale.set(0.98, breath, 0.72);

    // Left paw types; faster when Kitty is thinking/calling tools, lively nod when talking.
    const isThinking = officeState === 'thinking';
    const isTalking = officeState === 'talking';
    const typeFreq = isThinking ? 16.5 : isTalking ? 10.5 : 8.2;
    const typeAmp = isThinking ? 0.024 : isTalking ? 0.016 : 0.012;
    if (isThinking) {
      mood.tiltTarget = Math.sin(elapsed * 2.2) * 0.035;
    } else if (isTalking) {
      mood.hop = Math.max(mood.hop, Math.abs(Math.sin(elapsed * 6.5)) * 0.028);
      mood.tiltTarget = Math.sin(elapsed * 3.8) * 0.024;
    }
    leftArm.position.y = 2.68 + Math.sin(elapsed * typeFreq) * typeAmp * idleMotion;
    leftArm.rotation.x = Math.sin(elapsed * typeFreq) * (isThinking ? 0.065 : 0.03) * idleMotion + Math.sin(elapsed * 21) * 0.008 * idleMotion;
    leftArm.rotation.z = 0;
    rightArm.position.y = 2.68 + Math.sin(elapsed * 2.2 + 1.1) * 0.008 * idleMotion;
    rightArm.rotation.x = Math.sin(elapsed * 2.2) * 0.014 * idleMotion - waveBlend * 0.24;
    rightArm.rotation.z = waveBlend * (2.04 + Math.sin(elapsed * 10.5) * 0.16);
    rightArm.rotation.y = -waveBlend * 0.16;

    // Coffee lift.
    if (sip.active) {
      sip.time += dt;
      const progress = clamp(sip.time / (reduceMotion ? 0.7 : 1.35), 0, 1);
      const lift = Math.sin(Math.PI * progress) * (reduceMotion ? 0.35 : 1);
      mugGroup.position.set(
        mugBase.x - 0.72 * lift,
        mugBase.y + 1.38 * lift,
        mugBase.z - 0.12 * lift,
      );
      mugGroup.rotation.z = -0.34 * lift;
      mugGroup.rotation.x = 0.12 * lift;
      if (progress >= 1) {
        sip.active = false;
        mugGroup.position.copy(mugBase);
        mugGroup.rotation.set(0, 0, 0);
      }
    } else {
      mugGroup.position.copy(mugBase);
      mugGroup.rotation.set(0, 0, 0);
    }

    // Steam above the mug.
    steamSprites.forEach((sprite, index) => {
      if (idleMotion) {
        const progress = (elapsed * 0.2 + index * 0.34) % 1;
        sprite.position.set(
          Math.sin(elapsed * 0.8 + index * 2.1) * 0.08,
          0.54 + progress * 0.58,
          Math.sin(elapsed * 0.55 + index * 1.7) * 0.05,
        );
        sprite.material.opacity = Math.sin(Math.PI * progress) * 0.27;
        sprite.scale.set(0.33 + progress * 0.16, 0.46 + progress * 0.22, 1);
      } else {
        sprite.position.set((index - 1) * 0.09, 0.7 + index * 0.13, 0);
        sprite.material.opacity = 0.13;
        sprite.scale.set(0.36, 0.48, 1);
      }
    });

    // Paperwork reacts when stamped.
    paperKick *= Math.exp(-dt * 11.5);
    paperGroup.position.y = PAPER_BASE_Y + paperKick * 0.035;
    stampAnim *= Math.exp(-dt * 8);
    stampMark.scale.setScalar(1 + stampAnim * 0.2);

    // Phone gives a tiny bump when it buzzes.
    phonePulse *= Math.exp(-dt * 8);
    phoneGroup.scale.setScalar(1 + phonePulse * 0.032);

    updateSky(dt);

    // The practical lamp throws a small warm pulse.
    lampLight.intensity = ((officeState === 'thinking' ? 7.1 : 6.2) + Math.sin(elapsed * (officeState === 'thinking' ? 4.2 : 1.9)) * 0.45 * idleMotion) * skyLampFactor;

    renderer.render(scene, camera);
  }

  animate();

  function setState(nextState) {
    const prev = officeState;
    officeState = nextState;
    if (nextState === 'happy' && prev !== 'happy') {
      setReaction('wave');
      mood.hop = Math.max(mood.hop, 0.065);
    } else if (nextState === 'thinking' && prev !== 'thinking') {
      mood.hop = Math.max(mood.hop, 0.03);
    } else if (nextState === 'talking' && prev !== 'talking') {
      setReaction('nod');
    }
  }

  function setPanelOffset(offset) {
    desktopPanelOffset = clamp(offset, -4.5, 4.5);
    updateFramingTargets();
  }

  function setChatPanelOpen(open) {
    chatPanelOpen = Boolean(open);
    updateFramingTargets();
  }

  function triggerReaction(kind) {
    if (kind === 'wave') setReaction('wave');
    else if (kind === 'nod') setReaction('nod');
    else if (kind === 'sip') startSip();
    else if (kind === 'stamp') stampPaper();
    else if (kind === 'phone') {
      phonePulse = 1;
      setReaction('nod');
    }
  }

  function getRadioState() {
    return {
      playing: radioState.playing,
      volumeIndex: radioVolumeIndex,
      volumeLevel: radioVolumeLevels[radioVolumeIndex],
      volumePercent: Math.round(radioVolumeLevels[radioVolumeIndex] * 100),
    };
  }

  function destroy() {
    destroyed = true;
    window.cancelAnimationFrame(rafId);
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    window.removeEventListener('resize', resize);
    window.removeEventListener('orientationchange', resize);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    try {
      radioEngine?.stop();
    } catch {
      // Ignore audio teardown errors.
    }
    renderer.dispose();
  }

  return {
    renderer,
    scene,
    camera,
    resize,
    setState,
    setPanelOffset,
    setChatPanelOpen,
    triggerReaction,
    toggleRadio: () => toggleRadioPlay(),
    cycleRadioVolume: () => cycleRadioVolume(),
    getRadioState,
    destroy,
  };
}
