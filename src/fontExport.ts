import * as opentype from 'opentype.js';
import { Rune } from './rune';
import {
  Point,
  RuneStyle,
  StrokeChain,
  buildSampledPath,
  extractRuneGeometry,
} from './runeStyle';
import { slugifyFilename } from './dictionary';

export interface FontExportEntry {
  char: string;
  rune: Rune | null;
}

export interface FontExportOptions {
  familyName?: string;
  mapLowercase?: boolean;
  filename?: string;
}

const UNITS_PER_EM = 1000;
const ASCENDER = 800;
const DESCENDER = -200;
const GLYPH_TOP_Y = 780;
const GLYPH_HEIGHT = 760;

function sanitizeFamilyName(raw: string): string {
  const cleaned = raw
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 32);
  return cleaned || 'Rune Dictionary';
}

function signedArea2(pts: Point[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum;
}

function addContour(
  path: opentype.Path,
  rawPoints: Point[],
  clockwise = false
): void {
  const pts: Point[] = [];
  for (const p of rawPoints) {
    const rx = Math.round(p.x);
    const ry = Math.round(p.y);
    const prev = pts[pts.length - 1];
    if (!prev || prev.x !== rx || prev.y !== ry) {
      pts.push({ x: rx, y: ry });
    }
  }
  if (pts.length >= 2) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (first.x === last.x && first.y === last.y) {
      pts.pop();
    }
  }
  if (pts.length < 3) return;

  const area2 = signedArea2(pts);
  if (Math.abs(area2) < 2) return;

  // OpenType CFF uses CCW (area2 > 0) for outer contours, CW (area2 < 0) for holes
  const needsReverse = clockwise ? area2 > 0 : area2 < 0;
  const ordered = needsReverse ? pts.slice().reverse() : pts;

  path.moveTo(ordered[0].x, ordered[0].y);
  for (let i = 1; i < ordered.length; i++) {
    path.lineTo(ordered[i].x, ordered[i].y);
  }
  path.close();
}

function createCirclePoints(
  cx: number,
  cy: number,
  r: number,
  segments = 12
): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < segments; i++) {
    const theta = (Math.PI * 2 * i) / segments;
    pts.push({
      x: cx + Math.cos(theta) * r,
      y: cy + Math.sin(theta) * r,
    });
  }
  return pts;
}

function computeStrokeRadiiAndNormals(
  samples: Point[],
  baseWidth: number,
  chain: StrokeChain,
  style: RuneStyle
): { radii: number[]; normals: Point[] } {
  const cumLen: number[] = [0];
  for (let i = 1; i < samples.length; i++) {
    const d = Math.hypot(
      samples[i].x - samples[i - 1].x,
      samples[i].y - samples[i - 1].y
    );
    cumLen.push(cumLen[i - 1] + d);
  }
  const totalLen = cumLen[cumLen.length - 1] || 1;

  const radii: number[] = [];
  const normals: Point[] = [];
  const baseRadius = baseWidth * (style.brush ? 0.52 : 0.5);
  const endTaperLen = Math.min(totalLen * 0.48, 1.55);
  const startTaperLen = Math.min(totalLen * 0.3, 0.9);

  for (let i = 0; i < samples.length; i++) {
    const prev = samples[Math.max(0, i - 1)];
    const next = samples[Math.min(samples.length - 1, i + 1)];
    let tx = next.x - prev.x;
    let ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    normals.push({ x: -ty, y: tx });

    if (!style.brush) {
      radii.push(baseRadius);
      continue;
    }

    const distFromStart = cumLen[i];
    const distFromEnd = totalLen - cumLen[i];
    const t = distFromStart / totalLen;

    const nibAngleFactor = 0.88 + 0.22 * Math.abs(tx * 0.85 - ty * 0.52);
    const bodySwell = 0.94 + 0.12 * Math.sin(t * Math.PI);
    let r = baseRadius * nibAngleFactor * bodySwell;

    if (chain.endFree && distFromEnd < endTaperLen) {
      const u = distFromEnd / endTaperLen;
      const taper = 0.1 + 0.9 * Math.pow(u, 0.72);
      r *= taper;
    }

    if (chain.startFree && distFromStart < startTaperLen) {
      const u = distFromStart / startTaperLen;
      if (style.caps) {
        r *= 0.95 + 0.1 * (1 - u);
      } else {
        r *= 0.35 + 0.65 * Math.pow(u, 0.65);
      }
    }

    radii.push(Math.max(baseRadius * 0.08, r));
  }

  return { radii, normals };
}

