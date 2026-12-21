import { useEffect, useRef, useState } from 'react';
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
  ClusterId,
  STAR_ACCENT_PALETTE,
  UNIVERSE_CLUSTERS,
  UniverseMessage,
  UniverseVisualSettings,
} from './messages';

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
  kind: 'hover' | 'order';
}

interface UniverseCanvasProps {
  messages: UniverseMessage[];
  mode: UniverseMode;
  composePhase: ComposePhase;
  selectedMessageId: string | null;
  activeCluster: ClusterId | null;
  composeText: string;
  composeLayoutMode: ConstellationLayoutMode;
  composeSeedOffset: number;
  showReadingOrder: boolean;
  visualSettings: UniverseVisualSettings;
  runeStyle: RuneStyle;
  flightTarget: CameraFlightTarget | null;
  onSelectMessage: (id: string) => void;
  onNavReadout?: (readout: CameraNavReadout) => void;
}

// Reusable scratch math objects (zero per-frame GC)
const _v3a = new THREE.Vector3();
const _v3b = new THREE.Vector3();
const _v3c = new THREE.Vector3();
const _mouse = new THREE.Vector2();

const COMPOSE_STAGE_ORIGIN = new THREE.Vector3(0, 0, 48);

function createFourPointStarTexture(hollow = false): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Soft inner glow
  const grad = ctx.createRadialGradient(c, c, 2, c, c, c * 0.85);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.24, 'rgba(215,232,255,0.45)');
  grad.addColorStop(0.6, 'rgba(130,175,235,0.08)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Signature Astronymic concave 4-point star silhouette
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
  starMat: THREE.ShaderMaterial;
  haloMat: THREE.PointsMaterial;
  lineMat: THREE.LineBasicMaterial;
  beaconSprite: THREE.Sprite;
  geometry3D: AstronymicMessageGeometry3D;
  basePosition: THREE.Vector3;
  accent: UniverseMessage['accent'];
}

interface DissolvingFragment {
  points: THREE.Points;
  lines: THREE.LineSegments | null;
  bornAt: number;
  duration: number;
}

