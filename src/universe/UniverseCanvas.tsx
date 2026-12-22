import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  ConstellationLayoutMode,
  drawConstellationCanvas,
} from '../astronymic';
import { RuneStyle } from '../runeStyle';
import {
  AstronymicMessageGeometry3D,
  EdgeLabel3D,
  buildMessageGeometry3D,
} from './astronymicGeometry3d';
import {
  type CelestialEntity,
  type PhysicsTickPayload,
} from './celestialPhysics';
import {
  type CelestialEntityVisual,
  createBlackHoleVisual,
  createWhiteHoleVisual,
} from './celestialShaders';
import {
  ClusterId,
  STAR_ACCENT_PALETTE,
  UNIVERSE_CLUSTERS,
  UniverseLink,
  UniverseMessage,
  UniverseVisualSettings,
} from './messages';
import {
  EnergyVisualProfile,
  analyzeTextEnergyDeterministic,
  getEnergyVisualProfile,
} from './sentimentEnergy';
import {
  type LifecycleState,
  getLifecycleMeta,
  normalizeLifecycleState,
} from './lifecycle';
import {
  type EmergentFieldSnapshot,
  analyzeEmergentField,
} from './emergentField';

export type UniverseMode = 'explore' | 'inspect' | 'compose';
export type ComposePhase = 'typing' | 'casting';

export interface CameraFlightTarget {
  position: [number, number, number];
  target: [number, number, number];
  nonce: number;
}

export interface CameraNavReadout {
  ra: string;
  dec: string;
  dist: string;
}

export interface ProjectedOverlayLabel {
  id: string;
  x: number;
  y: number;
  text: string;
  subtext?: string;
  kind: 'hover' | 'order' | 'glyph';
}

export interface UniversePhysicsBridge {
  applyPhysicsTick: (tick: PhysicsTickPayload) => void;
  getLiveCompositionPosition: (id: string) => [number, number, number] | null;
  getLiveCompositionDistortion: (id: string) => number;
  getLiveCompositionLifecycle: (id: string) => LifecycleState;
  getLiveCompositionTransformProgress: (id: string) => number;
  getLiveEntityPosition: (id: string) => [number, number, number] | null;
  triggerConsumptionBurst: (
    position: [number, number, number],
    entityPosition?: [number, number, number]
  ) => void;
  triggerCoalesceBurst: (position: [number, number, number]) => void;
}

interface UniverseCanvasProps {
  messages: UniverseMessage[];
  links: UniverseLink[];
  celestialEntities: CelestialEntity[];
  mode: UniverseMode;
  composePhase: ComposePhase;
  selectedMessageId: string | null;
  selectedEntityId: string | null;
  selectedGlyphIndex: number | null;
  activeCluster: ClusterId | null;
  isMovingSelected: boolean;
  isLinkingMode: boolean;
  composeText: string;
  composeLayoutMode: ConstellationLayoutMode;
  composeSeedOffset: number;
  showReadingOrder: boolean;
  visualSettings: UniverseVisualSettings;
  runeStyle: RuneStyle;
  flightTarget: CameraFlightTarget | null;
  physicsBridgeRef?: MutableRefObject<UniversePhysicsBridge | null>;
  onSelectMessage: (id: string) => void;
  onSelectEntity?: (id: string) => void;
  onSelectGlyph: (messageId: string, charIndex: number) => void;
  onMoveMessage: (messageId: string, position: [number, number, number]) => void;
  onNavReadout?: (readout: CameraNavReadout) => void;
}

// Reusable scratch math objects (zero per-frame GC)
const _v3a = new THREE.Vector3();
const _v3b = new THREE.Vector3();
const _v3c = new THREE.Vector3();
const _v3d = new THREE.Vector3();
const _mouse = new THREE.Vector2();
const _dragPlane = new THREE.Plane();
const _dragHit = new THREE.Vector3();
const _dragOffset = new THREE.Vector3();
const _camDir = new THREE.Vector3();

const COMPOSE_STAGE_ORIGIN = new THREE.Vector3(0, 0, 48);

function createFourPointStarTexture(hollow = false): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(c, c, 2, c, c, c * 0.85);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.24, 'rgba(215,232,255,0.45)');
  grad.addColorStop(0.6, 'rgba(130,175,235,0.08)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const outer = size * 0.41;
  const inner = outer * 0.27;
  ctx.beginPath();
  ctx.moveTo(c, c - outer);
  ctx.quadraticCurveTo(c + inner * 0.55, c - inner * 0.55, c + outer, c);
  ctx.quadraticCurveTo(c + inner * 0.55, c + inner * 0.55, c, c + outer);
  ctx.quadraticCurveTo(c - inner * 0.55, c + inner * 0.55, c - outer, c);
  ctx.quadraticCurveTo(c - inner * 0.55, c - inner * 0.55, c, c - outer);
  ctx.closePath();

  if (hollow) {
    ctx.strokeStyle = 'rgba(255,255,255,0.96)';
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.fillStyle = 'rgba(14,22,40,0.65)';
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.98)';
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createGlowDiscTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.25, 'rgba(205,224,255,0.36)');
  grad.addColorStop(0.58, 'rgba(130,170,235,0.09)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createNebulaCloudTexture(
  innerColor: string,
  midColor: string
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  const grad = ctx.createRadialGradient(c, c, 8, c, c, c);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.45, midColor);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface ConstellationSceneEntry {
  id: string;
  cacheKey: string;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  glyphHitMeshes: THREE.Mesh[];
  starGeo: THREE.BufferGeometry;
  haloGeo: THREE.BufferGeometry;
  lineGeo: THREE.BufferGeometry;
  baseStarPos: Float32Array;
  baseLinePos: Float32Array;
  starMat: THREE.ShaderMaterial;
  haloMat: THREE.PointsMaterial;
  lineMat: THREE.LineBasicMaterial;
  beaconSprite: THREE.Sprite;
  fluxPoints: THREE.Points;
  fluxMat: THREE.PointsMaterial;
  fluxSeeds: Float32Array; // [angle, radius, yOffset, speed] per particle
  fluxPositions: Float32Array;
  energyProfile: EnergyVisualProfile;
  energyTintColor: THREE.Color;
  secondaryTintColor: THREE.Color;
  baseHaloColor: THREE.Color;
  baseLineColor: THREE.Color;
  geometry3D: AstronymicMessageGeometry3D;
  basePosition: THREE.Vector3;
  targetPosition: THREE.Vector3;
  currentDistortion: number;
  targetDistortion: number;
  wasDistorted: boolean;
  lifecycleState: LifecycleState;
  transformProgress: number;
  currentTransformProgress: number;
  energy: number;
  valenceMix: number;
  kind: UniverseMessage['kind'];
  accent: UniverseMessage['accent'];
}

interface LinkSceneEntry {
  id: string;
  sourceId: string;
  targetId: string;
  line: THREE.Line;
  mat: THREE.LineBasicMaterial;
}

interface DissolvingFragment {
  points: THREE.Points;
  lines: THREE.LineSegments | null;
  bornAt: number;
  duration: number;
}

interface ConsumptionBurst {
  group: THREE.Group;
  ring: THREE.LineLoop;
  ringMat: THREE.LineBasicMaterial;
  particles: THREE.Points;
  particleMat: THREE.PointsMaterial;
  velocities: Float32Array;
  bornAt: number;
  duration: number;
  mode: 'consume' | 'coalesce';
}

const STAR_POINT_VERTEX = `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;
  uniform float uPixelRatio;
  uniform float uSizeScale;
  uniform float uTime;
  varying float vTwinkle;
  varying vec3 vColor;

  void main() {
    vTwinkle = 0.86 + 0.14 * sin(uTime * 1.45 + aPhase);
    vColor = aColor;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(1.5, -mvPos.z);
    gl_PointSize = clamp(aSize * uSizeScale * uPixelRatio * (180.0 / dist), 3.0, 96.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const STAR_POINT_FRAGMENT = `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uOpacity;
  varying float vTwinkle;
  varying vec3 vColor;

  void main() {
    vec4 tex = texture2D(uMap, gl_PointCoord);
    if (tex.a < 0.02) discard;
    vec3 col = vColor * uColor * uIntensity * vTwinkle;
    gl_FragColor = vec4(col, tex.a * uOpacity);
  }
`;

const BG_STAR_VERTEX = `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;
  uniform float uPixelRatio;
  uniform float uTime;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;
    vAlpha = 0.45 + 0.55 * (0.5 + 0.5 * sin(uTime * 0.75 + aPhase));
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(12.0, -mvPos.z);
    gl_PointSize = clamp(aSize * uPixelRatio * (260.0 / dist), 1.0, 8.5);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BG_STAR_FRAGMENT = `
  uniform sampler2D uMap;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 tex = texture2D(uMap, gl_PointCoord);
    if (tex.a < 0.02) discard;
    gl_FragColor = vec4(vColor, tex.a * vAlpha * 0.85);
  }
`;

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const meshLike = obj as THREE.Mesh | THREE.Points | THREE.LineSegments;
    if (meshLike.geometry) {
      meshLike.geometry.dispose();
    }
    const mat = (meshLike as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => m.dispose());
    } else if (mat) {
      mat.dispose();
    }
  });
}

function buildCurvePositions(
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  out: Float32Array,
  segments = 24
): void {
  const dist = p1.distanceTo(p2);
  const arch = Math.min(4.2, Math.max(1.1, dist * 0.16));
  const midX = (p1.x + p2.x) * 0.5;
  const midY = (p1.y + p2.y) * 0.5 + arch;
  const midZ = (p1.z + p2.z) * 0.5 - arch * 0.35;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const inv = 1 - t;
    out[i * 3] = inv * inv * p1.x + 2 * inv * t * midX + t * t * p2.x;
    out[i * 3 + 1] = inv * inv * p1.y + 2 * inv * t * midY + t * t * p2.y;
    out[i * 3 + 2] = inv * inv * p1.z + 2 * inv * t * midZ + t * t * p2.z;
  }
}

/**
 * Fallback 2D celestial viewer if WebGL is completely unavailable on a client device.
 */