function buildRuneFontPath(
  rune: Rune,
  style: RuneStyle
): { path: opentype.Path; advanceWidth: number } {
  const path = new opentype.Path();

  if (style.pixel) {
    const cellSize = 108; // 7 * 108 = 756 height, 5 * 108 = 540 width
    const sideBearing = 60;
    const advanceWidth = Rune.WIDTH * cellSize + sideBearing * 2; // 660
    const pixels = rune.getPixels();

    for (let row = 0; row < Rune.HEIGHT; row++) {
      for (let col = 0; col < Rune.WIDTH; col++) {
        if (pixels[row][col] === 0) continue;
        const x0 = sideBearing + col * cellSize;
        const x1 = x0 + cellSize;
        const y1 = GLYPH_TOP_Y - row * cellSize;
        const y0 = y1 - cellSize;
        addContour(path, [
          { x: x0, y: y0 },
          { x: x1, y: y0 },
          { x: x1, y: y1 },
          { x: x0, y: y1 },
        ]);
      }
    }

    return { path, advanceWidth };
  }

  const { chains, dots } = extractRuneGeometry(rune, style.wiggling);
  const padX = 1.25;
  const padY = 1.15;
  const worldW = Rune.WIDTH - 1 + padX * 2; // 6.5
  const worldH = Rune.HEIGHT - 1 + padY * 2; // 8.3
  const scale = GLYPH_HEIGHT / worldH;
  const advanceWidth = Math.round(worldW * scale);

  const cx = (Rune.WIDTH - 1) / 2;
  const cy = (Rune.HEIGHT - 1) / 2;

  const toFontPoint = (p: Point): Point => {
    const sx = style.slant ? cx + (p.x - cx) - 0.22 * (p.y - cy) : p.x;
    const sy = p.y;
    return {
      x: (sx + padX) * scale,
      y: GLYPH_TOP_Y - (sy + padY) * scale,
    };
  };

  const baseWidth = style.thin ? 0.36 : 0.84;

  for (const chain of chains) {
    const stepLen = style.script ? 0.22 : 0.45;
    const samples = buildSampledPath(chain, style, stepLen);
    if (samples.length < 2) continue;

    const { radii, normals } = computeStrokeRadiiAndNormals(
      samples,
      baseWidth,
      chain,
      style
    );

    // Emit segment quads with guaranteed consistent CCW winding
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      const na = normals[i];
      const nb = normals[i + 1];
      const ra = radii[i];
      const rb = radii[i + 1];

      const quad = [
        toFontPoint({ x: a.x + na.x * ra, y: a.y + na.y * ra }),
        toFontPoint({ x: b.x + nb.x * rb, y: b.y + nb.y * rb }),
        toFontPoint({ x: b.x - nb.x * rb, y: b.y - nb.y * rb }),
        toFontPoint({ x: a.x - na.x * ra, y: a.y - na.y * ra }),
      ];
      addContour(path, quad);

      // Smooth rounded interior joints
      if (style.joints && i > 0) {
        const circle = createCirclePoints(a.x, a.y, ra, 10).map(toFontPoint);
        addContour(path, circle);
      }
    }

    // Round end caps
    if (style.caps) {
      const startCircle = createCirclePoints(
        samples[0].x,
        samples[0].y,
        radii[0],
        12
      ).map(toFontPoint);
      addContour(path, startCircle);

      const lastIdx = samples.length - 1;
      const endCircle = createCirclePoints(
        samples[lastIdx].x,
        samples[lastIdx].y,
        radii[lastIdx],
        12
      ).map(toFontPoint);
      addContour(path, endCircle);
    }
  }

  // Isolated ink dots
  const dotRadius = baseWidth * (style.brush ? 0.62 : 0.56);
  for (const dot of dots) {
    if (style.caps || style.brush) {
      const circle = createCirclePoints(dot.x, dot.y, dotRadius, 12).map(
        toFontPoint
      );
      addContour(path, circle);
    } else {
      const rect = [
        toFontPoint({ x: dot.x - dotRadius, y: dot.y - dotRadius }),
        toFontPoint({ x: dot.x + dotRadius, y: dot.y - dotRadius }),
        toFontPoint({ x: dot.x + dotRadius, y: dot.y + dotRadius }),
        toFontPoint({ x: dot.x - dotRadius, y: dot.y + dotRadius }),
      ];
      addContour(path, rect);
    }
  }

  return { path, advanceWidth };
}