const STAR_POINT_VERTEX = `
  attribute float aSize;
  attribute float aPhase;
  uniform float uPixelRatio;
  uniform float uSizeScale;
  uniform float uTime;
  varying float vTwinkle;

  void main() {
    vTwinkle = 0.86 + 0.14 * sin(uTime * 1.45 + aPhase);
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

  void main() {
    vec4 tex = texture2D(uMap, gl_PointCoord);
    if (tex.a < 0.02) discard;
    vec3 col = uColor * uIntensity * vTwinkle;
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

    // Subtle procedural starfield
    for (let i = 0; i < 160; i++) {
      const sx = ((i * 197.3) % 1) * w;
      const sy = ((i * 313.7) % 1) * h;
      const r = i % 5 === 0 ? 1.5 : 0.9;
      ctx.fillStyle = `rgba(198, 218, 248, ${0.18 + (i % 7) * 0.08})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const activeText =
      mode === 'compose'
        ? composeText
        : messages.find((m) => m.id === selectedMessageId)?.text ??
          messages[0]?.text ??
          'SHARK';

    const geom = buildMessageGeometry3D(
      activeText,
      composeLayoutMode,
      composeSeedOffset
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
    mode,
    composePhase,
    selectedMessageId,
    activeCluster,
    composeText,
    composeLayoutMode,
    composeSeedOffset,
    visualSettings,
    runeStyle,
    flightTarget,
    onSelectMessage,
  } = props;

  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [overlayLabels, setOverlayLabels] = useState<ProjectedOverlayLabel[]>(
    []
  );

  // Store latest props in refs so the Three.js loop stays permanently mounted & zero-teardown
  const propsRef = useRef(props);
  propsRef.current = props;

  // Engine imperative bridge stored in ref
  const engineRef = useRef<{
    syncMessages: () => void;
    syncCompose: () => void;
    syncVisuals: () => void;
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
    controls.minDistance = 4.5;
    controls.maxDistance = 115;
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
      // Deterministic pseudo-random spherical shell distribution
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

    // === 4. Universe Constellations Layer ===
    const universeGroup = new THREE.Group();
    scene.add(universeGroup);
    const constellationMap = new Map<string, ConstellationSceneEntry>();
    const clickableMeshes: THREE.Mesh[] = [];

    const buildConstellationEntry = (
      msg: UniverseMessage,
      settings: UniverseVisualSettings,
      style: RuneStyle
    ): ConstellationSceneEntry => {
      const group = new THREE.Group();
      group.position.set(...msg.position);

      const palette = STAR_ACCENT_PALETTE[msg.accent];
      const geometry3D = buildMessageGeometry3D(
        msg.text,
        msg.layoutMode,
        msg.seedOffset,
        settings.spacing
      );

      // Star points geometry
      const sCount = geometry3D.stars.length;
      const sPos = new Float32Array(sCount * 3);
      const sSize = new Float32Array(sCount);
      const sPhase = new Float32Array(sCount);

      for (let i = 0; i < sCount; i++) {
        const st = geometry3D.stars[i];
        sPos[i * 3] = st.x;
        sPos[i * 3 + 1] = st.y;
        sPos[i * 3 + 2] = st.z;
        sSize[i] = st.sizeFactor * 1.15;
        sPhase[i] = i * 1.37;
      }

      const starGeo = new THREE.BufferGeometry();
      starGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
      starGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1));
      starGeo.setAttribute('aPhase', new THREE.BufferAttribute(sPhase, 1));

      const starMat = new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: style.brush ? starFilledTex : starHollowTex },
          uColor: { value: new THREE.Color(palette.core) },
          uIntensity: { value: settings.starIntensity },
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

      // Soft starlight halos
      const haloGeo = new THREE.BufferGeometry();
      haloGeo.setAttribute('position', new THREE.BufferAttribute(sPos.slice(), 3));
      const haloMat = new THREE.PointsMaterial({
        map: glowDiscTex,
        color: new THREE.Color(palette.glow),
        size: 1.45 * settings.starSize,
        transparent: true,
        opacity: 0.34 * settings.glowIntensity,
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
        color: new THREE.Color(palette.line),
        transparent: true,
        opacity: settings.lineOpacity * 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const lines = new THREE.LineSegments(lineGeo, lineMat);
      group.add(lines);

      // Soft distant celestial beacon (helps distant objects glimmer with scale)
      const beaconMat = new THREE.SpriteMaterial({
        map: glowDiscTex,
        color: new THREE.Color(palette.glow),
        transparent: true,
        opacity: 0.22 * settings.glowIntensity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const beaconSprite = new THREE.Sprite(beaconMat);
      const beaconSize = Math.max(4.5, geometry3D.radius * 1.9);
      beaconSprite.scale.set(beaconSize, beaconSize, 1);
      group.add(beaconSprite);

      // Invisible hit sphere on Layer 1 for crisp raycasting
      const hitGeo = new THREE.SphereGeometry(
        Math.max(2.6, geometry3D.radius * 0.92),
        12,
        10
      );
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.layers.set(1);
      hitMesh.userData.messageId = msg.id;
      group.add(hitMesh);

      const cacheKey = `${msg.text}|${msg.layoutMode}|${msg.seedOffset}|${msg.accent}|${msg.position.join(',')}|${settings.spacing.toFixed(2)}`;
      return {
        id: msg.id,
        cacheKey,
        group,
        hitMesh,
        starMat,
        haloMat,
        lineMat,
        beaconSprite,
        geometry3D,
        basePosition: new THREE.Vector3(...msg.position),
        accent: msg.accent,
      };
    };

    const syncMessages = () => {
      const { messages: curMessages, visualSettings: vs, runeStyle: rs } =
        propsRef.current;
      const activeIds = new Set(curMessages.map((m) => m.id));

      // Remove deleted messages
      for (const [id, entry] of constellationMap.entries()) {
        if (!activeIds.has(id)) {
          universeGroup.remove(entry.group);
          disposeObject3D(entry.group);
          constellationMap.delete(id);
        }
      }

      // Add or update changed messages
      for (const msg of curMessages) {
        const expectedKey = `${msg.text}|${msg.layoutMode}|${msg.seedOffset}|${msg.accent}|${msg.position.join(',')}|${vs.spacing.toFixed(2)}`;
        const existing = constellationMap.get(msg.id);
        if (existing && existing.cacheKey === expectedKey) {
          continue;
        }
        if (existing) {
          universeGroup.remove(existing.group);
          disposeObject3D(existing.group);
        }
        const entry = buildConstellationEntry(msg, vs, rs);
        constellationMap.set(msg.id, entry);
        universeGroup.add(entry.group);
      }

      clickableMeshes.length = 0;
      for (const entry of constellationMap.values()) {
        clickableMeshes.push(entry.hitMesh);
      }
    };

    // === 5. Live Composition Stage (Incremental Real-Time Star Materialization) ===
    const composeGroup = new THREE.Group();
    composeGroup.position.copy(COMPOSE_STAGE_ORIGIN);
    composeGroup.visible = false;
    scene.add(composeGroup);

    const MAX_COMPOSE_STARS = 720;
    const MAX_COMPOSE_SEGS = 720;

    const compStarPos = new Float32Array(MAX_COMPOSE_STARS * 3);
    const compStarSizes = new Float32Array(MAX_COMPOSE_STARS);
    const compStarPhases = new Float32Array(MAX_COMPOSE_STARS);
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

    // Celestial Cursor (pulsing star point moving to active tip)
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

    // Incremental birth timestamps per character index + dissolving buffer on backspace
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
      const { visualSettings: vs, runeStyle: rs } = propsRef.current;
      const starTex = rs.brush ? starFilledTex : starHollowTex;
      const pal = STAR_ACCENT_PALETTE[vs.accent];

      // Update nebula opacity
      for (const n of nebulaSprites) {
        (n.sprite.material as THREE.SpriteMaterial).opacity =
          n.baseOpacity * (0.25 + vs.atmosphere * 1.15);
      }

      // Update universe constellations
      for (const entry of constellationMap.values()) {
        const ep = STAR_ACCENT_PALETTE[entry.accent];
        entry.starMat.uniforms.uMap.value = starTex;
        entry.starMat.uniforms.uIntensity.value = vs.starIntensity;
        entry.starMat.uniforms.uSizeScale.value = vs.starSize;
        entry.haloMat.size = 1.45 * vs.starSize;
        entry.haloMat.opacity = 0.32 * vs.glowIntensity;
        entry.lineMat.opacity = vs.lineOpacity * 0.78;
        entry.lineMat.color.set(ep.line);
      }

      // Update live compose stage
      compStarMat.uniforms.uMap.value = starTex;
      compStarMat.uniforms.uColor.value.set(pal.core);
      compStarMat.uniforms.uIntensity.value = vs.starIntensity * 1.08;
      compStarMat.uniforms.uSizeScale.value = vs.starSize * 1.15;
      compHaloMat.color.set(pal.glow);
      compHaloMat.size = 1.55 * vs.starSize;
      compHaloMat.opacity = 0.34 * vs.glowIntensity;
      compLineMat.color.set(pal.line);
      compLineMat.opacity = vs.lineOpacity * 0.85;
      (cursorHaloSprite.material as THREE.SpriteMaterial).color.set(pal.glow);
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

    // Cancel scripted flight cleanly the moment the user manually grabs the camera
    const onControlStart = () => {
      isFlying = false;
    };
    controls.addEventListener('start', onControlStart);

    // === 7. Raycasting for Hover & Click/Tap Selection ===
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);

    let hoveredId: string | null = null;
    let pointerDownX = 0;
    let pointerDownY = 0;
    let lastHoverCheck = 0;

    const updateMouseNDC = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (propsRef.current.mode === 'compose') {
        hoveredId = null;
        renderer.domElement.style.cursor = 'default';
        return;
      }
      const now = performance.now();
      if (now - lastHoverCheck < 45) return;
      lastHoverCheck = now;

      updateMouseNDC(e.clientX, e.clientY);
      raycaster.setFromCamera(_mouse, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.messageId as string | undefined;
        hoveredId = hitId ?? null;
        renderer.domElement.style.cursor = 'pointer';
      } else {
        hoveredId = null;
        renderer.domElement.style.cursor = 'grab';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (propsRef.current.mode === 'compose') return;
      const dist = Math.hypot(
        e.clientX - pointerDownX,
        e.clientY - pointerDownY
      );
      if (dist > 7) return; // Dragged rather than clicked/tapped

      updateMouseNDC(e.clientX, e.clientY);
      raycaster.setFromCamera(_mouse, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.messageId as string | undefined;
        if (hitId) {
          propsRef.current.onSelectMessage(hitId);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // ResizeObserver for crisp viewport sizing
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

    // Register bridge & perform initial sync
    engineRef.current = { syncMessages, syncCompose, syncVisuals, flyTo };
    syncMessages();
    syncCompose();
    syncVisuals();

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

        // Anchor/root stars ignite immediately; peaks & pips materialize after line draws
        const delay = st.role === 'root' || st.role === 'anchor' ? 0.0 : 0.24;
        const localT = THREE.MathUtils.clamp((age - delay) / 0.28, 0, 1);
        const eased = 1 - Math.pow(1 - localT, 3);
        const pulse =
          localT > 0 && localT < 1
            ? Math.sin(localT * Math.PI) * 0.72
            : 0;

        compStarPos[i * 3] = st.x;
        compStarPos[i * 3 + 1] = st.y;
        compStarPos[i * 3 + 2] = st.z;
        compStarSizes[i] = st.sizeFactor * 1.18 * eased * (1 + pulse);
        compStarPhases[i] = i * 1.43;

        compHaloPos[i * 3] = st.x;
        compHaloPos[i * 3 + 1] = st.y;
        compHaloPos[i * 3 + 2] = st.z;
      }

      compStarGeo.setDrawRange(0, starCount);
      compStarGeo.attributes.position.needsUpdate = true;
      compStarGeo.attributes.aSize.needsUpdate = true;
      compStarGeo.attributes.aPhase.needsUpdate = true;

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

      // Smoothly glide celestial cursor toward active word tip
      const dampLambda = prefersReducedMotion ? 30 : 11;
      cursorPos.x = THREE.MathUtils.damp(
        cursorPos.x,
        cursorTarget.x,
        dampLambda,
        dt
      );
      cursorPos.y = THREE.MathUtils.damp(
        cursorPos.y,
        cursorTarget.y,
        dampLambda,
        dt
      );
      cursorPos.z = THREE.MathUtils.damp(
        cursorPos.z,
        cursorTarget.z,
        dampLambda,
        dt
      );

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

      // Advance dissolving fragments (on backspace)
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
        showReadingOrder: showOrder,
        visualSettings: vs,
        messages: curMessages,
      } = propsRef.current;

      // Animate starfields & subtle drift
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

      // Update universe constellation dimming & distance-aware beacon glow
      for (const entry of constellationMap.values()) {
        entry.starMat.uniforms.uTime.value = prefersReducedMotion ? 0 : elapsed;
        const isHovered = hoveredId === entry.id;
        const isSelected = selId === entry.id && curMode === 'inspect';
        const dist = camera.position.distanceTo(entry.basePosition);

        // Gentle breathing float in deep space
        if (!prefersReducedMotion) {
          entry.group.position.y =
            entry.basePosition.y +
            Math.sin(elapsed * 0.45 + entry.basePosition.x * 0.3) * 0.14;
        }

        const focusBoost = isSelected ? 1.25 : isHovered ? 1.16 : 1.0;
        const modeFade = curMode === 'compose' ? 0.25 : 1.0;

        entry.starMat.uniforms.uIntensity.value = vs.starIntensity * focusBoost;
        entry.starMat.uniforms.uOpacity.value = 0.96 * modeFade;
        entry.lineMat.opacity =
          vs.lineOpacity * (isSelected ? 0.95 : isHovered ? 0.88 : 0.7) * modeFade;

        // Beacon glows softly when far away, recedes as you approach the constellation
        const farFactor = THREE.MathUtils.clamp((dist - 12) / 36, 0.08, 1.0);
        (entry.beaconSprite.material as THREE.SpriteMaterial).opacity =
          (isHovered ? 0.34 : 0.18) *
          farFactor *
          vs.glowIntensity *
          modeFade;
      }

      // Update live compose stage
      updateComposeAnimation(elapsed, dt);

      // Smooth exponential camera flight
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

      // Throttled overlay projections (hover tag + optional reading-order markers)
      const nowMs = performance.now();
      if (nowMs - lastOverlayPush > 55) {
        lastOverlayPush = nowMs;
        const w = container.clientWidth;
        const h = container.clientHeight;
        const nextLabels: ProjectedOverlayLabel[] = [];

        if (curMode !== 'compose' && hoveredId) {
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
              nextLabels.push({
                id: `hover-${msg.id}`,
                x: proj.x,
                y: proj.y,
                text: msg.title,
                subtext: clusterName,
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

      // Throttled live navigation coordinate instrument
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
      disposeObject3D(scene);
      starFilledTex.dispose();
      starHollowTex.dispose();
      glowDiscTex.dispose();
      nebulaBlueTex.dispose();
      nebulaVioletTex.dispose();
      renderer.dispose();
      engineRef.current = null;
    };
  }, []);

  // Sync messages incrementally
  useEffect(() => {
    engineRef.current?.syncMessages();
  }, [messages, visualSettings.spacing]);

  // Sync live compose text incrementally
  useEffect(() => {
    engineRef.current?.syncCompose();
  }, [composeText, composeLayoutMode, composeSeedOffset, visualSettings.spacing]);

  // Sync visual appearance uniforms
  useEffect(() => {
    engineRef.current?.syncVisuals();
  }, [visualSettings, runeStyle]);

  // Handle scripted camera flight requests
  useEffect(() => {
    if (flightTarget && engineRef.current) {
      engineRef.current.flyTo(flightTarget.position, flightTarget.target);
    }
  }, [flightTarget]);

  // Also automatically adjust compose stage camera when entering compose / casting phase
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
    // Re-frame softly as word count grows
    Math.floor(composeText.length / 6),
  ]);

  // Cluster camera focus when activeCluster changes in explore mode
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
      {/* Dedicated isolated WebGL canvas container */}
      <div
        ref={mountRef}
        className="w-full h-full touch-none select-none"
        aria-label="Interactive 3D Astronymic Star Universe"
      />

      {/* Projected semantic DOM overlays (hover titles & reading order hints) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {overlayLabels.map((lbl) =>
          lbl.kind === 'hover' ? (
            <div
              key={lbl.id}
              style={{
                transform: `translate(${Math.round(lbl.x)}px, ${Math.round(lbl.y)}px) translate(-50%, -100%)`,
              }}
              className="absolute top-0 left-0 px-2.5 py-1.5 bg-[#090d18]/92 border border-[#bacce8]/25 text-center whitespace-nowrap"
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