function FallbackUniverse2D({
  messages,
  mode,
  selectedMessageId,
  composeText,
  composeLayoutMode,
  composeSeedOffset,
  runeStyle,
  onSelectMessage,
}: Pick<
  UniverseCanvasProps,
  | 'messages'
  | 'mode'
  | 'selectedMessageId'
  | 'composeText'
  | 'composeLayoutMode'
  | 'composeSeedOffset'
  | 'runeStyle'
  | 'onSelectMessage'
>) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.clientWidth || 960;
    const h = canvas.clientHeight || 600;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#05070c';
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 160; i++) {
      const sx = ((i * 197.3) % 1) * w;
      const sy = ((i * 313.7) % 1) * h;
      const r = i % 5 === 0 ? 1.5 : 0.9;
      ctx.fillStyle = `rgba(198, 218, 248, ${0.18 + (i % 7) * 0.08})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const activeMsg = messages.find((m) => m.id === selectedMessageId);
    const activeText =
      mode === 'compose' ? composeText : activeMsg?.text ?? messages[0]?.text ?? 'SHARK';

    const geom = buildMessageGeometry3D(
      activeText,
      mode === 'compose' ? composeLayoutMode : activeMsg?.layoutMode ?? 'branching',
      mode === 'compose' ? composeSeedOffset : activeMsg?.seedOffset ?? 0
    );
    if (geom.diagrams.length > 0) {
      const cols = geom.diagrams.length === 1 ? 1 : 2;
      const rows = Math.ceil(geom.diagrams.length / cols);
      const cellW = Math.min(460, (w - 80) / cols);
      const cellH = Math.min(260, (h - 140) / rows);
      const startX = (w - cols * cellW) / 2;
      const startY = (h - rows * cellH) / 2;

      geom.diagrams.forEach((d, idx) => {
        const c = idx % cols;
        const r = Math.floor(idx / cols);
        drawConstellationCanvas(
          ctx,
          d,
          startX + c * cellW + 16,
          startY + r * cellH + 16,
          cellW - 32,
          cellH - 32,
          runeStyle,
          { color: '#dce9ff' }
        );
      });
    }
  }, [
    messages,
    mode,
    selectedMessageId,
    composeText,
    composeLayoutMode,
    composeSeedOffset,
    runeStyle,
  ]);

  return (
    <div className="relative w-full h-full bg-[#05070c]">
      <canvas ref={canvasRef} className="w-full h-full block" />
      {mode === 'explore' && (
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 flex flex-wrap gap-2 justify-center max-w-2xl px-4">
          {messages.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onSelectMessage(m.id)}
              className="px-3 py-1.5 text-xs bg-[#0d1220] border border-[#bacce8]/20 text-[#f0eee9] hover:border-[#7da8e6] cursor-pointer"
            >
              {m.title}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function UniverseCanvas(props: UniverseCanvasProps) {
  const {
    messages,
    links,
    celestialEntities,
    mode,
    composePhase,
    selectedMessageId,
    selectedGlyphIndex,
    activeCluster,
    isMovingSelected,
    composeText,
    composeLayoutMode,
    composeSeedOffset,
    visualSettings,
    runeStyle,
    flightTarget,
    physicsBridgeRef,
    onSelectMessage,
  } = props;

  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [overlayLabels, setOverlayLabels] = useState<ProjectedOverlayLabel[]>(
    []
  );

  const propsRef = useRef(props);
  propsRef.current = props;

  const engineRef = useRef<{
    syncMessages: () => void;
    syncLinks: () => void;
    syncEntities: () => void;
    syncCompose: () => void;
    syncVisuals: () => void;
    syncGlyphFocus: () => void;
    flyTo: (pos: [number, number, number], target: [number, number, number]) => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    const isSoftwareGl = detectSoftwareGl();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const pixelRatio = isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(
      Math.max(1, container.clientWidth),
      Math.max(1, container.clientHeight)
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(0x04060b, 1);

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    const onContextRestored = () => {
      setWebglFailed(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener(
      'webglcontextrestored',
      onContextRestored
    );

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x04060b);
    scene.fog = new THREE.FogExp2(0x04060b, 0.0042);

    const camera = new THREE.PerspectiveCamera(
      48,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.2,
      460
    );
    camera.position.set(0, 6, 40);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.065;
    controls.rotateSpeed = 0.55;
    controls.zoomSpeed = 0.85;
    controls.panSpeed = 0.75;
    controls.minDistance = 2.6;
    controls.maxDistance = 120;
    controls.target.set(0, 0, -6);
    controls.update();

    // Shared procedural textures
    const starFilledTex = createFourPointStarTexture(false);
    const starHollowTex = createFourPointStarTexture(true);
    const glowDiscTex = createGlowDiscTexture();
    const nebulaBlueTex = createNebulaCloudTexture(
      'rgba(34, 68, 128, 0.22)',
      'rgba(18, 34, 72, 0.08)'
    );
    const nebulaVioletTex = createNebulaCloudTexture(
      'rgba(62, 48, 114, 0.18)',
      'rgba(28, 22, 58, 0.06)'
    );

    // === 1. Multi-layer deep background starfield ===
    const bgStarCount = 2600;
    const bgPositions = new Float32Array(bgStarCount * 3);
    const bgSizes = new Float32Array(bgStarCount);
    const bgPhases = new Float32Array(bgStarCount);
    const bgColors = new Float32Array(bgStarCount * 3);
    const bgPalette = [
      new THREE.Color('#dce8ff'),
      new THREE.Color('#f5f2eb'),
      new THREE.Color('#9cbef0'),
      new THREE.Color('#c6bdf0'),
      new THREE.Color('#ffffff'),
    ];

    for (let i = 0; i < bgStarCount; i++) {
      const u = ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
      const v = ((Math.sin(i * 78.233) * 28411.137) % 1 + 1) % 1;
      const w = ((Math.sin(i * 45.164) * 19384.723) % 1 + 1) % 1;

      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const radius = 58 + Math.pow(w, 0.7) * 220;

      bgPositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      bgPositions[i * 3 + 1] = radius * Math.cos(phi);
      bgPositions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);

      bgSizes[i] = w > 0.94 ? 2.8 + (w - 0.94) * 26 : 0.9 + w * 1.5;
      bgPhases[i] = u * Math.PI * 20;

      const col = bgPalette[i % bgPalette.length];
      bgColors[i * 3] = col.r;
      bgColors[i * 3 + 1] = col.g;
      bgColors[i * 3 + 2] = col.b;
    }

    const bgGeo = new THREE.BufferGeometry();
    bgGeo.setAttribute('position', new THREE.BufferAttribute(bgPositions, 3));
    bgGeo.setAttribute('aSize', new THREE.BufferAttribute(bgSizes, 1));
    bgGeo.setAttribute('aPhase', new THREE.BufferAttribute(bgPhases, 1));
    bgGeo.setAttribute('aColor', new THREE.BufferAttribute(bgColors, 3));

    const bgMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: glowDiscTex },
        uPixelRatio: { value: pixelRatio },
        uTime: { value: 0 },
      },
      vertexShader: BG_STAR_VERTEX,
      fragmentShader: BG_STAR_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const bgStars = new THREE.Points(bgGeo, bgMat);
    bgStars.frustumCulled = false;
    scene.add(bgStars);

    // === 2. Restrained deep-space nebula atmosphere layers ===
    const atmosphereGroup = new THREE.Group();
    const nebulaConfigs: {
      pos: [number, number, number];
      scale: number;
      tex: THREE.CanvasTexture;
      baseOpacity: number;
    }[] = [
      { pos: [-44, 16, -58], scale: 88, tex: nebulaBlueTex, baseOpacity: 0.34 },
      { pos: [48, 22, -66], scale: 94, tex: nebulaVioletTex, baseOpacity: 0.3 },
      { pos: [8, -32, -52], scale: 76, tex: nebulaBlueTex, baseOpacity: 0.24 },
      { pos: [-18, 28, -82], scale: 112, tex: nebulaVioletTex, baseOpacity: 0.22 },
      { pos: [26, -12, 8], scale: 62, tex: nebulaBlueTex, baseOpacity: 0.12 },
    ];
    const nebulaSprites: { sprite: THREE.Sprite; baseOpacity: number }[] = [];
    for (const cfg of nebulaConfigs) {
      const mat = new THREE.SpriteMaterial({
        map: cfg.tex,
        transparent: true,
        opacity: cfg.baseOpacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(...cfg.pos);
      sp.scale.set(cfg.scale, cfg.scale * 0.68, 1);
      atmosphereGroup.add(sp);
      nebulaSprites.push({ sprite: sp, baseOpacity: cfg.baseOpacity });
    }
    scene.add(atmosphereGroup);

    // === 3. Subtle shooting star streak ===
    const shootingGeo = new THREE.BufferGeometry();
    const shootingArr = new Float32Array(6);
    shootingGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(shootingArr, 3)
    );
    const shootingMat = new THREE.LineBasicMaterial({
      color: 0xd8e8ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shootingLine = new THREE.Line(shootingGeo, shootingMat);
    shootingLine.frustumCulled = false;
    scene.add(shootingLine);

    let shootActive = false;
    let shootProgress = 0;
    let nextShootTime = 4.5;
    const shootStart = new THREE.Vector3();
    const shootDir = new THREE.Vector3();

    // === 4. Universe Constellations, Celestial Phenomena & Bridges Layer ===
    const universeGroup = new THREE.Group();
    scene.add(universeGroup);

    const entitiesGroup = new THREE.Group();
    scene.add(entitiesGroup);
    const entityMap = new Map<string, CelestialEntityVisual>();

    const linksGroup = new THREE.Group();
    scene.add(linksGroup);
    const linkMap = new Map<string, LinkSceneEntry>();

    const constellationMap = new Map<string, ConstellationSceneEntry>();
    const clickableMeshes: THREE.Mesh[] = [];
    const distortionTintCol = new THREE.Color('#b692e8');
    const transformTintCol = new THREE.Color('#e6d4ff');
    const dormantTintCol = new THREE.Color('#6f7e9c');

    const burstsGroup = new THREE.Group();
    scene.add(burstsGroup);
    const consumptionBursts: ConsumptionBurst[] = [];

    const spawnConsumptionBurst = (
      position: [number, number, number],
      entityPosition?: [number, number, number]
    ) => {
      const burstGroup = new THREE.Group();
      burstGroup.position.set(position[0], position[1], position[2]);

      const ringSegs = 48;
      const ringPos = new Float32Array(ringSegs * 3);
      for (let i = 0; i < ringSegs; i++) {
        const ang = (i / ringSegs) * Math.PI * 2;
        ringPos[i * 3] = Math.cos(ang);
        ringPos[i * 3 + 1] = Math.sin(ang);
        ringPos[i * 3 + 2] = 0;
      }
      const ringGeo = new THREE.BufferGeometry();
      ringGeo.setAttribute('position', new THREE.BufferAttribute(ringPos, 3));
      const ringMat = new THREE.LineBasicMaterial({
        color: 0xd8b8ff,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.LineLoop(ringGeo, ringMat);
      ring.scale.set(0.6, 0.6, 1);
      burstGroup.add(ring);

      const pCount = 56;
      const pPos = new Float32Array(pCount * 3);
      const pCol = new Float32Array(pCount * 3);
      const pVel = new Float32Array(pCount * 3);
      const jetAxis = new THREE.Vector3(0, 1, 0);
      if (entityPosition) {
        jetAxis
          .set(
            position[0] - entityPosition[0],
            position[1] - entityPosition[1],
            position[2] - entityPosition[2]
          )
          .normalize();
        if (jetAxis.lengthSq() < 0.01) {
          jetAxis.set(0, 1, 0);
        }
      }

      const paletteHex = [0xe8dcff, 0xb893f4, 0x9ec6ff, 0xffffff];
      const tmp = new THREE.Color();
      for (let i = 0; i < pCount; i++) {
        const theta = (i / pCount) * Math.PI * 2 + (i % 5) * 0.31;
        const phi = Math.acos(1 - (2 * ((i * 37) % pCount + 0.5)) / pCount);
        const speed = 2.6 + ((i * 53) % 100) / 24;
        const isJet = i % 4 === 0;
        let vx = Math.sin(phi) * Math.cos(theta) * speed;
        let vy = Math.cos(phi) * speed;
        let vz = Math.sin(phi) * Math.sin(theta) * speed;
        if (isJet) {
          const sign = i % 8 === 0 ? 1 : -1;
          vx = vx * 0.4 + jetAxis.x * sign * speed * 1.45;
          vy = vy * 0.4 + jetAxis.y * sign * speed * 1.45;
          vz = vz * 0.4 + jetAxis.z * sign * speed * 1.45;
        }
        pPos[i * 3] = vx * 0.06;
        pPos[i * 3 + 1] = vy * 0.06;
        pPos[i * 3 + 2] = vz * 0.06;
        pVel[i * 3] = vx;
        pVel[i * 3 + 1] = vy;
        pVel[i * 3 + 2] = vz;

        tmp.setHex(paletteHex[i % paletteHex.length]);
        pCol[i * 3] = tmp.r;
        pCol[i * 3 + 1] = tmp.g;
        pCol[i * 3 + 2] = tmp.b;
      }

      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
      pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
      const particleMat = new THREE.PointsMaterial({
        map: glowDiscTex,
        vertexColors: true,
        size: 1.05,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      });
      const particles = new THREE.Points(pGeo, particleMat);
      burstGroup.add(particles);

      burstsGroup.add(burstGroup);
      consumptionBursts.push({
        group: burstGroup,
        ring,
        ringMat,
        particles,
        particleMat,
        velocities: pVel,
        bornAt: clock.getElapsedTime(),
        duration: 2.6,
        mode: 'consume',
      });
    };

    const spawnCoalesceBurst = (position: [number, number, number]) => {
      const burstGroup = new THREE.Group();
      burstGroup.position.set(position[0], position[1], position[2]);

      const ringSegs = 48;
      const ringPos = new Float32Array(ringSegs * 3);
      for (let i = 0; i < ringSegs; i++) {
        const ang = (i / ringSegs) * Math.PI * 2;
        ringPos[i * 3] = Math.cos(ang);
        ringPos[i * 3 + 1] = Math.sin(ang);
        ringPos[i * 3 + 2] = 0;
      }
      const ringGeo = new THREE.BufferGeometry();
      ringGeo.setAttribute('position', new THREE.BufferAttribute(ringPos, 3));
      const ringMat = new THREE.LineBasicMaterial({
        color: 0xf4dca8,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.LineLoop(ringGeo, ringMat);
      ring.scale.set(4.5, 4.5, 1);
      burstGroup.add(ring);

      const pCount = 42;
      const pPos = new Float32Array(pCount * 3);
      const pCol = new Float32Array(pCount * 3);
      const pVel = new Float32Array(pCount * 3);
      const paletteHex = [0xf5dfa8, 0xc7e2ff, 0x9ec6ff, 0xffffff];
      const tmp = new THREE.Color();

      for (let i = 0; i < pCount; i++) {
        const theta = (i / pCount) * Math.PI * 2 + (i % 3) * 0.45;
        const phi = Math.acos(1 - (2 * ((i * 29) % pCount + 0.5)) / pCount);
        const startR = 3.2 + ((i * 37) % 100) / 40;
        const x = Math.sin(phi) * Math.cos(theta) * startR;
        const y = Math.cos(phi) * startR * 0.72;
        const z = Math.sin(phi) * Math.sin(theta) * startR;
        pPos[i * 3] = x;
        pPos[i * 3 + 1] = y;
        pPos[i * 3 + 2] = z;
        // Converge gently inward with subtle orbital swirl
        pVel[i * 3] = -x * 0.85 - z * 0.35;
        pVel[i * 3 + 1] = -y * 0.85;
        pVel[i * 3 + 2] = -z * 0.85 + x * 0.35;

        tmp.setHex(paletteHex[i % paletteHex.length]);
        pCol[i * 3] = tmp.r;
        pCol[i * 3 + 1] = tmp.g;
        pCol[i * 3 + 2] = tmp.b;
      }

      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
      pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
      const particleMat = new THREE.PointsMaterial({
        map: glowDiscTex,
        vertexColors: true,
        size: 0.95,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      });
      const particles = new THREE.Points(pGeo, particleMat);
      burstGroup.add(particles);

      burstsGroup.add(burstGroup);
      consumptionBursts.push({
        group: burstGroup,
        ring,
        ringMat,
        particles,
        particleMat,
        velocities: pVel,
        bornAt: clock.getElapsedTime(),
        duration: 2.2,
        mode: 'coalesce',
      });
    };

    // === Stage 7 Collective Emergent Art Layer (Binary Corridor, Region Blooms, Harmonic Filaments, Bridge Energy Flow) ===
    const emergentGroup = new THREE.Group();
    scene.add(emergentGroup);

    // A. Binary White Hole <-> Black Hole Curved Plasma Corridor (2 helical strands + 28 drifting energy motes)
    const BIN_SEGS = 32;
    const binStrandAPos = new Float32Array((BIN_SEGS + 1) * 3);
    const binStrandBPos = new Float32Array((BIN_SEGS + 1) * 3);
    const binStrandCols = new Float32Array((BIN_SEGS + 1) * 3);
    const colWh = new THREE.Color('#f5dfb0');
    const colMid = new THREE.Color('#8ebdf2');
    const colBh = new THREE.Color('#a88bf0');
    const tmpEmergentCol = new THREE.Color();
    for (let i = 0; i <= BIN_SEGS; i++) {
      const t = i / BIN_SEGS;
      if (t < 0.5) {
        tmpEmergentCol.copy(colWh).lerp(colMid, t * 2);
      } else {
        tmpEmergentCol.copy(colMid).lerp(colBh, (t - 0.5) * 2);
      }
      binStrandCols[i * 3] = tmpEmergentCol.r;
      binStrandCols[i * 3 + 1] = tmpEmergentCol.g;
      binStrandCols[i * 3 + 2] = tmpEmergentCol.b;
    }
    const binGeoA = new THREE.BufferGeometry();
    binGeoA.setAttribute('position', new THREE.BufferAttribute(binStrandAPos, 3));
    binGeoA.setAttribute('color', new THREE.BufferAttribute(binStrandCols, 3));
    const binGeoB = new THREE.BufferGeometry();
    binGeoB.setAttribute('position', new THREE.BufferAttribute(binStrandBPos, 3));
    binGeoB.setAttribute('color', new THREE.BufferAttribute(binStrandCols.slice(), 3));
    const binLineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const binLineA = new THREE.Line(binGeoA, binLineMat);
    const binLineB = new THREE.Line(binGeoB, binLineMat);
    binLineA.frustumCulled = false;
    binLineB.frustumCulled = false;
    emergentGroup.add(binLineA, binLineB);

    const BIN_MOTES = 28;
    const binMotePos = new Float32Array(BIN_MOTES * 3);
    const binMoteCol = new Float32Array(BIN_MOTES * 3);
    const binMoteGeo = new THREE.BufferGeometry();
    binMoteGeo.setAttribute('position', new THREE.BufferAttribute(binMotePos, 3));
    binMoteGeo.setAttribute('color', new THREE.BufferAttribute(binMoteCol, 3));
    const binMoteMat = new THREE.PointsMaterial({
      map: glowDiscTex,
      vertexColors: true,
      size: 0.72,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const binMotePoints = new THREE.Points(binMoteGeo, binMoteMat);
    binMotePoints.frustumCulled = false;
    emergentGroup.add(binMotePoints);

    // B. Activity-Density Region Nebula Blooms (pool of 6 smoothly damped volumetric sprites)
    const MAX_REGION_BLOOMS = 6;
    const regionBlooms: Array<{
      sprite: THREE.Sprite;
      mat: THREE.SpriteMaterial;
      targetColor: THREE.Color;
    }> = [];
    for (let i = 0; i < MAX_REGION_BLOOMS; i++) {
      const mat = new THREE.SpriteMaterial({
        map: glowDiscTex,
        color: new THREE.Color('#7da8e6'),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(16, 16, 1);
      emergentGroup.add(sprite);
      regionBlooms.push({
        sprite,
        mat,
        targetColor: new THREE.Color('#7da8e6'),
      });
    }

    // C. Emergent Harmonic Proximity Filaments (up to 8 filaments * 12 segments each)
    const MAX_FILAMENTS = 8;
    const FIL_SUBSEGS = 12;
    const harmonicPos = new Float32Array(MAX_FILAMENTS * FIL_SUBSEGS * 2 * 3);
    const harmonicCol = new Float32Array(MAX_FILAMENTS * FIL_SUBSEGS * 2 * 3);
    const harmonicGeo = new THREE.BufferGeometry();
    harmonicGeo.setAttribute('position', new THREE.BufferAttribute(harmonicPos, 3));
    harmonicGeo.setAttribute('color', new THREE.BufferAttribute(harmonicCol, 3));
    harmonicGeo.setDrawRange(0, 0);
    const harmonicMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const harmonicLines = new THREE.LineSegments(harmonicGeo, harmonicMat);
    harmonicLines.frustumCulled = false;
    emergentGroup.add(harmonicLines);

    // D. Energy-Flow Motes along Explicit Visitor Bridges (batched Points, up to 64 motes)
    const MAX_BRIDGE_MOTES = 64;
    const bridgeMotePos = new Float32Array(MAX_BRIDGE_MOTES * 3);
    const bridgeMoteCol = new Float32Array(MAX_BRIDGE_MOTES * 3);
    const bridgeMoteGeo = new THREE.BufferGeometry();
    bridgeMoteGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(bridgeMotePos, 3)
    );
    bridgeMoteGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(bridgeMoteCol, 3)
    );
    bridgeMoteGeo.setDrawRange(0, 0);
    const bridgeMoteMat = new THREE.PointsMaterial({
      map: glowDiscTex,
      vertexColors: true,
      size: 0.58,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const bridgeMotePoints = new THREE.Points(bridgeMoteGeo, bridgeMoteMat);
    bridgeMotePoints.frustumCulled = false;
    emergentGroup.add(bridgeMotePoints);

    let emergentFieldCache: EmergentFieldSnapshot = {
      regions: [],
      binaryCorridors: [],
      harmonicFilaments: [],
    };
    let lastEmergentEvalMs = 0;

    const recomputeEmergentField = () => {
      const compInputs = Array.from(constellationMap.values()).map((e) => ({
        id: e.id,
        kind: e.kind,
        position: [
          e.basePosition.x,
          e.basePosition.y,
          e.basePosition.z,
        ] as [number, number, number],
        energy: e.energy,
        valenceMix: e.valenceMix,
        distortion: e.currentDistortion,
        lifecycleState: e.lifecycleState,
      }));
      const entInputs = Array.from(entityMap.values()).map((v) => ({
        id: v.id,
        kind: v.kind,
        name: v.name,
        position: [
          v.group.position.x,
          v.group.position.y,
          v.group.position.z,
        ] as [number, number, number],
        influenceRadius: v.influenceRadius,
        eventHorizonRadius: v.eventHorizonRadius,
      }));
      const linkInputs = Array.from(linkMap.values()).map((l) => ({
        sourceId: l.sourceId,
        targetId: l.targetId,
      }));
      emergentFieldCache = analyzeEmergentField(compInputs, entInputs, linkInputs);
    };

    // Level 3 Individual Glyph Focus Reticle & Highlight Overlay
    const glyphFocusGroup = new THREE.Group();
    glyphFocusGroup.visible = false;
    scene.add(glyphFocusGroup);

    const reticleSegs = 40;
    const reticlePts = new Float32Array(reticleSegs * 3);
    for (let i = 0; i < reticleSegs; i++) {
      const ang = (i / reticleSegs) * Math.PI * 2;
      reticlePts[i * 3] = Math.cos(ang);
      reticlePts[i * 3 + 1] = Math.sin(ang);
      reticlePts[i * 3 + 2] = 0;
    }
    const reticleGeo = new THREE.BufferGeometry();
    reticleGeo.setAttribute('position', new THREE.BufferAttribute(reticlePts, 3));
    const reticleMat = new THREE.LineBasicMaterial({
      color: 0xbfd8fb,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const reticleRing = new THREE.LineLoop(reticleGeo, reticleMat);
    glyphFocusGroup.add(reticleRing);

    const focusLinePos = new Float32Array(120 * 6);
    const focusLineGeo = new THREE.BufferGeometry();
    focusLineGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(focusLinePos, 3)
    );
    focusLineGeo.setDrawRange(0, 0);
    const focusLineMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const focusLines = new THREE.LineSegments(focusLineGeo, focusLineMat);
    focusLines.frustumCulled = false;
    glyphFocusGroup.add(focusLines);

    const buildConstellationEntry = (
      msg: UniverseMessage,
      settings: UniverseVisualSettings,
      style: RuneStyle
    ): ConstellationSceneEntry => {
      const group = new THREE.Group();
      group.position.set(...msg.position);

      const palette = STAR_ACCENT_PALETTE[msg.accent];
      const energyProfile = getEnergyVisualProfile({
        energy: msg.energy ?? 0,
        confidence: msg.energyConfidence ?? 0.35,
        valenceMix: msg.valenceMix ?? 0,
        sentimentClass: msg.sentimentClass ?? 'neutral',
      });
      const energyTintColor = new THREE.Color(energyProfile.energyTintHex);
      const secondaryTintColor = new THREE.Color(energyProfile.secondaryTintHex);
      const baseHaloColor = new THREE.Color(palette.glow).lerp(
        energyTintColor,
        energyProfile.tintBlend
      );
      const lineTintColor = new THREE.Color(palette.line).lerp(
        energyTintColor,
        energyProfile.tintBlend * 0.72
      );

      const geometry3D = buildMessageGeometry3D(
        msg.text,
        msg.layoutMode,
        msg.seedOffset,
        settings.spacing,
        msg.glyphOverrides
      );

      // Star points geometry with per-vertex colors (supports per-glyph tint + subtle energy nuance + cadence stars)
      const sCount = geometry3D.stars.length;
      const sPos = new Float32Array(sCount * 3);
      const sSize = new Float32Array(sCount);
      const sPhase = new Float32Array(sCount);
      const sColors = new Float32Array(sCount * 3);

      const defaultCol = new THREE.Color(palette.core).lerp(
        energyTintColor,
        energyProfile.tintBlend * 0.32
      );
      const cadenceCol = new THREE.Color('#9db2cf');
      const tmpCol = new THREE.Color();

      for (let i = 0; i < sCount; i++) {
        const st = geometry3D.stars[i];
        sPos[i * 3] = st.x;
        sPos[i * 3 + 1] = st.y;
        sPos[i * 3 + 2] = st.z;
        sSize[i] = st.sizeFactor * 1.15;
        sPhase[i] = i * 1.37;

        if (st.role === 'cadence') {
          tmpCol.copy(cadenceCol);
        } else if (st.accentOverride) {
          tmpCol.set(STAR_ACCENT_PALETTE[st.accentOverride].glow).lerp(
            new THREE.Color('#ffffff'),
            0.45
          );
        } else {
          tmpCol.copy(defaultCol);
        }
        sColors[i * 3] = tmpCol.r;
        sColors[i * 3 + 1] = tmpCol.g;
        sColors[i * 3 + 2] = tmpCol.b;
      }

      const starGeo = new THREE.BufferGeometry();
      starGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
      starGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1));
      starGeo.setAttribute('aPhase', new THREE.BufferAttribute(sPhase, 1));
      starGeo.setAttribute('aColor', new THREE.BufferAttribute(sColors, 3));

      const starMat = new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: style.brush ? starFilledTex : starHollowTex },
          uColor: { value: new THREE.Color('#ffffff') },
          uIntensity: {
            value: settings.starIntensity * energyProfile.luminosityMultiplier,
          },
          uOpacity: { value: 0.96 },
          uPixelRatio: { value: pixelRatio },
          uSizeScale: { value: settings.starSize },
          uTime: { value: 0 },
        },
        vertexShader: STAR_POINT_VERTEX,
        fragmentShader: STAR_POINT_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

      const starPoints = new THREE.Points(starGeo, starMat);
      group.add(starPoints);

      // Soft starlight halos tinted by energy profile
      const haloGeo = new THREE.BufferGeometry();
      haloGeo.setAttribute('position', new THREE.BufferAttribute(sPos.slice(), 3));
      const haloMat = new THREE.PointsMaterial({
        map: glowDiscTex,
        color: baseHaloColor.clone(),
        size: 1.45 * settings.starSize * Math.sqrt(energyProfile.haloMultiplier),
        transparent: true,
        opacity: 0.34 * settings.glowIntensity * energyProfile.haloMultiplier,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      });
      const haloPoints = new THREE.Points(haloGeo, haloMat);
      group.add(haloPoints);

      // Connecting constellation lines
      const lCount = geometry3D.segments.length;
      const lPos = new Float32Array(lCount * 6);
      for (let i = 0; i < lCount; i++) {
        const seg = geometry3D.segments[i];
        lPos[i * 6] = seg.x1;
        lPos[i * 6 + 1] = seg.y1;
        lPos[i * 6 + 2] = seg.z1;
        lPos[i * 6 + 3] = seg.x2;
        lPos[i * 6 + 4] = seg.y2;
        lPos[i * 6 + 5] = seg.z2;
      }

      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(lPos, 3));
      const lineMat = new THREE.LineBasicMaterial({
        color: lineTintColor,
        transparent: true,
        opacity: settings.lineOpacity * 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const lines = new THREE.LineSegments(lineGeo, lineMat);
      group.add(lines);

      // Subtle Stage 4 Energy Particle Flux (buoyant rise / gravitational pull / dual-current orbit)
      const fluxCount = energyProfile.particleCount;
      const fluxPositions = new Float32Array(fluxCount * 3);
      const fluxColors = new Float32Array(fluxCount * 3);
      const fluxSeeds = new Float32Array(fluxCount * 4);
      const fluxRadius = Math.max(1.3, geometry3D.radius * 0.82);

      for (let i = 0; i < fluxCount; i++) {
        const angle = (i / fluxCount) * Math.PI * 2 + (i % 3) * 0.41;
        const r = fluxRadius * (0.45 + ((i * 37) % 100) / 140);
        const yOff = ((((i * 53) % 100) / 100) - 0.5) * fluxRadius * 0.85;
        const spd = 0.25 + ((i * 29) % 100) / 220;

        fluxSeeds[i * 4] = angle;
        fluxSeeds[i * 4 + 1] = r;
        fluxSeeds[i * 4 + 2] = yOff;
        fluxSeeds[i * 4 + 3] = spd;

        fluxPositions[i * 3] = Math.cos(angle) * r;
        fluxPositions[i * 3 + 1] = yOff;
        fluxPositions[i * 3 + 2] = Math.sin(angle) * r * 0.55;

        const c = i % 2 === 0 ? energyTintColor : secondaryTintColor;
        fluxColors[i * 3] = c.r;
        fluxColors[i * 3 + 1] = c.g;
        fluxColors[i * 3 + 2] = c.b;
      }

      const fluxGeo = new THREE.BufferGeometry();
      fluxGeo.setAttribute(
        'position',
        new THREE.BufferAttribute(fluxPositions, 3)
      );
      fluxGeo.setAttribute('color', new THREE.BufferAttribute(fluxColors, 3));
      const fluxMat = new THREE.PointsMaterial({
        map: glowDiscTex,
        vertexColors: true,
        size: 0.42 * settings.starSize,
        transparent: true,
        opacity: 0.28 * energyProfile.fluxIntensity * settings.glowIntensity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      });
      const fluxPoints = new THREE.Points(fluxGeo, fluxMat);
      group.add(fluxPoints);

      // Soft distant celestial beacon
      const beaconMat = new THREE.SpriteMaterial({
        map: glowDiscTex,
        color: baseHaloColor.clone(),
        transparent: true,
        opacity: 0.22 * settings.glowIntensity * energyProfile.haloMultiplier,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const beaconSprite = new THREE.Sprite(beaconMat);
      const beaconSize = Math.max(4.5, geometry3D.radius * 1.9);
      beaconSprite.scale.set(beaconSize, beaconSize, 1);
      group.add(beaconSprite);

      // Level 1/2 Invisible constellation hit sphere on Layer 1
      const hitGeo = new THREE.SphereGeometry(
        Math.max(2.4, geometry3D.radius * 0.92),
        12,
        10
      );
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.layers.set(1);
      hitMesh.userData.messageId = msg.id;
      group.add(hitMesh);

      // Level 3 Individual Glyph hit spheres on Layer 2
      const glyphHitMeshes: THREE.Mesh[] = [];
      for (const gl of geometry3D.glyphs) {
        const gHitGeo = new THREE.SphereGeometry(
          Math.max(0.48, gl.radius * 0.72),
          8,
          8
        );
        const gHitMat = new THREE.MeshBasicMaterial({ visible: false });
        const gHit = new THREE.Mesh(gHitGeo, gHitMat);
        gHit.position.set(gl.center[0], gl.center[1], gl.center[2]);
        gHit.layers.set(2);
        gHit.userData = {
          messageId: msg.id,
          charIndex: gl.charIndex,
          char: gl.char,
          orderInWord: gl.orderInWord,
          category: gl.glyphDef.category,
        };
        group.add(gHit);
        glyphHitMeshes.push(gHit);
      }

      const ovKey = msg.glyphOverrides ? JSON.stringify(msg.glyphOverrides) : '';
      const energyKey = `${(msg.energy ?? 0).toFixed(2)}|${msg.sentimentClass ?? 'neutral'}|${(msg.valenceMix ?? 0).toFixed(2)}`;
      const cacheKey = `${msg.text}|${msg.layoutMode}|${msg.seedOffset}|${msg.accent}|${settings.spacing.toFixed(2)}|${ovKey}|${energyKey}`;
      const initDistortion = msg.distortion ?? 0;
      return {
        id: msg.id,
        cacheKey,
        group,
        hitMesh,
        glyphHitMeshes,
        starGeo,
        haloGeo,
        lineGeo,
        baseStarPos: sPos.slice(),
        baseLinePos: lPos.slice(),
        starMat,
        haloMat,
        lineMat,
        beaconSprite,
        fluxPoints,
        fluxMat,
        fluxSeeds,
        fluxPositions,
        energyProfile,
        energyTintColor,
        secondaryTintColor,
        baseHaloColor,
        baseLineColor: lineTintColor.clone(),
        geometry3D,
        basePosition: new THREE.Vector3(...msg.position),
        targetPosition: new THREE.Vector3(...msg.position),
        currentDistortion: initDistortion,
        targetDistortion: initDistortion,
        wasDistorted: false,
        lifecycleState: normalizeLifecycleState(msg.lifecycleState),
        transformProgress: msg.transformProgress ?? 0,
        currentTransformProgress: msg.transformProgress ?? 0,
        energy: msg.energy ?? 0,
        valenceMix: msg.valenceMix ?? 0,
        kind: msg.kind ?? 'constellation',
        accent: msg.accent,
      };
    };

    const rebuildClickableMeshes = () => {
      clickableMeshes.length = 0;
      for (const entry of constellationMap.values()) {
        clickableMeshes.push(entry.hitMesh);
      }
      for (const ent of entityMap.values()) {
        clickableMeshes.push(ent.hitMesh);
      }
    };

    const syncEntities = () => {
      const { celestialEntities: curEntities } = propsRef.current;
      const activeIds = new Set(curEntities.map((e) => e.id));

      for (const [id, vis] of entityMap.entries()) {
        if (!activeIds.has(id)) {
          entitiesGroup.remove(vis.group);
          disposeObject3D(vis.group);
          entityMap.delete(id);
        }
      }

      for (const ent of curEntities) {
        const existing = entityMap.get(ent.id);
        if (existing) {
          existing.targetPosition.set(...ent.position);
          continue;
        }
        const visual =
          ent.kind === 'white_hole'
            ? createWhiteHoleVisual(ent, glowDiscTex)
            : createBlackHoleVisual(ent, glowDiscTex);
        entityMap.set(ent.id, visual);
        entitiesGroup.add(visual.group);
      }

      rebuildClickableMeshes();
    };

    const refreshLinkCurves = () => {
      for (const entry of linkMap.values()) {
        const src = constellationMap.get(entry.sourceId);
        const dst = constellationMap.get(entry.targetId);
        if (!src || !dst) {
          entry.line.visible = false;
          continue;
        }
        entry.line.visible = true;
        const posAttr = entry.line.geometry.getAttribute(
          'position'
        ) as THREE.BufferAttribute;
        buildCurvePositions(
          src.group.position,
          dst.group.position,
          posAttr.array as Float32Array,
          24
        );
        posAttr.needsUpdate = true;
      }
    };

    const syncLinks = () => {
      const { links: curLinks } = propsRef.current;
      const activeIds = new Set(curLinks.map((l) => l.id));

      for (const [id, entry] of linkMap.entries()) {
        if (!activeIds.has(id)) {
          linksGroup.remove(entry.line);
          entry.line.geometry.dispose();
          entry.mat.dispose();
          linkMap.delete(id);
        }
      }

      for (const link of curLinks) {
        if (linkMap.has(link.id)) continue;
        const curveArr = new Float32Array(25 * 3);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(curveArr, 3));
        const mat = new THREE.LineBasicMaterial({
          color: 0x8eb8f0,
          transparent: true,
          opacity: 0.28,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const line = new THREE.Line(geo, mat);
        line.frustumCulled = false;
        linksGroup.add(line);
        linkMap.set(link.id, {
          id: link.id,
          sourceId: link.sourceId,
          targetId: link.targetId,
          line,
          mat,
        });
      }

      refreshLinkCurves();
    };

    const syncGlyphFocus = () => {
      const {
        mode: curMode,
        selectedMessageId: selId,
        selectedGlyphIndex: selGlyphIdx,
      } = propsRef.current;

      if (curMode !== 'inspect' || !selId || selGlyphIdx === null) {
        glyphFocusGroup.visible = false;
        return;
      }

      const entry = constellationMap.get(selId);
      const gl = entry?.geometry3D.glyphs.find(
        (g) => g.charIndex === selGlyphIdx
      );
      if (!entry || !gl) {
        glyphFocusGroup.visible = false;
        return;
      }

      glyphFocusGroup.visible = true;
      const r = Math.max(0.62, gl.radius * 0.95);
      reticleRing.scale.set(r, r, 1);

      // Copy highlighted glyph segments into focus overlay in constellation-local coordinates
      const segIndices = gl.segmentIndices;
      const count = Math.min(segIndices.length, 120);
      for (let i = 0; i < count; i++) {
        const seg = entry.geometry3D.segments[segIndices[i]];
        if (!seg) continue;
        focusLinePos[i * 6] = seg.x1 - gl.center[0];
        focusLinePos[i * 6 + 1] = seg.y1 - gl.center[1];
        focusLinePos[i * 6 + 2] = seg.z1 - gl.center[2];
        focusLinePos[i * 6 + 3] = seg.x2 - gl.center[0];
        focusLinePos[i * 6 + 4] = seg.y2 - gl.center[1];
        focusLinePos[i * 6 + 5] = seg.z2 - gl.center[2];
      }
      focusLineGeo.setDrawRange(0, count * 2);
      focusLineGeo.attributes.position.needsUpdate = true;
    };

    const syncMessages = () => {
      const { messages: curMessages, visualSettings: vs, runeStyle: rs } =
        propsRef.current;
      const activeIds = new Set(curMessages.map((m) => m.id));

      for (const [id, entry] of constellationMap.entries()) {
        if (!activeIds.has(id)) {
          universeGroup.remove(entry.group);
          disposeObject3D(entry.group);
          constellationMap.delete(id);
        }
      }

      for (const msg of curMessages) {
        const ovKey = msg.glyphOverrides ? JSON.stringify(msg.glyphOverrides) : '';
        const energyKey = `${(msg.energy ?? 0).toFixed(2)}|${msg.sentimentClass ?? 'neutral'}|${(msg.valenceMix ?? 0).toFixed(2)}`;
        const expectedKey = `${msg.text}|${msg.layoutMode}|${msg.seedOffset}|${msg.accent}|${vs.spacing.toFixed(2)}|${ovKey}|${energyKey}`;
        const existing = constellationMap.get(msg.id);
        if (existing && existing.cacheKey === expectedKey) {
          if (draggingEntryId !== msg.id) {
            existing.targetPosition.set(...msg.position);
            if (typeof msg.distortion === 'number') {
              existing.targetDistortion = msg.distortion;
            }
          }
          if (msg.lifecycleState) {
            existing.lifecycleState = normalizeLifecycleState(msg.lifecycleState);
          }
          if (typeof msg.transformProgress === 'number') {
            existing.transformProgress = msg.transformProgress;
          }
          continue;
        }
        const preservedPos = existing ? existing.basePosition.clone() : null;
        const preservedDist = existing ? existing.currentDistortion : null;
        const preservedLifecycle = existing ? existing.lifecycleState : null;
        const preservedTransform = existing
          ? existing.currentTransformProgress
          : null;
        if (existing) {
          universeGroup.remove(existing.group);
          disposeObject3D(existing.group);
        }
        const entry = buildConstellationEntry(msg, vs, rs);
        if (preservedPos) {
          entry.basePosition.copy(preservedPos);
          entry.group.position.copy(preservedPos);
        }
        if (preservedDist !== null) {
          entry.currentDistortion = preservedDist;
        }
        if (preservedLifecycle && !msg.lifecycleState) {
          entry.lifecycleState = preservedLifecycle;
        }
        if (preservedTransform !== null) {
          entry.currentTransformProgress = preservedTransform;
        }
        constellationMap.set(msg.id, entry);
        universeGroup.add(entry.group);
      }

      rebuildClickableMeshes();
      refreshLinkCurves();
      syncGlyphFocus();
    };

    // === 5. Live Composition Stage (Incremental Real-Time Star Materialization) ===
    const composeGroup = new THREE.Group();
    composeGroup.position.copy(COMPOSE_STAGE_ORIGIN);
    composeGroup.visible = false;
    scene.add(composeGroup);

    const MAX_COMPOSE_STARS = 900;
    const MAX_COMPOSE_SEGS = 900;

    const compStarPos = new Float32Array(MAX_COMPOSE_STARS * 3);
    const compStarSizes = new Float32Array(MAX_COMPOSE_STARS);
    const compStarPhases = new Float32Array(MAX_COMPOSE_STARS);
    const compStarColors = new Float32Array(MAX_COMPOSE_STARS * 3);
    const compStarGeo = new THREE.BufferGeometry();
    compStarGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(compStarPos, 3)
    );
    compStarGeo.setAttribute(
      'aSize',
      new THREE.BufferAttribute(compStarSizes, 1)
    );
    compStarGeo.setAttribute(
      'aPhase',
      new THREE.BufferAttribute(compStarPhases, 1)
    );
    compStarGeo.setAttribute(
      'aColor',
      new THREE.BufferAttribute(compStarColors, 3)
    );
    compStarGeo.setDrawRange(0, 0);

    const compStarMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: starHollowTex },
        uColor: { value: new THREE.Color('#f4f7ff') },
        uIntensity: { value: 1.15 },
        uOpacity: { value: 1.0 },
        uPixelRatio: { value: pixelRatio },
        uSizeScale: { value: 1.15 },
        uTime: { value: 0 },
      },
      vertexShader: STAR_POINT_VERTEX,
      fragmentShader: STAR_POINT_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const compStarPoints = new THREE.Points(compStarGeo, compStarMat);
    compStarPoints.frustumCulled = false;
    composeGroup.add(compStarPoints);

    const compHaloGeo = new THREE.BufferGeometry();
    const compHaloPos = new Float32Array(MAX_COMPOSE_STARS * 3);
    compHaloGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(compHaloPos, 3)
    );
    compHaloGeo.setDrawRange(0, 0);
    const compHaloMat = new THREE.PointsMaterial({
      map: glowDiscTex,
      color: new THREE.Color('#7da8e6'),
      size: 1.55,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const compHaloPoints = new THREE.Points(compHaloGeo, compHaloMat);
    compHaloPoints.frustumCulled = false;
    composeGroup.add(compHaloPoints);

    const compLinePos = new Float32Array(MAX_COMPOSE_SEGS * 6);
    const compLineGeo = new THREE.BufferGeometry();
    compLineGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(compLinePos, 3)
    );
    compLineGeo.setDrawRange(0, 0);
    const compLineMat = new THREE.LineBasicMaterial({
      color: new THREE.Color('#9bc0ef'),
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const compLines = new THREE.LineSegments(compLineGeo, compLineMat);
    compLines.frustumCulled = false;
    composeGroup.add(compLines);

    // Celestial Cursor
    const cursorGroup = new THREE.Group();
    const cursorCoreSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: starFilledTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.98,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    cursorCoreSprite.scale.set(0.62, 0.62, 1);
    const cursorHaloSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowDiscTex,
        color: 0x8dbbf5,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    cursorHaloSprite.scale.set(1.9, 1.9, 1);
    cursorGroup.add(cursorHaloSprite);
    cursorGroup.add(cursorCoreSprite);
    composeGroup.add(cursorGroup);

    const cursorPos = new THREE.Vector3(0, 0, 0);
    const cursorTarget = new THREE.Vector3(0, 0, 0);

    let activeComposeGeom: AstronymicMessageGeometry3D = buildMessageGeometry3D(
      '',
      'branching',
      0,
      1
    );
    let charBirthTimes: number[] = [];
    const dissolving: DissolvingFragment[] = [];
    const clock = new THREE.Clock();

    const spawnDissolve = (
      oldGeom: AstronymicMessageGeometry3D,
      fromCharIdx: number,
      accentHex: string
    ) => {
      const removedStars = oldGeom.stars.filter(
        (s) => s.charIndex >= fromCharIdx
      );
      if (removedStars.length === 0) return;

      const pts = new Float32Array(removedStars.length * 3);
      removedStars.forEach((s, idx) => {
        pts[idx * 3] = s.x;
        pts[idx * 3 + 1] = s.y;
        pts[idx * 3 + 2] = s.z;
      });
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      const pMat = new THREE.PointsMaterial({
        map: glowDiscTex,
        color: new THREE.Color(accentHex),
        size: 0.85,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const pMesh = new THREE.Points(pGeo, pMat);
      composeGroup.add(pMesh);

      const removedSegs = oldGeom.segments.filter(
        (seg) => seg.charIndex >= fromCharIdx
      );
      let lMesh: THREE.LineSegments | null = null;
      if (removedSegs.length > 0) {
        const lArr = new Float32Array(removedSegs.length * 6);
        removedSegs.forEach((seg, idx) => {
          lArr[idx * 6] = seg.x1;
          lArr[idx * 6 + 1] = seg.y1;
          lArr[idx * 6 + 2] = seg.z1;
          lArr[idx * 6 + 3] = seg.x2;
          lArr[idx * 6 + 4] = seg.y2;
          lArr[idx * 6 + 5] = seg.z2;
        });
        const lGeo = new THREE.BufferGeometry();
        lGeo.setAttribute('position', new THREE.BufferAttribute(lArr, 3));
        const lMat = new THREE.LineBasicMaterial({
          color: new THREE.Color(accentHex),
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        lMesh = new THREE.LineSegments(lGeo, lMat);
        composeGroup.add(lMesh);
      }

      dissolving.push({
        points: pMesh,
        lines: lMesh,
        bornAt: clock.getElapsedTime(),
        duration: 0.36,
      });
    };

    const syncCompose = () => {
      const {
        composeText: txt,
        composeLayoutMode: lMode,
        composeSeedOffset: sOff,
        visualSettings: vs,
      } = propsRef.current;

      const prevGeom = activeComposeGeom;
      const nextGeom = buildMessageGeometry3D(txt, lMode, sOff, vs.spacing);
      const now = clock.getElapsedTime();

      if (nextGeom.totalChars < prevGeom.totalChars) {
        const pal = STAR_ACCENT_PALETTE[vs.accent];
        spawnDissolve(prevGeom, nextGeom.totalChars, pal.glow);
        charBirthTimes = charBirthTimes.slice(0, nextGeom.totalChars);
      } else if (nextGeom.totalChars > prevGeom.totalChars) {
        for (let i = prevGeom.totalChars; i < nextGeom.totalChars; i++) {
          charBirthTimes.push(now);
        }
      } else if (nextGeom.totalChars === 0) {
        charBirthTimes = [];
      }

      activeComposeGeom = nextGeom;
      cursorTarget.set(...nextGeom.cursorTip);
    };

    const syncVisuals = () => {
      const {
        visualSettings: vs,
        runeStyle: rs,
        composeText: cText,
      } = propsRef.current;
      const starTex = rs.brush ? starFilledTex : starHollowTex;
      const pal = STAR_ACCENT_PALETTE[vs.accent];

      const liveComposeProfile = getEnergyVisualProfile(
        analyzeTextEnergyDeterministic(cText)
      );
      const liveEnergyTint = new THREE.Color(liveComposeProfile.energyTintHex);
      const compGlowColor = new THREE.Color(pal.glow).lerp(
        liveEnergyTint,
        liveComposeProfile.tintBlend
      );
      const compLineColor = new THREE.Color(pal.line).lerp(
        liveEnergyTint,
        liveComposeProfile.tintBlend * 0.72
      );

      for (const n of nebulaSprites) {
        (n.sprite.material as THREE.SpriteMaterial).opacity =
          n.baseOpacity * (0.25 + vs.atmosphere * 1.15);
      }

      for (const entry of constellationMap.values()) {
        const ep = STAR_ACCENT_PALETTE[entry.accent];
        entry.starMat.uniforms.uMap.value = starTex;
        entry.starMat.uniforms.uIntensity.value =
          vs.starIntensity * entry.energyProfile.luminosityMultiplier;
        entry.starMat.uniforms.uSizeScale.value = vs.starSize;
        entry.haloMat.size =
          1.45 * vs.starSize * Math.sqrt(entry.energyProfile.haloMultiplier);
        entry.haloMat.opacity =
          0.32 * vs.glowIntensity * entry.energyProfile.haloMultiplier;
        entry.fluxMat.size = 0.42 * vs.starSize;
        entry.lineMat.opacity = vs.lineOpacity * 0.78;
        entry.lineMat.color
          .set(ep.line)
          .lerp(entry.energyTintColor, entry.energyProfile.tintBlend * 0.72);
      }

      compStarMat.uniforms.uMap.value = starTex;
      compStarMat.uniforms.uColor.value
        .set(pal.core)
        .lerp(liveEnergyTint, liveComposeProfile.tintBlend * 0.3);
      compStarMat.uniforms.uIntensity.value =
        vs.starIntensity * 1.08 * liveComposeProfile.luminosityMultiplier;
      compStarMat.uniforms.uSizeScale.value = vs.starSize * 1.15;
      compHaloMat.color.copy(compGlowColor);
      compHaloMat.size =
        1.55 * vs.starSize * Math.sqrt(liveComposeProfile.haloMultiplier);
      compHaloMat.opacity =
        0.34 * vs.glowIntensity * liveComposeProfile.haloMultiplier;
      compLineMat.color.copy(compLineColor);
      compLineMat.opacity = vs.lineOpacity * 0.85;
      (cursorHaloSprite.material as THREE.SpriteMaterial).color.copy(
        compGlowColor
      );
    };

    // === 6. Smooth Camera Flight State ===
    let isFlying = false;
    const flightPos = new THREE.Vector3().copy(camera.position);
    const flightLook = new THREE.Vector3().copy(controls.target);

    const flyTo = (
      pos: [number, number, number],
      target: [number, number, number]
    ) => {
      flightPos.set(...pos);
      flightLook.set(...target);
      isFlying = true;
    };

    const onControlStart = () => {
      isFlying = false;
    };
    controls.addEventListener('start', onControlStart);

    // === 7. Raycasting (Layer 1: Constellations, Layer 2: Level 3 Glyphs) & 3D Drag ===
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);

    const glyphRaycaster = new THREE.Raycaster();
    glyphRaycaster.layers.set(2);

    let hoveredId: string | null = null;
    let hoveredEntityId: string | null = null;
    let hoveredGlyph: {
      messageId: string;
      charIndex: number;
      char: string;
      orderInWord: number;
      category: string;
    } | null = null;

    let pointerDownX = 0;
    let pointerDownY = 0;
    let lastHoverCheck = 0;

    // 3D Reposition Drag State
    let draggingEntryId: string | null = null;
    let dragStartY = 0;
    const dragStartBase = new THREE.Vector3();

    const updateMouseNDC = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;

      const {
        mode: curMode,
        selectedMessageId: selId,
        isMovingSelected: canMove,
      } = propsRef.current;

      if (curMode === 'inspect' && canMove && selId) {
        const entry = constellationMap.get(selId);
        if (entry) {
          isFlying = false;
          controls.enabled = false;
          draggingEntryId = selId;
          dragStartY = e.clientY;
          dragStartBase.copy(entry.basePosition);

          camera.getWorldDirection(_camDir);
          _dragPlane.setFromNormalAndCoplanarPoint(_camDir, entry.basePosition);
          updateMouseNDC(e.clientX, e.clientY);
          raycaster.setFromCamera(_mouse, camera);
          if (raycaster.ray.intersectPlane(_dragPlane, _dragHit)) {
            _dragOffset.copy(entry.basePosition).sub(_dragHit);
          } else {
            _dragOffset.set(0, 0, 0);
          }
          renderer.domElement.style.cursor = 'grabbing';
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const {
        mode: curMode,
        selectedMessageId: selId,
        isMovingSelected: canMove,
        isLinkingMode: linking,
      } = propsRef.current;

      if (draggingEntryId) {
        const entry = constellationMap.get(draggingEntryId);
        if (entry) {
          if (e.shiftKey) {
            // Shift + vertical drag shifts depth along camera forward axis
            const dy = (dragStartY - e.clientY) * 0.06;
            camera.getWorldDirection(_camDir);
            entry.basePosition
              .copy(dragStartBase)
              .addScaledVector(_camDir, dy);
          } else {
            updateMouseNDC(e.clientX, e.clientY);
            raycaster.setFromCamera(_mouse, camera);
            if (raycaster.ray.intersectPlane(_dragPlane, _dragHit)) {
              entry.basePosition.copy(_dragHit).add(_dragOffset);
            }
          }
          entry.targetPosition.copy(entry.basePosition);
          entry.group.position.copy(entry.basePosition);
          refreshLinkCurves();
        }
        return;
      }

      if (curMode === 'compose') {
        hoveredId = null;
        hoveredEntityId = null;
        hoveredGlyph = null;
        renderer.domElement.style.cursor = 'default';
        return;
      }

      if (canMove && curMode === 'inspect') {
        hoveredId = null;
        hoveredEntityId = null;
        hoveredGlyph = null;
        renderer.domElement.style.cursor = 'move';
        return;
      }

      const now = performance.now();
      if (now - lastHoverCheck < 45) return;
      lastHoverCheck = now;

      updateMouseNDC(e.clientX, e.clientY);

      // In Level 2/3 inspect mode (when not linking), test Level 3 individual glyphs first
      if (curMode === 'inspect' && selId && !linking) {
        const activeEntry = constellationMap.get(selId);
        if (activeEntry && activeEntry.glyphHitMeshes.length > 0) {
          glyphRaycaster.setFromCamera(_mouse, camera);
          const gHits = glyphRaycaster.intersectObjects(
            activeEntry.glyphHitMeshes,
            false
          );
          if (gHits.length > 0) {
            const ud = gHits[0].object.userData as {
              messageId: string;
              charIndex: number;
              char: string;
              orderInWord: number;
              category: string;
            };
            hoveredGlyph = ud;
            hoveredId = null;
            hoveredEntityId = null;
            renderer.domElement.style.cursor = 'pointer';
            return;
          }
        }
      }

      hoveredGlyph = null;
      raycaster.setFromCamera(_mouse, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0) {
        const ud = hits[0].object.userData as {
          messageId?: string;
          entityId?: string;
        };
        if (ud.messageId) {
          hoveredId = ud.messageId;
          hoveredEntityId = null;
          renderer.domElement.style.cursor = linking ? 'crosshair' : 'pointer';
        } else if (ud.entityId && !linking) {
          hoveredId = null;
          hoveredEntityId = ud.entityId;
          renderer.domElement.style.cursor = 'pointer';
        } else {
          hoveredId = null;
          hoveredEntityId = null;
          renderer.domElement.style.cursor = linking ? 'crosshair' : 'grab';
        }
      } else {
        hoveredId = null;
        hoveredEntityId = null;
        renderer.domElement.style.cursor = linking ? 'crosshair' : 'grab';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (draggingEntryId) {
        const entry = constellationMap.get(draggingEntryId);
        const committedId = draggingEntryId;
        draggingEntryId = null;
        controls.enabled = true;
        renderer.domElement.style.cursor = propsRef.current.isMovingSelected
          ? 'move'
          : 'grab';
        if (entry) {
          entry.targetPosition.copy(entry.basePosition);
          propsRef.current.onMoveMessage(committedId, [
            Number(entry.basePosition.x.toFixed(2)),
            Number(entry.basePosition.y.toFixed(2)),
            Number(entry.basePosition.z.toFixed(2)),
          ]);
        }
        return;
      }

      const {
        mode: curMode,
        selectedMessageId: selId,
        isMovingSelected: canMove,
        isLinkingMode: linking,
      } = propsRef.current;

      if (curMode === 'compose' || canMove) return;
      const dist = Math.hypot(
        e.clientX - pointerDownX,
        e.clientY - pointerDownY
      );
      if (dist > 7) return;

      updateMouseNDC(e.clientX, e.clientY);

      // Level 3 glyph click takes priority inside active constellation (when not linking)
      if (curMode === 'inspect' && selId && !linking) {
        const activeEntry = constellationMap.get(selId);
        if (activeEntry && activeEntry.glyphHitMeshes.length > 0) {
          glyphRaycaster.setFromCamera(_mouse, camera);
          const gHits = glyphRaycaster.intersectObjects(
            activeEntry.glyphHitMeshes,
            false
          );
          if (gHits.length > 0) {
            const ud = gHits[0].object.userData as {
              messageId: string;
              charIndex: number;
            };
            propsRef.current.onSelectGlyph(ud.messageId, ud.charIndex);
            return;
          }
        }
      }

      raycaster.setFromCamera(_mouse, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0) {
        const ud = hits[0].object.userData as {
          messageId?: string;
          entityId?: string;
        };
        if (ud.messageId) {
          propsRef.current.onSelectMessage(ud.messageId);
        } else if (ud.entityId && !linking) {
          propsRef.current.onSelectEntity?.(ud.entityId);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    // Imperative zero-rerender bridge for 1.25 Hz authoritative server physics & lifecycle ticks
    if (physicsBridgeRef) {
      physicsBridgeRef.current = {
        applyPhysicsTick: (tick: PhysicsTickPayload) => {
          for (let i = 0; i < tick.compositions.length; i++) {
            const delta = tick.compositions[i];
            if (draggingEntryId === delta.id) continue;
            const entry = constellationMap.get(delta.id);
            if (!entry) continue;
            entry.targetPosition.set(
              delta.position[0],
              delta.position[1],
              delta.position[2]
            );
            entry.targetDistortion = delta.distortion;
            if (delta.lifecycleState) {
              entry.lifecycleState = normalizeLifecycleState(
                delta.lifecycleState
              );
            }
            if (typeof delta.transformProgress === 'number') {
              entry.transformProgress = delta.transformProgress;
            }
          }
          for (let i = 0; i < tick.entities.length; i++) {
            const entDelta = tick.entities[i];
            const vis = entityMap.get(entDelta.id);
            if (!vis) continue;
            vis.targetPosition.set(
              entDelta.position[0],
              entDelta.position[1],
              entDelta.position[2]
            );
          }
        },
        getLiveCompositionPosition: (id: string) => {
          const entry = constellationMap.get(id);
          if (!entry) return null;
          return [
            Number(entry.basePosition.x.toFixed(2)),
            Number(entry.basePosition.y.toFixed(2)),
            Number(entry.basePosition.z.toFixed(2)),
          ];
        },
        getLiveCompositionDistortion: (id: string) => {
          const entry = constellationMap.get(id);
          return entry ? entry.currentDistortion : 0;
        },
        getLiveCompositionLifecycle: (id: string) => {
          const entry = constellationMap.get(id);
          return entry ? entry.lifecycleState : 'active';
        },
        getLiveCompositionTransformProgress: (id: string) => {
          const entry = constellationMap.get(id);
          return entry ? entry.currentTransformProgress : 0;
        },
        getLiveEntityPosition: (id: string) => {
          const vis = entityMap.get(id);
          if (!vis) return null;
          return [
            Number(vis.group.position.x.toFixed(2)),
            Number(vis.group.position.y.toFixed(2)),
            Number(vis.group.position.z.toFixed(2)),
          ];
        },
        triggerConsumptionBurst: (
          position: [number, number, number],
          entityPosition?: [number, number, number]
        ) => {
          spawnConsumptionBurst(position, entityPosition);
        },
        triggerCoalesceBurst: (position: [number, number, number]) => {
          spawnCoalesceBurst(position);
        },
      };
    }

    engineRef.current = {
      syncMessages,
      syncLinks,
      syncEntities,
      syncCompose,
      syncVisuals,
      syncGlyphFocus,
      flyTo,
    };
    syncMessages();
    syncEntities();
    syncLinks();
    syncCompose();
    syncVisuals();
    syncGlyphFocus();

    // === 8. Main Render Loop (GPU 60fps / Software WebGL fence-paced) ===
    let disposed = false;
    let frameId = 0;
    let lastOverlayPush = 0;
    let lastNavPush = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 90);
      }
    }

    const updateComposeAnimation = (elapsed: number, dt: number) => {
      const { mode: curMode, composePhase: cPhase } = propsRef.current;
      const isComposing = curMode === 'compose';
      composeGroup.visible = isComposing;

      if (!isComposing) return;

      const geom = activeComposeGeom;
      const starCount = Math.min(geom.stars.length, MAX_COMPOSE_STARS);
      const segCount = Math.min(geom.segments.length, MAX_COMPOSE_SEGS);

      for (let i = 0; i < starCount; i++) {
        const st = geom.stars[i];
        const bornAt = charBirthTimes[st.charIndex] ?? 0;
        const age = prefersReducedMotion ? 10 : Math.max(0, elapsed - bornAt);

        const delay = st.role === 'root' || st.role === 'anchor' ? 0.0 : 0.24;
        const localT = THREE.MathUtils.clamp((age - delay) / 0.28, 0, 1);
        const eased = 1 - Math.pow(1 - localT, 3);
        const pulse =
          localT > 0 && localT < 1 ? Math.sin(localT * Math.PI) * 0.72 : 0;

        compStarPos[i * 3] = st.x;
        compStarPos[i * 3 + 1] = st.y;
        compStarPos[i * 3 + 2] = st.z;
        compStarSizes[i] = st.sizeFactor * 1.18 * eased * (1 + pulse);
        compStarPhases[i] = i * 1.43;

        if (st.role === 'cadence') {
          compStarColors[i * 3] = 0.62;
          compStarColors[i * 3 + 1] = 0.72;
          compStarColors[i * 3 + 2] = 0.86;
        } else {
          compStarColors[i * 3] = 1.0;
          compStarColors[i * 3 + 1] = 1.0;
          compStarColors[i * 3 + 2] = 1.0;
        }

        compHaloPos[i * 3] = st.x;
        compHaloPos[i * 3 + 1] = st.y;
        compHaloPos[i * 3 + 2] = st.z;
      }

      compStarGeo.setDrawRange(0, starCount);
      compStarGeo.attributes.position.needsUpdate = true;
      compStarGeo.attributes.aSize.needsUpdate = true;
      compStarGeo.attributes.aPhase.needsUpdate = true;
      compStarGeo.attributes.aColor.needsUpdate = true;

      compHaloGeo.setDrawRange(0, starCount);
      compHaloGeo.attributes.position.needsUpdate = true;

      for (let i = 0; i < segCount; i++) {
        const seg = geom.segments[i];
        const bornAt = charBirthTimes[seg.charIndex] ?? 0;
        const age = prefersReducedMotion ? 10 : Math.max(0, elapsed - bornAt);
        const delay = seg.kind === 'primary' ? 0.07 : 0.2;
        const t = THREE.MathUtils.clamp((age - delay) / 0.34, 0, 1);
        const eased = 1 - Math.pow(1 - t, 3);

        compLinePos[i * 6] = seg.x1;
        compLinePos[i * 6 + 1] = seg.y1;
        compLinePos[i * 6 + 2] = seg.z1;
        compLinePos[i * 6 + 3] = THREE.MathUtils.lerp(seg.x1, seg.x2, eased);
        compLinePos[i * 6 + 4] = THREE.MathUtils.lerp(seg.y1, seg.y2, eased);
        compLinePos[i * 6 + 5] = THREE.MathUtils.lerp(seg.z1, seg.z2, eased);
      }

      compLineGeo.setDrawRange(0, segCount * 2);
      compLineGeo.attributes.position.needsUpdate = true;

      const dampLambda = prefersReducedMotion ? 30 : 11;
      cursorPos.x = THREE.MathUtils.damp(cursorPos.x, cursorTarget.x, dampLambda, dt);
      cursorPos.y = THREE.MathUtils.damp(cursorPos.y, cursorTarget.y, dampLambda, dt);
      cursorPos.z = THREE.MathUtils.damp(cursorPos.z, cursorTarget.z, dampLambda, dt);

      cursorGroup.position.copy(cursorPos);
      const showCursor = cPhase === 'typing';
      cursorGroup.visible = showCursor;
      if (showCursor) {
        const breath = prefersReducedMotion
          ? 1
          : 0.88 + 0.18 * Math.sin(elapsed * 3.1);
        cursorCoreSprite.scale.set(0.62 * breath, 0.62 * breath, 1);
        cursorHaloSprite.scale.set(1.85 * breath, 1.85 * breath, 1);
      }

      for (let i = dissolving.length - 1; i >= 0; i--) {
        const frag = dissolving[i];
        const p = (elapsed - frag.bornAt) / frag.duration;
        if (p >= 1) {
          composeGroup.remove(frag.points);
          frag.points.geometry.dispose();
          (frag.points.material as THREE.Material).dispose();
          if (frag.lines) {
            composeGroup.remove(frag.lines);
            frag.lines.geometry.dispose();
            (frag.lines.material as THREE.Material).dispose();
          }
          dissolving.splice(i, 1);
        } else {
          const fade = 1 - p;
          (frag.points.material as THREE.PointsMaterial).opacity = fade * 0.72;
          frag.points.position.y = p * 0.22;
          if (frag.lines) {
            (frag.lines.material as THREE.LineBasicMaterial).opacity =
              fade * 0.45;
          }
        }
      }
    };

    const projectToScreen = (
      worldPos: THREE.Vector3,
      width: number,
      height: number
    ): { x: number; y: number; visible: boolean } => {
      _v3c.copy(worldPos).project(camera);
      const visible = _v3c.z >= -1 && _v3c.z <= 1;
      return {
        x: ((_v3c.x + 1) / 2) * width,
        y: ((-_v3c.y + 1) / 2) * height,
        visible,
      };
    };

    const tick = () => {
      if (disposed) return;

      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      const {
        mode: curMode,
        selectedMessageId: selId,
        selectedGlyphIndex: selGlyphIdx,
        showReadingOrder: showOrder,
        visualSettings: vs,
        messages: curMessages,
        isLinkingMode: linking,
      } = propsRef.current;

      bgMat.uniforms.uTime.value = prefersReducedMotion ? 0 : elapsed;
      compStarMat.uniforms.uTime.value = prefersReducedMotion ? 0 : elapsed;

      if (!prefersReducedMotion) {
        bgStars.rotation.y = elapsed * 0.0045;
      }

      // Shooting star
      if (!prefersReducedMotion) {
        if (!shootActive && elapsed >= nextShootTime) {
          shootActive = true;
          shootProgress = 0;
          const angle = Math.random() * Math.PI * 2;
          shootStart.set(
            Math.cos(angle) * 75,
            18 + Math.random() * 35,
            -55 - Math.random() * 55
          );
          shootDir
            .set(
              (Math.random() - 0.5) * 1.6,
              -0.35 - Math.random() * 0.4,
              (Math.random() - 0.5) * 0.4
            )
            .normalize();
        }
        if (shootActive) {
          shootProgress += dt * 1.35;
          if (shootProgress >= 1) {
            shootActive = false;
            shootingMat.opacity = 0;
            nextShootTime = elapsed + 7 + Math.random() * 8;
          } else {
            const headDist = shootProgress * 46;
            const tailDist = Math.max(0, headDist - 8.5);
            _v3a.copy(shootStart).addScaledVector(shootDir, headDist);
            _v3b.copy(shootStart).addScaledVector(shootDir, tailDist);
            shootingArr[0] = _v3a.x;
            shootingArr[1] = _v3a.y;
            shootingArr[2] = _v3a.z;
            shootingArr[3] = _v3b.x;
            shootingArr[4] = _v3b.y;
            shootingArr[5] = _v3b.z;
            shootingGeo.attributes.position.needsUpdate = true;
            shootingMat.opacity = Math.sin(shootProgress * Math.PI) * 0.65;
          }
        }
      }

      const modeFadeAll = curMode === 'compose' ? 0.25 : 1.0;

      // Update Stage 5 White Holes & Black Holes (60fps smooth interpolation + shader animation)
      for (const entVis of entityMap.values()) {
        entVis.update(
          elapsed,
          dt,
          camera,
          modeFadeAll,
          vs.glowIntensity,
          hoveredEntityId === entVis.id,
          propsRef.current.selectedEntityId === entVis.id && curMode === 'inspect',
          prefersReducedMotion
        );
      }

      // Update universe constellations (60fps physics interpolation, tidal distortion, energy breathing & particle flux)
      const physicsDamp = prefersReducedMotion ? 16 : 3.6;
      for (const entry of constellationMap.values()) {
        entry.starMat.uniforms.uTime.value = prefersReducedMotion ? 0 : elapsed;
        const isHovered = hoveredId === entry.id;
        const isSelected = selId === entry.id && curMode === 'inspect';

        if (draggingEntryId !== entry.id) {
          entry.basePosition.x = THREE.MathUtils.damp(
            entry.basePosition.x,
            entry.targetPosition.x,
            physicsDamp,
            dt
          );
          entry.basePosition.y = THREE.MathUtils.damp(
            entry.basePosition.y,
            entry.targetPosition.y,
            physicsDamp,
            dt
          );
          entry.basePosition.z = THREE.MathUtils.damp(
            entry.basePosition.z,
            entry.targetPosition.z,
            physicsDamp,
            dt
          );
        }

        entry.currentDistortion = THREE.MathUtils.damp(
          entry.currentDistortion,
          entry.targetDistortion,
          3.2,
          dt
        );
        entry.currentTransformProgress = THREE.MathUtils.damp(
          entry.currentTransformProgress,
          entry.lifecycleState === 'transforming' ? entry.transformProgress : 0,
          3.6,
          dt
        );

        const dist = camera.position.distanceTo(entry.basePosition);
        const ep = entry.energyProfile;
        const lcMeta = getLifecycleMeta(entry.lifecycleState);

        // Smooth spiral compression when crossing an event horizon (recover cleanly if rescued)
        const targetScale =
          entry.lifecycleState === 'transforming'
            ? Math.max(0.34, 1.0 - entry.currentTransformProgress * 0.66)
            : 1.0;
        const nextScale = THREE.MathUtils.damp(
          entry.group.scale.x,
          targetScale,
          4.2,
          dt
        );
        entry.group.scale.setScalar(nextScale);

        const targetRoll =
          entry.lifecycleState === 'transforming' && !prefersReducedMotion
            ? entry.currentTransformProgress * 1.45
            : 0;
        entry.group.rotation.z = THREE.MathUtils.damp(
          entry.group.rotation.z,
          targetRoll,
          3.8,
          dt
        );

        if (!prefersReducedMotion && draggingEntryId !== entry.id) {
          entry.group.position.x = entry.basePosition.x;
          const baseAmp =
            ep.fluxDirection > 0 ? 0.16 : ep.fluxDirection < 0 ? 0.08 : 0.12;
          const floatAmp =
            entry.lifecycleState === 'dormant' ? baseAmp * 0.45 : baseAmp;
          entry.group.position.y =
            entry.basePosition.y +
            Math.sin(
              elapsed * (0.42 * ep.pulseSpeed * lcMeta.pulseSpeed) +
                entry.basePosition.x * 0.3
            ) *
              floatAmp;
          entry.group.position.z = entry.basePosition.z;
        } else if (draggingEntryId !== entry.id) {
          entry.group.position.copy(entry.basePosition);
        }

        // Stage 5 Black Hole Gravitational Line-Stretching & Tidal Glyph Deformation
        if (entry.currentDistortion > 0.015) {
          let nearestHole: CelestialEntityVisual | null = null;
          let nearestDistSq = Infinity;
          for (const entVis of entityMap.values()) {
            if (entVis.kind !== 'black_hole') continue;
            const dSq = entry.basePosition.distanceToSquared(
              entVis.group.position
            );
            if (dSq < nearestDistSq) {
              nearestDistSq = dSq;
              nearestHole = entVis;
            }
          }

          if (nearestHole) {
            _v3d
              .copy(nearestHole.group.position)
              .sub(entry.basePosition)
              .normalize();
            const dAmt = entry.currentDistortion;
            const stretchFactor = dAmt * 0.72;
            const tremble = prefersReducedMotion ? 0 : dAmt * 0.085;

            const sAttr = entry.starGeo.getAttribute(
              'position'
            ) as THREE.BufferAttribute;
            const hAttr = entry.haloGeo.getAttribute(
              'position'
            ) as THREE.BufferAttribute;
            const sArr = sAttr.array as Float32Array;
            const hArr = hAttr.array as Float32Array;
            const baseS = entry.baseStarPos;

            for (let i = 0; i < baseS.length; i += 3) {
              const bx = baseS[i];
              const by = baseS[i + 1];
              const bz = baseS[i + 2];
              const proj = bx * _v3d.x + by * _v3d.y + bz * _v3d.z;
              const pull = Math.max(0, proj + 0.8) * stretchFactor;
              const jx =
                tremble * Math.sin(elapsed * 5.2 + i * 1.7 + bx * 2.1);
              const jy =
                tremble * Math.cos(elapsed * 4.6 + i * 1.3 + by * 2.1);
              const nx = bx + _v3d.x * pull + jx;
              const ny = by + _v3d.y * pull + jy;
              const nz = bz + _v3d.z * pull;
              sArr[i] = nx;
              sArr[i + 1] = ny;
              sArr[i + 2] = nz;
              hArr[i] = nx;
              hArr[i + 1] = ny;
              hArr[i + 2] = nz;
            }
            sAttr.needsUpdate = true;
            hAttr.needsUpdate = true;

            const lAttr = entry.lineGeo.getAttribute(
              'position'
            ) as THREE.BufferAttribute;
            const lArr = lAttr.array as Float32Array;
            const baseL = entry.baseLinePos;
            for (let i = 0; i < baseL.length; i += 3) {
              const bx = baseL[i];
              const by = baseL[i + 1];
              const bz = baseL[i + 2];
              const proj = bx * _v3d.x + by * _v3d.y + bz * _v3d.z;
              const pull = Math.max(0, proj + 0.8) * stretchFactor;
              const jx =
                tremble * Math.sin(elapsed * 5.2 + i * 0.9 + bx * 2.1);
              const jy =
                tremble * Math.cos(elapsed * 4.6 + i * 0.7 + by * 2.1);
              lArr[i] = bx + _v3d.x * pull + jx;
              lArr[i + 1] = by + _v3d.y * pull + jy;
              lArr[i + 2] = bz + _v3d.z * pull;
            }
            lAttr.needsUpdate = true;
            entry.wasDistorted = true;
          }
        } else if (entry.wasDistorted) {
          // Restore pristine canonical Astronymic geometry once outside accretion field
          const sAttr = entry.starGeo.getAttribute(
            'position'
          ) as THREE.BufferAttribute;
          const hAttr = entry.haloGeo.getAttribute(
            'position'
          ) as THREE.BufferAttribute;
          const lAttr = entry.lineGeo.getAttribute(
            'position'
          ) as THREE.BufferAttribute;
          (sAttr.array as Float32Array).set(entry.baseStarPos);
          (hAttr.array as Float32Array).set(entry.baseStarPos);
          (lAttr.array as Float32Array).set(entry.baseLinePos);
          sAttr.needsUpdate = true;
          hAttr.needsUpdate = true;
          lAttr.needsUpdate = true;
          entry.wasDistorted = false;
        }

        const focusBoost = isSelected ? 1.25 : isHovered ? 1.18 : 1.0;
        const modeFade = modeFadeAll;
        const energyPulse = prefersReducedMotion
          ? 1.0
          : 1.0 +
            Math.sin(
              elapsed * ep.pulseSpeed * lcMeta.pulseSpeed +
                entry.basePosition.z * 0.5
            ) *
              ep.pulseAmplitude *
              0.42;

        let lifecycleWave = 1.0;
        if (!prefersReducedMotion) {
          if (entry.lifecycleState === 'forming') {
            lifecycleWave = 1.0 + 0.14 * Math.sin(elapsed * 2.2 + entry.basePosition.x);
          } else if (entry.lifecycleState === 'unstable') {
            lifecycleWave = 0.92 + 0.16 * Math.sin(elapsed * 5.6 + entry.basePosition.x);
          } else if (entry.lifecycleState === 'transforming') {
            lifecycleWave =
              1.12 +
              entry.currentTransformProgress * 0.55 +
              0.12 * Math.sin(elapsed * 8.2);
          }
        }

        entry.starMat.uniforms.uIntensity.value =
          vs.starIntensity *
          ep.luminosityMultiplier *
          lcMeta.starBrightness *
          lifecycleWave *
          energyPulse *
          focusBoost;
        entry.starMat.uniforms.uOpacity.value =
          (entry.lifecycleState === 'dormant' ? 0.8 : 0.96) * modeFade;
        entry.haloMat.opacity =
          0.32 *
          vs.glowIntensity *
          ep.haloMultiplier *
          lcMeta.starBrightness *
          (0.88 + 0.12 * energyPulse) *
          modeFade;
        entry.lineMat.opacity =
          vs.lineOpacity *
          lcMeta.lineOpacityMul *
          (isSelected ? 0.95 : isHovered ? 0.88 : 0.7) *
          modeFade;

        entry.lineMat.color.copy(entry.baseLineColor);
        if (entry.lifecycleState === 'dormant') {
          entry.lineMat.color.lerp(dormantTintCol, 0.42);
        } else if (entry.lifecycleState === 'transforming') {
          entry.lineMat.color.lerp(
            transformTintCol,
            0.48 + entry.currentTransformProgress * 0.44
          );
        } else if (entry.currentDistortion > 0.01) {
          entry.lineMat.color.lerp(
            distortionTintCol,
            entry.currentDistortion * 0.65
          );
        }

        // Subtle dual-current halo hue shimmer for mixed-sentiment constellations
        if (entry.lifecycleState === 'transforming') {
          entry.haloMat.color
            .copy(entry.baseHaloColor)
            .lerp(transformTintCol, 0.55 + entry.currentTransformProgress * 0.4);
        } else if (!prefersReducedMotion && ep.label === 'Dual Current') {
          const mixWave = 0.5 + 0.5 * Math.sin(elapsed * 1.15 + entry.basePosition.x);
          entry.haloMat.color
            .copy(entry.energyTintColor)
            .lerp(entry.secondaryTintColor, mixWave);
        } else {
          entry.haloMat.color.copy(entry.baseHaloColor);
        }

        // Animate subtle energy flux particles (buoyant rise vs gravitational spiral vs calm orbit)
        const fluxCount = entry.fluxSeeds.length / 4;
        if (!prefersReducedMotion && curMode !== 'compose') {
          const posArr = entry.fluxPositions;
          const maxSpan = Math.max(1.5, entry.geometry3D.radius * 0.95);
          for (let i = 0; i < fluxCount; i++) {
            const baseAng = entry.fluxSeeds[i * 4];
            const baseR = entry.fluxSeeds[i * 4 + 1];
            const baseY = entry.fluxSeeds[i * 4 + 2];
            const spd = entry.fluxSeeds[i * 4 + 3];

            if (ep.fluxDirection > 0) {
              const cycle = (elapsed * spd * 0.42 + i * 0.19) % 1;
              const ang = baseAng + elapsed * spd * 0.45;
              const r = baseR * (0.86 + cycle * 0.28);
              posArr[i * 3] = Math.cos(ang) * r;
              posArr[i * 3 + 1] = baseY + (cycle - 0.5) * maxSpan * 1.25;
              posArr[i * 3 + 2] = Math.sin(ang) * r * 0.52;
            } else if (ep.fluxDirection < 0) {
              const cycle = (elapsed * spd * 0.36 + i * 0.23) % 1;
              const inward = 1.18 - cycle * 0.78;
              const ang = baseAng - elapsed * spd * (0.55 + cycle * 0.45);
              const r = baseR * inward;
              posArr[i * 3] = Math.cos(ang) * r;
              posArr[i * 3 + 1] = baseY * (0.35 + inward * 0.65);
              posArr[i * 3 + 2] = Math.sin(ang) * r * 0.55;
            } else {
              const dir = ep.label === 'Dual Current' && i % 2 === 1 ? -1 : 1;
              const ang = baseAng + dir * elapsed * spd * 0.38;
              posArr[i * 3] = Math.cos(ang) * baseR;
              posArr[i * 3 + 1] =
                baseY + Math.sin(elapsed * spd + i) * 0.22;
              posArr[i * 3 + 2] = Math.sin(ang) * baseR * 0.52;
            }
          }
          const attr = entry.fluxPoints.geometry.getAttribute(
            'position'
          ) as THREE.BufferAttribute;
          attr.needsUpdate = true;
        }
        entry.fluxMat.opacity =
          (isSelected ? 0.46 : isHovered ? 0.38 : 0.24) *
          ep.fluxIntensity *
          vs.glowIntensity *
          modeFade;

        const farFactor = THREE.MathUtils.clamp((dist - 12) / 36, 0.08, 1.0);
        (entry.beaconSprite.material as THREE.SpriteMaterial).opacity =
          (isHovered ? 0.36 : 0.18) *
          ep.haloMultiplier *
          lcMeta.starBrightness *
          farFactor *
          vs.glowIntensity *
          modeFade;
      }

      // Animate Stage 6/7 Event-Horizon Consumption & Coalescence Bursts
      for (let i = consumptionBursts.length - 1; i >= 0; i--) {
        const b = consumptionBursts[i];
        const progress = (elapsed - b.bornAt) / b.duration;
        if (progress >= 1) {
          burstsGroup.remove(b.group);
          disposeObject3D(b.group);
          consumptionBursts.splice(i, 1);
          continue;
        }
        const eased = 1 - Math.pow(1 - progress, 3);
        const fade = Math.pow(1 - progress, 1.45);
        const ringScale =
          b.mode === 'coalesce'
            ? progress < 0.45
              ? 4.4 - (progress / 0.45) * 3.6
              : 0.8 + ((progress - 0.45) / 0.55) * 5.2
            : 0.65 + eased * 11.5;
        b.ring.scale.set(ringScale, ringScale, 1);
        b.ring.quaternion.copy(camera.quaternion);
        b.ringMat.opacity =
          b.mode === 'coalesce'
            ? Math.sin(progress * Math.PI) * 0.92
            : fade * 0.88;

        const pAttr = b.particles.geometry.getAttribute(
          'position'
        ) as THREE.BufferAttribute;
        const pArr = pAttr.array as Float32Array;
        const drag = Math.exp(-dt * (b.mode === 'coalesce' ? 0.9 : 1.35));
        for (let k = 0; k < pArr.length; k += 3) {
          b.velocities[k] *= drag;
          b.velocities[k + 1] *= drag;
          b.velocities[k + 2] *= drag;
          pArr[k] += b.velocities[k] * dt;
          pArr[k + 1] += b.velocities[k + 1] * dt;
          pArr[k + 2] += b.velocities[k + 2] * dt;
        }
        pAttr.needsUpdate = true;
        b.particleMat.opacity = fade * 0.96;
        b.particleMat.size = 1.05 * (1 - progress * 0.45);
      }

      // === Stage 7 Collective Emergent Art Update (zero GC, throttled topology eval) ===
      const evalNowMs = performance.now();
      if (evalNowMs - lastEmergentEvalMs > 480) {
        lastEmergentEvalMs = evalNowMs;
        recomputeEmergentField();
      }

      // 7A. Binary White Hole <-> Black Hole Curved Plasma Corridor
      const primaryCorridor = emergentFieldCache.binaryCorridors[0];
      if (primaryCorridor) {
        const whVis = entityMap.get(primaryCorridor.whiteHoleId);
        const bhVis = entityMap.get(primaryCorridor.blackHoleId);
        if (whVis && bhVis) {
          _v3a.copy(whVis.group.position);
          _v3b.copy(bhVis.group.position);
          _v3c.copy(_v3b).sub(_v3a);
          const span = Math.max(1, _v3c.length());
          // Orthogonal basis vector for gentle helical plasma braid
          _v3d.set(-_v3c.z, _v3c.y * 0.35 + 1.2, _v3c.x).normalize();

          const swirlAmp = Math.min(2.4, span * 0.085) * (0.65 + primaryCorridor.tension * 0.55);
          const phase = prefersReducedMotion ? 0 : elapsed * (0.9 + primaryCorridor.tension * 0.9);

          for (let i = 0; i <= BIN_SEGS; i++) {
            const t = i / BIN_SEGS;
            const env = Math.sin(t * Math.PI);
            const bx = THREE.MathUtils.lerp(_v3a.x, _v3b.x, t);
            const by = THREE.MathUtils.lerp(_v3a.y, _v3b.y, t) + env * 1.6;
            const bz = THREE.MathUtils.lerp(_v3a.z, _v3b.z, t);
            const waveA = Math.sin(t * Math.PI * 3.0 - phase) * swirlAmp * env;
            const waveB = Math.cos(t * Math.PI * 3.0 - phase) * swirlAmp * env;

            binStrandAPos[i * 3] = bx + _v3d.x * waveA;
            binStrandAPos[i * 3 + 1] = by + waveB * 0.45;
            binStrandAPos[i * 3 + 2] = bz + _v3d.z * waveA;

            binStrandBPos[i * 3] = bx - _v3d.x * waveA;
            binStrandBPos[i * 3 + 1] = by - waveB * 0.45;
            binStrandBPos[i * 3 + 2] = bz - _v3d.z * waveA;
          }
          binGeoA.attributes.position.needsUpdate = true;
          binGeoB.attributes.position.needsUpdate = true;
          binLineMat.opacity =
            (0.08 + primaryCorridor.tension * 0.16) *
            vs.lineOpacity *
            modeFadeAll;

          for (let i = 0; i < BIN_MOTES; i++) {
            const baseT = i / BIN_MOTES;
            const t = prefersReducedMotion
              ? baseT
              : (baseT + elapsed * (0.08 + primaryCorridor.tension * 0.1)) % 1;
            const env = Math.sin(t * Math.PI);
            const sign = i % 2 === 0 ? 1 : -1;
            const waveA =
              Math.sin(t * Math.PI * 3.0 - phase) * swirlAmp * env * sign;
            const waveB =
              Math.cos(t * Math.PI * 3.0 - phase) * swirlAmp * env * sign;
            binMotePos[i * 3] =
              THREE.MathUtils.lerp(_v3a.x, _v3b.x, t) + _v3d.x * waveA;
            binMotePos[i * 3 + 1] =
              THREE.MathUtils.lerp(_v3a.y, _v3b.y, t) + env * 1.6 + waveB * 0.45;
            binMotePos[i * 3 + 2] =
              THREE.MathUtils.lerp(_v3a.z, _v3b.z, t) + _v3d.z * waveA;

            if (t < 0.5) {
              tmpEmergentCol.copy(colWh).lerp(colMid, t * 2);
            } else {
              tmpEmergentCol.copy(colMid).lerp(colBh, (t - 0.5) * 2);
            }
            binMoteCol[i * 3] = tmpEmergentCol.r;
            binMoteCol[i * 3 + 1] = tmpEmergentCol.g;
            binMoteCol[i * 3 + 2] = tmpEmergentCol.b;
          }
          binMoteGeo.attributes.position.needsUpdate = true;
          binMoteGeo.attributes.color.needsUpdate = true;
          binMoteMat.opacity =
            (0.24 + primaryCorridor.tension * 0.34) *
            vs.glowIntensity *
            modeFadeAll;
        }
      } else {
        binLineMat.opacity = 0;
        binMoteMat.opacity = 0;
      }

      // 7B. Activity-Density Region Volumetric Nebula Blooms
      const activeRegions = emergentFieldCache.regions;
      for (let i = 0; i < MAX_REGION_BLOOMS; i++) {
        const slot = regionBlooms[i];
        const reg = activeRegions[i];
        if (reg) {
          slot.sprite.position.x = THREE.MathUtils.damp(
            slot.sprite.position.x,
            reg.centroid[0],
            2.2,
            dt
          );
          slot.sprite.position.y = THREE.MathUtils.damp(
            slot.sprite.position.y,
            reg.centroid[1],
            2.2,
            dt
          );
          slot.sprite.position.z = THREE.MathUtils.damp(
            slot.sprite.position.z,
            reg.centroid[2],
            2.2,
            dt
          );
          const targetS = reg.radius * 2.15;
          const nextS = THREE.MathUtils.damp(slot.sprite.scale.x, targetS, 2.2, dt);
          slot.sprite.scale.set(nextS, nextS, 1);

          slot.targetColor.set(reg.tintHex);
          slot.mat.color.lerp(slot.targetColor, Math.min(1, dt * 2.5));
          const breathe = prefersReducedMotion
            ? 1
            : 0.88 + 0.12 * Math.sin(elapsed * 0.45 + i * 1.7);
          const targetOp =
            (0.055 + reg.density * 0.085) *
            breathe *
            vs.atmosphere *
            vs.glowIntensity *
            modeFadeAll;
          slot.mat.opacity = THREE.MathUtils.damp(slot.mat.opacity, targetOp, 2.5, dt);
        } else {
          slot.mat.opacity = THREE.MathUtils.damp(slot.mat.opacity, 0, 3.0, dt);
        }
      }

      // 7C. Emergent Harmonic Proximity Filaments between resonant unlinked constellations
      let harmVerts = 0;
      const filaments = emergentFieldCache.harmonicFilaments;
      for (let f = 0; f < filaments.length && f < MAX_FILAMENTS; f++) {
        const fil = filaments[f];
        const src = constellationMap.get(fil.sourceId);
        const dst = constellationMap.get(fil.targetId);
        if (!src || !dst) continue;
        tmpEmergentCol.set(fil.tintHex);
        const arch = 0.85 + Math.min(2.2, src.group.position.distanceTo(dst.group.position) * 0.11);
        const mx = (src.group.position.x + dst.group.position.x) * 0.5;
        const my = (src.group.position.y + dst.group.position.y) * 0.5 + arch;
        const mz = (src.group.position.z + dst.group.position.z) * 0.5;

        for (let s = 0; s < FIL_SUBSEGS; s++) {
          const t0 = s / FIL_SUBSEGS;
          const t1 = (s + 1) / FIL_SUBSEGS;
          const it0 = 1 - t0;
          const it1 = 1 - t1;
          const fade0 = Math.sin(t0 * Math.PI) * fil.strength;
          const fade1 = Math.sin(t1 * Math.PI) * fil.strength;

          const baseIdx = harmVerts * 3;
          harmonicPos[baseIdx] =
            it0 * it0 * src.group.position.x + 2 * it0 * t0 * mx + t0 * t0 * dst.group.position.x;
          harmonicPos[baseIdx + 1] =
            it0 * it0 * src.group.position.y + 2 * it0 * t0 * my + t0 * t0 * dst.group.position.y;
          harmonicPos[baseIdx + 2] =
            it0 * it0 * src.group.position.z + 2 * it0 * t0 * mz + t0 * t0 * dst.group.position.z;
          harmonicCol[baseIdx] = tmpEmergentCol.r * fade0;
          harmonicCol[baseIdx + 1] = tmpEmergentCol.g * fade0;
          harmonicCol[baseIdx + 2] = tmpEmergentCol.b * fade0;

          harmonicPos[baseIdx + 3] =
            it1 * it1 * src.group.position.x + 2 * it1 * t1 * mx + t1 * t1 * dst.group.position.x;
          harmonicPos[baseIdx + 4] =
            it1 * it1 * src.group.position.y + 2 * it1 * t1 * my + t1 * t1 * dst.group.position.y;
          harmonicPos[baseIdx + 5] =
            it1 * it1 * src.group.position.z + 2 * it1 * t1 * mz + t1 * t1 * dst.group.position.z;
          harmonicCol[baseIdx + 3] = tmpEmergentCol.r * fade1;
          harmonicCol[baseIdx + 4] = tmpEmergentCol.g * fade1;
          harmonicCol[baseIdx + 5] = tmpEmergentCol.b * fade1;
          harmVerts += 2;
        }
      }
      harmonicGeo.setDrawRange(0, harmVerts);
      if (harmVerts > 0) {
        harmonicGeo.attributes.position.needsUpdate = true;
        harmonicGeo.attributes.color.needsUpdate = true;
      }
      harmonicMat.opacity = 0.2 * vs.lineOpacity * modeFadeAll;

      // Keep celestial bridges dynamically aligned with moving constellations + animate energy-flow motes
      if (linkMap.size > 0) {
        refreshLinkCurves();
      }
      const bridgeFade = curMode === 'compose' ? 0.08 : 1.0;
      let bridgeMoteIdx = 0;
      for (const lEntry of linkMap.values()) {
        const touchesSelected =
          selId && (lEntry.sourceId === selId || lEntry.targetId === selId);
        const src = constellationMap.get(lEntry.sourceId);
        const dst = constellationMap.get(lEntry.targetId);
        if (src && dst) {
          const avgE = (src.energy + dst.energy) * 0.5;
          if (avgE > 0.15) {
            tmpEmergentCol.set('#ebd2a0');
          } else if (avgE < -0.15) {
            tmpEmergentCol.set('#b494f0');
          } else {
            tmpEmergentCol.set('#8eb8f0');
          }
          lEntry.mat.color.copy(tmpEmergentCol);

          // Flow 3 luminous energy motes from higher-energy work to lower-energy work
          const curveArr = (
            lEntry.line.geometry.getAttribute('position') as THREE.BufferAttribute
          ).array as Float32Array;
          const dir = src.energy >= dst.energy ? 1 : -1;
          const speed = 0.16 + Math.min(0.22, Math.abs(src.energy - dst.energy) * 0.24);
          for (let m = 0; m < 3 && bridgeMoteIdx < MAX_BRIDGE_MOTES; m++) {
            const rawT = prefersReducedMotion
              ? (m + 0.5) / 3
              : (m / 3 + elapsed * speed) % 1;
            const t = dir > 0 ? rawT : 1 - rawT;
            const segF = t * 24;
            const i0 = Math.min(23, Math.floor(segF));
            const frac = segF - i0;
            const i1 = i0 + 1;
            bridgeMotePos[bridgeMoteIdx * 3] = THREE.MathUtils.lerp(
              curveArr[i0 * 3],
              curveArr[i1 * 3],
              frac
            );
            bridgeMotePos[bridgeMoteIdx * 3 + 1] = THREE.MathUtils.lerp(
              curveArr[i0 * 3 + 1],
              curveArr[i1 * 3 + 1],
              frac
            );
            bridgeMotePos[bridgeMoteIdx * 3 + 2] = THREE.MathUtils.lerp(
              curveArr[i0 * 3 + 2],
              curveArr[i1 * 3 + 2],
              frac
            );
            bridgeMoteCol[bridgeMoteIdx * 3] = tmpEmergentCol.r;
            bridgeMoteCol[bridgeMoteIdx * 3 + 1] = tmpEmergentCol.g;
            bridgeMoteCol[bridgeMoteIdx * 3 + 2] = tmpEmergentCol.b;
            bridgeMoteIdx += 1;
          }
        }
        lEntry.mat.opacity =
          (touchesSelected ? 0.58 : 0.26) * vs.lineOpacity * bridgeFade;
      }
      bridgeMoteGeo.setDrawRange(0, bridgeMoteIdx);
      if (bridgeMoteIdx > 0) {
        bridgeMoteGeo.attributes.position.needsUpdate = true;
        bridgeMoteGeo.attributes.color.needsUpdate = true;
      }
      bridgeMoteMat.opacity = 0.65 * vs.glowIntensity * bridgeFade;

      // Update Level 3 Glyph Focus Reticle world position & billboard orientation
      if (glyphFocusGroup.visible && selId && selGlyphIdx !== null) {
        const activeEntry = constellationMap.get(selId);
        const gl = activeEntry?.geometry3D.glyphs.find(
          (g) => g.charIndex === selGlyphIdx
        );
        if (activeEntry && gl) {
          glyphFocusGroup.position.set(
            activeEntry.group.position.x + gl.center[0],
            activeEntry.group.position.y + gl.center[1],
            activeEntry.group.position.z + gl.center[2]
          );
          reticleRing.quaternion.copy(camera.quaternion);
          reticleMat.opacity = prefersReducedMotion
            ? 0.72
            : 0.52 + 0.22 * Math.sin(elapsed * 2.4);
        }
      }

      updateComposeAnimation(elapsed, dt);

      if (isFlying) {
        const lambda = prefersReducedMotion ? 24 : 4.2;
        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          flightPos.x,
          lambda,
          dt
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          flightPos.y,
          lambda,
          dt
        );
        camera.position.z = THREE.MathUtils.damp(
          camera.position.z,
          flightPos.z,
          lambda,
          dt
        );

        controls.target.x = THREE.MathUtils.damp(
          controls.target.x,
          flightLook.x,
          lambda,
          dt
        );
        controls.target.y = THREE.MathUtils.damp(
          controls.target.y,
          flightLook.y,
          lambda,
          dt
        );
        controls.target.z = THREE.MathUtils.damp(
          controls.target.z,
          flightLook.z,
          lambda,
          dt
        );

        if (
          camera.position.distanceTo(flightPos) < 0.06 &&
          controls.target.distanceTo(flightLook) < 0.06
        ) {
          camera.position.copy(flightPos);
          controls.target.copy(flightLook);
          isFlying = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      // Throttled overlay projections
      const nowMs = performance.now();
      if (nowMs - lastOverlayPush > 55) {
        lastOverlayPush = nowMs;
        const w = container.clientWidth;
        const h = container.clientHeight;
        const nextLabels: ProjectedOverlayLabel[] = [];

        if (curMode === 'inspect' && hoveredGlyph) {
          const entry = constellationMap.get(hoveredGlyph.messageId);
          const gl = entry?.geometry3D.glyphs.find(
            (g) => g.charIndex === hoveredGlyph?.charIndex
          );
          if (entry && gl) {
            _v3d.set(
              entry.group.position.x + gl.center[0],
              entry.group.position.y + gl.center[1] + gl.radius * 0.65,
              entry.group.position.z + gl.center[2]
            );
            const proj = projectToScreen(_v3d, w, h);
            if (proj.visible) {
              nextLabels.push({
                id: `glyph-hover-${gl.charIndex}`,
                x: proj.x,
                y: proj.y,
                text: `Glyph #${gl.orderInWord} · ${gl.char}`,
                subtext: `${gl.glyphDef.category} · Click to inspect`,
                kind: 'glyph',
              });
            }
          }
        } else if (curMode !== 'compose' && hoveredEntityId) {
          const entVis = entityMap.get(hoveredEntityId);
          if (entVis) {
            _v3a.copy(entVis.group.position);
            _v3a.y += entVis.eventHorizonRadius * 1.45 + 1.2;
            const proj = projectToScreen(_v3a, w, h);
            if (proj.visible) {
              nextLabels.push({
                id: `hover-ent-${entVis.id}`,
                x: proj.x,
                y: proj.y,
                text: entVis.name,
                subtext:
                  entVis.kind === 'white_hole'
                    ? 'White Hole · Radiant Outflow'
                    : 'Black Hole · Gravitational Well',
                kind: 'hover',
              });
            }
          }
        } else if (curMode !== 'compose' && hoveredId) {
          const entry = constellationMap.get(hoveredId);
          const msg = curMessages.find((m) => m.id === hoveredId);
          if (entry && msg) {
            _v3a.copy(entry.group.position);
            _v3a.y += entry.geometry3D.radius * 0.55 + 0.8;
            const proj = projectToScreen(_v3a, w, h);
            if (proj.visible) {
              const clusterName =
                UNIVERSE_CLUSTERS.find((c) => c.id === msg.cluster)?.name ??
                'Deep Space';
              const distCue =
                entry.currentDistortion > 0.12
                  ? ` · Tidal ${Math.round(entry.currentDistortion * 100)}%`
                  : '';
              const lcCue =
                entry.lifecycleState === 'transforming'
                  ? ' · Event Horizon'
                  : entry.lifecycleState === 'unstable'
                    ? ' · Unstable'
                    : entry.lifecycleState === 'dormant'
                      ? ' · Dormant'
                      : entry.lifecycleState === 'forming'
                        ? ' · Forming'
                        : '';
              const linkHint =
                linking && selId && selId !== msg.id
                  ? 'Click to toggle bridge'
                  : msg.kind === 'loose_glyph'
                    ? `${clusterName} · Loose Glyph · ${entry.energyProfile.label}${lcCue}${distCue}`
                    : `${clusterName} · ${entry.energyProfile.label}${lcCue}${distCue}`;
              nextLabels.push({
                id: `hover-${msg.id}`,
                x: proj.x,
                y: proj.y,
                text: msg.title,
                subtext: linkHint,
                kind: 'hover',
              });
            }
          }
        }

        if (showOrder) {
          let labelSource: {
            labels: EdgeLabel3D[];
            origin: THREE.Vector3;
          } | null = null;

          if (curMode === 'inspect' && selId) {
            const entry = constellationMap.get(selId);
            if (entry) {
              labelSource = {
                labels: entry.geometry3D.labels,
                origin: entry.group.position,
              };
            }
          } else if (curMode === 'compose') {
            labelSource = {
              labels: activeComposeGeom.labels,
              origin: composeGroup.position,
            };
          }

          if (labelSource) {
            for (let i = 0; i < labelSource.labels.length; i++) {
              const lb = labelSource.labels[i];
              _v3a.set(
                labelSource.origin.x + lb.x,
                labelSource.origin.y + lb.y,
                labelSource.origin.z + lb.z
              );
              const proj = projectToScreen(_v3a, w, h);
              if (proj.visible) {
                nextLabels.push({
                  id: `ord-${i}`,
                  x: proj.x,
                  y: proj.y,
                  text: `${lb.order}.${lb.char}`,
                  kind: 'order',
                });
              }
            }
          }
        }

        setOverlayLabels(nextLabels);
      }

      if (propsRef.current.onNavReadout && nowMs - lastNavPush > 150) {
        lastNavPush = nowMs;
        _v3a.copy(camera.position).sub(controls.target);
        const dist = _v3a.length();
        const az = Math.atan2(_v3a.x, _v3a.z);
        const raHours = (((az / (Math.PI * 2)) * 24 + 24) % 24);
        const rh = Math.floor(raHours);
        const rm = Math.floor((raHours - rh) * 60);
        const decDeg = THREE.MathUtils.radToDeg(
          Math.asin(THREE.MathUtils.clamp(_v3a.y / Math.max(0.01, dist), -1, 1))
        );
        const decSign = decDeg >= 0 ? '+' : '-';
        propsRef.current.onNavReadout({
          ra: `${String(rh).padStart(2, '0')}h ${String(rm).padStart(2, '0')}m`,
          dec: `${decSign}${Math.abs(decDeg).toFixed(1)}°`,
          dist: `${dist.toFixed(1)} ly`,
        });
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener(
        'webglcontextrestored',
        onContextRestored
      );
      consumptionBursts.length = 0;
      disposeObject3D(scene);
      starFilledTex.dispose();
      starHollowTex.dispose();
      glowDiscTex.dispose();
      nebulaBlueTex.dispose();
      nebulaVioletTex.dispose();
      renderer.dispose();
      engineRef.current = null;
      if (physicsBridgeRef) {
        physicsBridgeRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    engineRef.current?.syncMessages();
  }, [messages, visualSettings.spacing]);

  useEffect(() => {
    engineRef.current?.syncEntities();
  }, [celestialEntities]);

  useEffect(() => {
    engineRef.current?.syncLinks();
  }, [links, messages]);

  useEffect(() => {
    engineRef.current?.syncGlyphFocus();
  }, [mode, selectedMessageId, selectedGlyphIndex, messages]);

  useEffect(() => {
    engineRef.current?.syncCompose();
    engineRef.current?.syncVisuals();
  }, [composeText, composeLayoutMode, composeSeedOffset, visualSettings.spacing]);

  useEffect(() => {
    engineRef.current?.syncVisuals();
  }, [visualSettings, runeStyle]);

  useEffect(() => {
    if (flightTarget && engineRef.current) {
      engineRef.current.flyTo(flightTarget.position, flightTarget.target);
    }
  }, [flightTarget]);

  useEffect(() => {
    if (!engineRef.current) return;
    if (mode === 'compose') {
      const geom = buildMessageGeometry3D(
        composeText || 'A',
        composeLayoutMode,
        composeSeedOffset,
        visualSettings.spacing
      );
      const baseZ = Math.max(8.5, geom.radius * 2.15);
      const zDist = composePhase === 'casting' ? baseZ * 1.48 : baseZ;
      engineRef.current.flyTo(
        [
          COMPOSE_STAGE_ORIGIN.x,
          COMPOSE_STAGE_ORIGIN.y + (composePhase === 'casting' ? 0.6 : -0.25),
          COMPOSE_STAGE_ORIGIN.z + zDist,
        ],
        [
          COMPOSE_STAGE_ORIGIN.x,
          COMPOSE_STAGE_ORIGIN.y,
          COMPOSE_STAGE_ORIGIN.z,
        ]
      );
    }
  }, [
    mode,
    composePhase,
    composeLayoutMode,
    composeSeedOffset,
    visualSettings.spacing,
    Math.floor(composeText.length / 6),
  ]);

  useEffect(() => {
    if (!engineRef.current || mode !== 'explore' || !activeCluster) return;
    const cl = UNIVERSE_CLUSTERS.find((c) => c.id === activeCluster);
    if (cl) {
      engineRef.current.flyTo(cl.cameraOffset, cl.center);
    }
  }, [activeCluster, mode]);

  if (webglFailed) {
    return (
      <FallbackUniverse2D
        messages={messages}
        mode={mode}
        selectedMessageId={selectedMessageId}
        composeText={composeText}
        composeLayoutMode={composeLayoutMode}
        composeSeedOffset={composeSeedOffset}
        runeStyle={runeStyle}
        onSelectMessage={onSelectMessage}
      />
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#04060b]">
      <div
        ref={mountRef}
        className="w-full h-full touch-none select-none"
        aria-label="Interactive 3D Astronymic Star Universe"
      />

      {isMovingSelected && mode === 'inspect' && (
        <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 px-3 py-1 bg-[#0a0f1c]/90 border border-[#7da8e6]/45 text-[11px] font-mono text-[#bfd8fb]">
          Drag in space to reposition · Hold Shift + drag for depth
        </div>
      )}

      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {overlayLabels.map((lbl) =>
          lbl.kind === 'hover' || lbl.kind === 'glyph' ? (
            <div
              key={lbl.id}
              style={{
                transform: `translate(${Math.round(lbl.x)}px, ${Math.round(lbl.y)}px) translate(-50%, -100%)`,
              }}
              className={`absolute top-0 left-0 px-2.5 py-1.5 bg-[#090d18]/92 border text-center whitespace-nowrap ${
                lbl.kind === 'glyph'
                  ? 'border-[#7da8e6]/55'
                  : 'border-[#bacce8]/25'
              }`}
            >
              <div className="font-display text-xs font-medium text-[#f0eee9] tracking-wide">
                {lbl.text}
              </div>
              {lbl.subtext && (
                <div className="text-[10px] font-mono text-[#9aa6bc]">
                  {lbl.subtext}
                </div>
              )}
            </div>
          ) : (
            <div
              key={lbl.id}
              style={{
                transform: `translate(${Math.round(lbl.x)}px, ${Math.round(lbl.y)}px) translate(-50%, -50%)`,
              }}
              className="absolute top-0 left-0 px-1.5 py-0.5 bg-[#070a13]/85 border border-[#7da8e6]/30 text-[10px] font-mono font-medium text-[#bfd8fb] whitespace-nowrap"
            >
              {lbl.text}
            </div>
          )
        )}
      </div>
    </div>
  );
}