function buildNotdefGlyph(): opentype.Glyph {
  const path = new opentype.Path();
  // Outer frame CCW
  addContour(
    path,
    [
      { x: 100, y: 40 },
      { x: 500, y: 40 },
      { x: 500, y: 740 },
      { x: 100, y: 740 },
    ],
    false
  );
  // Inner cutout CW
  addContour(
    path,
    [
      { x: 160, y: 100 },
      { x: 440, y: 100 },
      { x: 440, y: 680 },
      { x: 160, y: 680 },
    ],
    true
  );

  return new opentype.Glyph({
    name: '.notdef',
    unicode: 0,
    advanceWidth: 600,
    path,
  });
}

function glyphNameForUnicode(code: number): string {
  if (code === 32) return 'space';
  if (code >= 65 && code <= 90) return String.fromCharCode(code);
  if (code >= 97 && code <= 122) return String.fromCharCode(code);
  return `uni${code.toString(16).toUpperCase().padStart(4, '0')}`;
}

export function exportRuneFontOtf(
  entries: FontExportEntry[],
  style: RuneStyle,
  options: FontExportOptions = {}
): void {
  const familyName = sanitizeFamilyName(options.familyName ?? 'Rune Dictionary');
  const mapLowercase = options.mapLowercase ?? true;
  const filename = options.filename ?? slugifyFilename(familyName, 'otf');

  const glyphs: opentype.Glyph[] = [
    buildNotdefGlyph(),
    new opentype.Glyph({
      name: 'space',
      unicode: 32,
      advanceWidth: 420,
      path: new opentype.Path(),
    }),
  ];

  const addedUnicodes = new Set<number>([0, 32]);
  const assignedRunesByChar = new Map<string, Rune>();

  for (const entry of entries) {
    if (!entry.rune || entry.char.length === 0) continue;
    assignedRunesByChar.set(entry.char, entry.rune);
  }

  // First add all explicitly assigned characters
  for (const [ch, rune] of assignedRunesByChar.entries()) {
    const code = ch.charCodeAt(0);
    if (addedUnicodes.has(code)) continue;
    addedUnicodes.add(code);

    const { path, advanceWidth } = buildRuneFontPath(rune, style);
    glyphs.push(
      new opentype.Glyph({
        name: glyphNameForUnicode(code),
        unicode: code,
        advanceWidth,
        path,
      })
    );
  }

  // Mirror uppercase A-Z onto lowercase a-z (and vice versa) so typing works without Caps Lock
  if (mapLowercase) {
    for (const [ch, rune] of assignedRunesByChar.entries()) {
      const counterpart =
        ch >= 'A' && ch <= 'Z'
          ? ch.toLowerCase()
          : ch >= 'a' && ch <= 'z'
            ? ch.toUpperCase()
            : null;
      if (!counterpart) continue;
      const code = counterpart.charCodeAt(0);
      if (addedUnicodes.has(code)) continue;
      addedUnicodes.add(code);

      const { path, advanceWidth } = buildRuneFontPath(rune, style);
      glyphs.push(
        new opentype.Glyph({
          name: glyphNameForUnicode(code),
          unicode: code,
          advanceWidth,
          path,
        })
      );
    }
  }

  const font = new opentype.Font({
    familyName,
    styleName: 'Regular',
    unitsPerEm: UNITS_PER_EM,
    ascender: ASCENDER,
    descender: DESCENDER,
    glyphs,
  });

  const buffer = font.toArrayBuffer();
  const blob = new Blob([buffer], { type: 'font/otf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildFontFaceCss(familyName: string, filename: string): string {
  const safeFamily = sanitizeFamilyName(familyName);
  return `@font-face {
  font-family: '${safeFamily}';
  src: url('/fonts/${filename}') format('opentype');
  font-weight: normal;
  font-style: normal;
  font-display: swap;
}`;
}
