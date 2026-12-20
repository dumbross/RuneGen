import * as opentype from 'opentype.js';
import { RuneStyle } from './runeStyle';
import { slugifyFilename } from './dictionary';

export interface WillowPoint {
  x: number;
  y: number;
}

export type WillowSegment =
  | { type: 'M'; x: number; y: number }
  | { type: 'L'; x: number; y: number }
  | { type: 'Q'; cx: number; cy: number; x: number; y: number }
  | {
      type: 'C';
      cx1: number;
      cy1: number;
      cx2: number;
      cy2: number;
      x: number;
      y: number;
    };

export interface WillowCircle {
  x: number;
  y: number;
  r: number;
  filled: boolean;
}

export interface WillowGlyphDef {
  char: string;
  category: 'vowel' | 'consonant' | 'digit';
  height: number;
  strokes: WillowSegment[][];
  circles?: WillowCircle[];
}

const M = (x: number, y: number): WillowSegment => ({ type: 'M', x, y });
const L = (x: number, y: number): WillowSegment => ({ type: 'L', x, y });
const Q = (cx: number, cy: number, x: number, y: number): WillowSegment => ({
  type: 'Q',
  cx,
  cy,
  x,
  y,
});
const C = (
  cx1: number,
  cy1: number,
  cx2: number,
  cy2: number,
  x: number,
  y: number
): WillowSegment => ({ type: 'C', cx1, cy1, cx2, cy2, x, y });

export const WILLOW_GLYPHS: Record<string, WillowGlyphDef> = {
  // === VOWELS (A, E, I, O are stem diacritics; U is an inline looped vine) ===
  A: {
    char: 'A',
    category: 'vowel',
    height: 0.56,
    strokes: [[M(0, 0), L(0, 0.56)]],
    circles: [{ x: 0.42, y: 0.28, r: 0.11, filled: true }],
  },
  E: {
    char: 'E',
    category: 'vowel',
    height: 0.56,
    strokes: [[M(0, 0), L(0, 0.56)]],
    circles: [{ x: -0.42, y: 0.28, r: 0.11, filled: true }],
  },
  I: {
    char: 'I',
    category: 'vowel',
    height: 0.64,
    strokes: [[M(0, 0), L(0, 0.64)]],
    circles: [{ x: -0.44, y: 0.32, r: 0.16, filled: false }],
  },
  O: {
    char: 'O',
    category: 'vowel',
    height: 0.64,
    strokes: [[M(0, 0), L(0, 0.64)]],
    circles: [{ x: 0.44, y: 0.32, r: 0.16, filled: false }],
  },
  U: {
    char: 'U',
    category: 'vowel',
    height: 1.06,
    strokes: [
      [
        M(0, 0),
        C(0.02, 0.26, 0.46, 0.28, 0.42, 0.58),
        C(0.38, 0.84, -0.36, 0.88, -0.34, 0.64),
        C(-0.32, 0.44, 0.0, 0.54, 0, 0.84),
        L(0, 1.06),
      ],
    ],
  },

  // === CONSONANTS (B - Z) ===
  B: {
    char: 'B',
    category: 'consonant',
    height: 0.92,
    strokes: [
      [M(0, 0), L(0, 0.92)],
      [M(0, 0.28), C(0.56, 0.24, 0.56, 0.66, 0, 0.64)],
    ],
  },
  C: {
    char: 'C',
    category: 'consonant',
    height: 0.94,
    strokes: [
      [
        M(0, 0),
        L(0, 0.16),
        C(0.62, 0.14, 0.62, 0.78, 0, 0.78),
        L(0, 0.94),
      ],
    ],
  },
  D: {
    char: 'D',
    category: 'consonant',
    height: 0.92,
    strokes: [
      [M(0, 0), L(0, 0.92)],
      [M(0, 0.28), C(-0.56, 0.24, -0.56, 0.66, 0, 0.64)],
    ],
  },
  F: {
    char: 'F',
    category: 'consonant',
    height: 1.08,
    strokes: [
      [
        M(0, 0),
        L(0, 0.16),
        C(-0.46, 0.16, -0.46, 0.48, 0, 0.48),
        C(0.52, 0.48, 0.52, 0.88, 0, 0.9),
        L(0, 1.08),
      ],
    ],
  },
  G: {
    char: 'G',
    category: 'consonant',
    height: 1.06,
    strokes: [
      [
        M(0, 0),
        L(0, 0.14),
        C(-0.62, 0.14, -0.62, 0.78, 0.04, 0.78),
        C(0.38, 0.78, 0.36, 0.5, 0.04, 0.56),
        C(-0.08, 0.58, 0, 0.84, 0, 1.06),
      ],
    ],
  },
  H: {
    char: 'H',
    category: 'consonant',
    height: 1.08,
    strokes: [
      [
        M(0, 0),
        L(0, 0.14),
        C(0.56, 0.14, 0.56, 0.74, 0, 0.76),
        C(-0.4, 0.78, -0.38, 0.5, 0, 0.56),
        C(0.06, 0.58, 0, 0.84, 0, 1.08),
      ],
    ],
  },
  J: {
    char: 'J',
    category: 'consonant',
    height: 1.08,
    strokes: [
      [
        M(0, 0),
        C(-0.04, 0.2, -0.56, 0.28, -0.54, 0.6),
        C(-0.52, 0.88, 0.26, 0.88, 0.26, 0.66),
        C(0.26, 0.54, 0, 0.62, 0, 0.88),
        L(0, 1.08),
      ],
    ],
  },
  K: {
    char: 'K',
    category: 'consonant',
    height: 1.14,
    strokes: [
      [
        M(0, 0),
        L(0, 0.12),
        C(0.54, 0.1, 0.54, 0.52, 0.04, 0.56),
        C(0.58, 0.58, 0.58, 0.98, 0, 1.0),
        L(0, 1.14),
      ],
    ],
  },
  L: {
    char: 'L',
    category: 'consonant',
    height: 0.92,
    strokes: [
      [M(0, 0), L(0, 0.92)],
      [M(0, 0.2), Q(-0.24, 0.44, -0.5, 0.46), Q(-0.22, 0.48, 0, 0.72)],
    ],
  },
  M: {
    char: 'M',
    category: 'consonant',
    height: 1.14,
    strokes: [
      [
        M(0, 0),
        L(0, 0.12),
        C(-0.54, 0.1, -0.54, 0.52, -0.04, 0.56),
        C(-0.58, 0.58, -0.58, 0.98, 0, 1.0),
        L(0, 1.14),
      ],
    ],
  },
  N: {
    char: 'N',
    category: 'consonant',
    height: 1.08,
    strokes: [
      [
        M(0, 0),
        L(0, 0.12),
        C(0.44, 0.12, 0.44, 0.44, 0, 0.48),
        C(-0.52, 0.52, -0.52, 0.88, 0, 0.92),
        L(0, 1.08),
      ],
    ],
  },
  P: {
    char: 'P',
    category: 'consonant',
    height: 0.96,
    strokes: [
      [M(0, 0), L(0, 0.96)],
      [M(0, 0.34), C(-0.62, 0.24, -0.62, 0.68, 0, 0.58)],
      [M(0, 0.34), C(0.62, 0.24, 0.62, 0.68, 0, 0.58)],
    ],
  },
  Q: {
    char: 'Q',
    category: 'consonant',
    height: 0.98,
    strokes: [
      [
        M(0, 0),
        L(0, 0.16),
        C(-0.6, 0.16, -0.6, 0.78, 0, 0.8),
        L(0, 0.98),
      ],
      [M(-0.18, 0.56), Q(0.08, 0.58, 0.36, 0.54)],
    ],
  },
  R: {
    char: 'R',
    category: 'consonant',
    height: 0.96,
    strokes: [
      [M(0, 0), L(0, 0.96)],
      [M(0, 0.24), C(0.56, 0.12, 0.6, 0.58, 0.16, 0.66)],
    ],
  },
  S: {
    char: 'S',
    category: 'consonant',
    height: 1.1,
    strokes: [
      [M(0, 0), L(0, 1.1)],
      [
        M(0.36, 0.2),
        C(-0.48, 0.16, -0.48, 0.52, 0, 0.55),
        C(0.5, 0.58, 0.5, 0.94, -0.34, 0.9),
      ],
    ],
  },
  T: {
    char: 'T',
    category: 'consonant',
    height: 0.96,
    strokes: [
      [
        M(0, 0),
        L(0, 0.14),
        C(-0.56, 0.22, -0.56, 0.76, 0, 0.82),
        L(0, 0.96),
      ],
    ],
  },
  V: {
    char: 'V',
    category: 'consonant',
    height: 1.0,
    strokes: [
      [
        M(0, 0),
        L(0, 0.14),
        C(-0.58, 0.18, -0.58, 0.8, 0, 0.82),
        L(0, 1.0),
      ],
      [M(0, 0.34), C(0.46, 0.3, 0.46, 0.62, 0, 0.58)],
    ],
  },
  W: {
    char: 'W',
    category: 'consonant',
    height: 0.92,
    strokes: [
      [M(0, 0), L(0, 0.92)],
      [M(0, 0.2), Q(0.24, 0.44, 0.5, 0.46), Q(0.22, 0.48, 0, 0.72)],
    ],
  },
  X: {
    char: 'X',
    category: 'consonant',
    height: 0.98,
    strokes: [
      [
        M(0, 0),
        L(0, 0.12),
        C(-0.52, 0.16, -0.48, 0.62, 0, 0.66),
        Q(0.14, 0.76, 0, 0.98),
      ],
    ],
  },
  Y: {
    char: 'Y',
    category: 'consonant',
    height: 0.98,
    strokes: [
      [
        M(0, 0),
        L(0, 0.14),
        C(-0.58, 0.18, -0.58, 0.8, 0, 0.82),
        L(0, 0.98),
      ],
      [M(0, 0.5), Q(0.26, 0.52, 0.5, 0.46)],
    ],
  },
  Z: {
    char: 'Z',
    category: 'consonant',
    height: 1.04,
    strokes: [
      [
        M(0, 0),
        C(-0.04, 0.22, 0.52, 0.3, 0.46, 0.62),
        C(0.42, 0.84, 0.02, 0.78, 0, 0.92),
        L(0, 1.04),
      ],
    ],
  },

  // === DIGITS (0 - 9) in matching WillowScript stem-and-ring grammar ===
  '0': {
    char: '0',
    category: 'digit',
    height: 0.82,
    strokes: [[M(0, 0), L(0, 0.82)]],
    circles: [{ x: 0, y: 0.41, r: 0.22, filled: false }],
  },
  '1': {
    char: '1',
    category: 'digit',
    height: 0.72,
    strokes: [
      [M(0, 0), L(0, 0.72)],
      [M(-0.32, 0.36), L(0.32, 0.36)],
    ],
  },
  '2': {
    char: '2',
    category: 'digit',
    height: 0.8,
    strokes: [
      [M(0, 0), L(0, 0.8)],
      [M(-0.32, 0.28), L(0.32, 0.28)],
      [M(-0.32, 0.52), L(0.32, 0.52)],
    ],
  },
  '3': {
    char: '3',
    category: 'digit',
    height: 0.86,
    strokes: [
      [M(0, 0), L(0, 0.86)],
      [M(-0.3, 0.24), L(0.3, 0.24)],
      [M(-0.3, 0.43), L(0.3, 0.43)],
      [M(-0.3, 0.62), L(0.3, 0.62)],
    ],
  },
  '4': {
    char: '4',
    category: 'digit',
    height: 0.82,
    strokes: [
      [M(0, 0), L(0, 0.82)],
      [M(0, 0.26), L(0.38, 0.44), L(0, 0.62)],
    ],
    circles: [{ x: -0.34, y: 0.44, r: 0.09, filled: true }],
  },
  '5': {
    char: '5',
    category: 'digit',
    height: 0.82,
    strokes: [
      [M(0, 0), L(0, 0.82)],
      [M(-0.36, 0.41), L(0.36, 0.41)],
    ],
    circles: [
      { x: -0.36, y: 0.22, r: 0.09, filled: true },
      { x: 0.36, y: 0.6, r: 0.09, filled: true },
    ],
  },
  '6': {
    char: '6',
    category: 'digit',
    height: 0.86,
    strokes: [
      [M(0, 0), L(0, 0.86)],
      [M(0, 0.22), C(0.46, 0.22, 0.46, 0.64, 0, 0.64)],
    ],
    circles: [{ x: 0.24, y: 0.43, r: 0.08, filled: true }],
  },
  '7': {
    char: '7',
    category: 'digit',
    height: 0.86,
    strokes: [
      [M(0, 0), L(0, 0.86)],
      [M(-0.36, 0.28), Q(0, 0.5, 0.36, 0.28)],
      [M(-0.36, 0.56), Q(0, 0.78, 0.36, 0.56)],
    ],
  },
  '8': {
    char: '8',
    category: 'digit',
    height: 0.9,
    strokes: [[M(0, 0), L(0, 0.9)]],
    circles: [
      { x: -0.36, y: 0.3, r: 0.14, filled: false },
      { x: 0.36, y: 0.6, r: 0.14, filled: false },
    ],
  },
  '9': {
    char: '9',
    category: 'digit',
    height: 0.86,
    strokes: [
      [M(0, 0), L(0, 0.86)],
      [M(0, 0.22), C(-0.46, 0.22, -0.46, 0.64, 0, 0.64)],
    ],
    circles: [{ x: -0.24, y: 0.43, r: 0.08, filled: true }],
  },
};

export const WILLOW_VOWELS = ['A', 'E', 'I', 'O', 'U'];
export const WILLOW_CONSONANTS = [
  'B',
  'C',
  'D',
  'F',
  'G',
  'H',
  'J',
  'K',
  'L',
  'M',
  'N',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'V',
  'W',
  'X',
  'Y',
  'Z',
];
export const WILLOW_DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRand(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleWillowStroke(
  segments: WillowSegment[],
  offsetY: number,
  wiggleAmp: number,
  rand: () => number
): WillowPoint[] {
  const pts: WillowPoint[] = [];
  let cx = 0;
  let cy = offsetY;

  const jitter = (x: number, y: number, lockEnds: boolean): WillowPoint => {
    if (wiggleAmp <= 0 || lockEnds) return { x, y };
    return {
      x: x + (rand() - 0.5) * wiggleAmp,
      y: y + (rand() - 0.5) * wiggleAmp,
    };
  };

  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    const seg = segments[sIdx];
    const isFirst = sIdx === 0;
    const isLast = sIdx === segments.length - 1;

    if (seg.type === 'M') {
      cx = seg.x;
      cy = seg.y + offsetY;
      pts.push({ x: cx, y: cy });
    } else if (seg.type === 'L') {
      const tx = seg.x;
      const ty = seg.y + offsetY;
      const steps = Math.max(2, Math.ceil(Math.hypot(tx - cx, ty - cy) / 0.14));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const lock = (isFirst && i === 0) || (isLast && i === steps);
        pts.push(
          jitter(cx + (tx - cx) * t, cy + (ty - cy) * t, lock)
        );
      }
      cx = tx;
      cy = ty;
    } else if (seg.type === 'Q') {
      const qx = seg.cx;
      const qy = seg.cy + offsetY;
      const tx = seg.x;
      const ty = seg.y + offsetY;
      const steps = 10;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const mt = 1 - t;
        const px = mt * mt * cx + 2 * mt * t * qx + t * t * tx;
        const py = mt * mt * cy + 2 * mt * t * qy + t * t * ty;
        const lock = isLast && i === steps;
        pts.push(jitter(px, py, lock));
      }
      cx = tx;
      cy = ty;
    } else if (seg.type === 'C') {
      const x1 = seg.cx1;
      const y1 = seg.cy1 + offsetY;
      const x2 = seg.cx2;
      const y2 = seg.cy2 + offsetY;
      const tx = seg.x;
      const ty = seg.y + offsetY;
      const steps = 14;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const mt = 1 - t;
        const px =
          mt * mt * mt * cx +
          3 * mt * mt * t * x1 +
          3 * mt * t * t * x2 +
          t * t * t * tx;
        const py =
          mt * mt * mt * cy +
          3 * mt * mt * t * y1 +
          3 * mt * t * t * y2 +
          t * t * t * ty;
        const lock = isLast && i === steps;
        pts.push(jitter(px, py, lock));
      }
      cx = tx;
      cy = ty;
    }
  }

  return pts;
}

export function drawWillowWordToContext(
  ctx: CanvasRenderingContext2D,
  word: string,
  centerX: number,
  topY: number,
  unitSize: number,
  style: RuneStyle,
  color = '#222222'
): number {
  const chars = word
    .toUpperCase()
    .split('')
    .map((ch) => WILLOW_GLYPHS[ch])
    .filter((g): g is WillowGlyphDef => Boolean(g));

  if (chars.length === 0) return 0;

  const tailTop = 0.22;
  const tailBottom = 0.34;
  const bodyHeight = chars.reduce((sum, g) => sum + g.height, 0);
  const totalHeight = tailTop + bodyHeight + tailBottom;

  const strokeWidth = style.thin ? 0.085 : 0.13;
  const wiggleAmp = style.wiggling ? 0.032 : 0;
  const rand = seededRand(hashStr(word.toUpperCase()));

  ctx.save();
  ctx.translate(centerX, topY);
  ctx.scale(unitSize, unitSize);

  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = strokeWidth;
  ctx.lineCap = style.caps ? 'round' : 'butt';
  ctx.lineJoin = style.joints ? 'round' : 'miter';

  const drawSampledCurve = (pts: WillowPoint[], taperEnds: boolean) => {
    if (pts.length < 2) return;

    if (!style.brush) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.stroke();
      return;
    }

    // Subtle organic brush pressure variation along willow strokes
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const t = i / (pts.length - 1);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;

      let wFactor = 0.9 + 0.22 * Math.sin(t * Math.PI);
      if (taperEnds && t > 0.78) {
        wFactor *= 0.25 + 0.75 * ((1 - t) / 0.22);
      }
      const r = (strokeWidth * 0.56) * wFactor;

      ctx.beginPath();
      ctx.moveTo(a.x + nx * r, a.y + ny * r);
      ctx.lineTo(b.x + nx * r, b.y + ny * r);
      ctx.lineTo(b.x - nx * r, b.y - ny * r);
      ctx.lineTo(a.x - nx * r, a.y - ny * r);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.arc(a.x, a.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (style.caps) {
      const last = pts[pts.length - 1];
      const rEnd = taperEnds ? strokeWidth * 0.22 : strokeWidth * 0.5;
      ctx.beginPath();
      ctx.arc(last.x, last.y, rEnd, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // Top entry stem
  drawSampledCurve(
    [
      { x: 0, y: 0 },
      { x: 0, y: tailTop },
    ],
    false
  );

  // Connected letter glyphs top-to-bottom
  let cursorY = tailTop;
  for (const glyph of chars) {
    for (const stroke of glyph.strokes) {
      const sampled = sampleWillowStroke(stroke, cursorY, wiggleAmp, rand);
      drawSampledCurve(sampled, false);
    }

    if (glyph.circles) {
      for (const c of glyph.circles) {
        const jx = wiggleAmp > 0 ? (rand() - 0.5) * 0.04 : 0;
        const jy = wiggleAmp > 0 ? (rand() - 0.5) * 0.04 : 0;
        ctx.beginPath();
        ctx.arc(c.x + jx, c.y + cursorY + jy, c.r, 0, Math.PI * 2);
        if (c.filled) {
          ctx.fill();
        } else {
          ctx.lineWidth = strokeWidth * 0.88;
          ctx.stroke();
          ctx.lineWidth = strokeWidth;
        }
      }
    }

    cursorY += glyph.height;
  }

  // Bottom hanging stem tail (tapers cleanly in Brush mode like a willow tip)
  drawSampledCurve(
    [
      { x: 0, y: cursorY },
      { x: 0, y: cursorY + tailBottom * 0.5 },
      { x: 0, y: cursorY + tailBottom },
    ],
    true
  );

  ctx.restore();
  return totalHeight * unitSize;
}

export function measureWillowWordHeight(word: string, unitSize: number): number {
  const chars = word
    .toUpperCase()
    .split('')
    .map((ch) => WILLOW_GLYPHS[ch])
    .filter((g): g is WillowGlyphDef => Boolean(g));
  if (chars.length === 0) return unitSize;
  const body = chars.reduce((sum, g) => sum + g.height, 0);
  return (0.22 + body + 0.34) * unitSize;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function fmt(n: number): string {
  return Number(n.toFixed(2)).toString();
}

export function buildWillowWordSvg(
  word: string,
  centerX: number,
  topY: number,
  unitSize: number,
  style: RuneStyle,
  color = '#222222'
): { svg: string; height: number } {
  const chars = word
    .toUpperCase()
    .split('')
    .map((ch) => WILLOW_GLYPHS[ch])
    .filter((g): g is WillowGlyphDef => Boolean(g));

  if (chars.length === 0) return { svg: '', height: 0 };

  const tailTop = 0.22;
  const tailBottom = 0.34;
  const bodyHeight = chars.reduce((sum, g) => sum + g.height, 0);
  const totalHeight = tailTop + bodyHeight + tailBottom;

  const strokeWidth = style.thin ? 0.085 : 0.13;
  const wiggleAmp = style.wiggling ? 0.032 : 0;
  const rand = seededRand(hashStr(word.toUpperCase()));
  const cap = style.caps ? 'round' : 'butt';
  const join = style.joints ? 'round' : 'miter';

  const parts: string[] = [];

  const pushPolyline = (pts: WillowPoint[]) => {
    if (pts.length < 2) return;
    const d = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${fmt(p.x)} ${fmt(p.y)}`)
      .join(' ');
    parts.push(
      `<path d="${d}" fill="none" stroke="${color}" stroke-width="${fmt(strokeWidth)}" stroke-linecap="${cap}" stroke-linejoin="${join}" />`
    );
  };

  pushPolyline([
    { x: 0, y: 0 },
    { x: 0, y: tailTop },
  ]);

  let cursorY = tailTop;
  for (const glyph of chars) {
    for (const stroke of glyph.strokes) {
      pushPolyline(sampleWillowStroke(stroke, cursorY, wiggleAmp, rand));
    }
    if (glyph.circles) {
      for (const c of glyph.circles) {
        const jx = wiggleAmp > 0 ? (rand() - 0.5) * 0.04 : 0;
        const jy = wiggleAmp > 0 ? (rand() - 0.5) * 0.04 : 0;
        if (c.filled) {
          parts.push(
            `<circle cx="${fmt(c.x + jx)}" cy="${fmt(c.y + cursorY + jy)}" r="${fmt(c.r)}" fill="${color}" />`
          );
        } else {
          parts.push(
            `<circle cx="${fmt(c.x + jx)}" cy="${fmt(c.y + cursorY + jy)}" r="${fmt(c.r)}" fill="none" stroke="${color}" stroke-width="${fmt(strokeWidth * 0.88)}" />`
          );
        }
      }
    }
    cursorY += glyph.height;
  }

  pushPolyline([
    { x: 0, y: cursorY },
    { x: 0, y: cursorY + tailBottom },
  ]);

  return {
    svg: `<g transform="translate(${fmt(centerX)} ${fmt(topY)}) scale(${fmt(unitSize)})">\n      ${parts.join('\n      ')}\n    </g>`,
    height: totalHeight * unitSize,
  };
}

export interface WillowMessageExportOptions {
  showCaptions?: boolean;
  transparent?: boolean;
  filename?: string;
}

export function exportWillowMessagePng(
  text: string,
  style: RuneStyle,
  options: WillowMessageExportOptions = {}
): void {
  const {
    showCaptions = true,
    transparent = false,
    filename = 'willowscript-message.png',
  } = options;

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim().split(/\s+/).filter(Boolean))
    .filter((words) => words.length > 0);

  if (lines.length === 0) return;

  const unitSize = 44;
  const colWidth = 108;
  const captionH = showCaptions ? 34 : 0;
  const padX = 56;
  const padY = 52;
  const rowGap = 44;

  const maxCols = Math.max(...lines.map((w) => w.length));
  const rowHeights = lines.map((words) => {
    const maxVineH = Math.max(
      ...words.map((w) => measureWillowWordHeight(w, unitSize))
    );
    return captionH + maxVineH;
  });

  const width = Math.max(320, padX * 2 + maxCols * colWidth);
  const height =
    padY * 2 +
    rowHeights.reduce((a, b) => a + b, 0) +
    Math.max(0, lines.length - 1) * rowGap;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (!transparent) {
    ctx.fillStyle = '#cccac2';
    ctx.fillRect(0, 0, width, height);
  }

  ctx.font = '600 14px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  let cursorY = padY;
  lines.forEach((words, rowIdx) => {
    words.forEach((word, colIdx) => {
      const cx = padX + colIdx * colWidth + colWidth / 2;
      if (showCaptions) {
        ctx.fillStyle = '#222222';
        ctx.fillText(word.toUpperCase(), cx, cursorY);
      }
      drawWillowWordToContext(
        ctx,
        word,
        cx,
        cursorY + captionH,
        unitSize,
        style
      );
    });
    cursorY += rowHeights[rowIdx] + rowGap;
  });

  const url = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function exportWillowMessageSvg(
  text: string,
  style: RuneStyle,
  options: WillowMessageExportOptions = {}
): void {
  const {
    showCaptions = true,
    transparent = false,
    filename = 'willowscript-message.svg',
  } = options;

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim().split(/\s+/).filter(Boolean))
    .filter((words) => words.length > 0);

  if (lines.length === 0) return;

  const unitSize = 44;
  const colWidth = 108;
  const captionH = showCaptions ? 34 : 0;
  const padX = 56;
  const padY = 52;
  const rowGap = 44;

  const maxCols = Math.max(...lines.map((w) => w.length));
  const rowHeights = lines.map((words) => {
    const maxVineH = Math.max(
      ...words.map((w) => measureWillowWordHeight(w, unitSize))
    );
    return captionH + maxVineH;
  });

  const width = Math.max(320, padX * 2 + maxCols * colWidth);
  const height =
    padY * 2 +
    rowHeights.reduce((a, b) => a + b, 0) +
    Math.max(0, lines.length - 1) * rowGap;

  const bgRect = transparent
    ? ''
    : `  <rect width="${width}" height="${height}" fill="#cccac2" />\n`;

  const groups: string[] = [];
  let cursorY = padY;
  lines.forEach((words, rowIdx) => {
    words.forEach((word, colIdx) => {
      const cx = padX + colIdx * colWidth + colWidth / 2;
      const caption = showCaptions
        ? `    <text x="${cx}" y="${cursorY + 14}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="14" font-weight="600" fill="#222222">${escapeXml(word.toUpperCase())}</text>\n`
        : '';
      const built = buildWillowWordSvg(
        word,
        cx,
        cursorY + captionH,
        unitSize,
        style
      );
      groups.push(
        `  <g data-word="${escapeXml(word.toUpperCase())}">\n${caption}    ${built.svg}\n  </g>`
      );
    });
    cursorY += rowHeights[rowIdx] + rowGap;
  });

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
${bgRect}${groups.join('\n')}
</svg>
`;

  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportWillowAlphabetPng(
  style: RuneStyle,
  options: { title?: string; transparent?: boolean; filename?: string } = {}
): void {
  const {
    title = 'WillowScript',
    transparent = false,
    filename = 'willowscript-alphabet.png',
  } = options;

  const allChars = [...WILLOW_VOWELS, ...WILLOW_CONSONANTS, ...WILLOW_DIGITS];
  const cols = 9;
  const rows = Math.ceil(allChars.length / cols);

  const cellW = 104;
  const cellH = 136;
  const padX = 52;
  const headerH = title.trim() ? 46 : 0;
  const padY = 48;

  const canvas = document.createElement('canvas');
  canvas.width = padX * 2 + cols * cellW;
  canvas.height = padY * 2 + headerH + rows * cellH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (!transparent) {
    ctx.fillStyle = '#cccac2';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  if (title.trim()) {
    ctx.font = '600 20px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#222222';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(title.trim(), padX + 4, padY);
  }

  ctx.font = '600 18px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  allChars.forEach((ch, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cellX = padX + col * cellW;
    const cellY = padY + headerH + row * cellH;

    if (!transparent) {
      ctx.strokeStyle = 'rgba(34, 34, 34, 0.14)';
      ctx.lineWidth = 1;
      ctx.strokeRect(cellX + 4.5, cellY + 4.5, cellW - 9, cellH - 9);
    }

    const glyphH = measureWillowWordHeight(ch, 48);
    const topY = cellY + 12 + Math.max(0, (82 - glyphH) / 2);
    drawWillowWordToContext(ctx, ch, cellX + cellW / 2, topY, 48, style);

    ctx.fillStyle = '#222222';
    ctx.fillText(ch, cellX + cellW / 2, cellY + 104);
  });

  const url = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// === OpenType (.otf) Exporter for WillowScript ===
function signedArea2(pts: WillowPoint[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum;
}

function addOtfContour(
  path: opentype.Path,
  rawPoints: WillowPoint[],
  clockwise = false
): void {
  const pts: WillowPoint[] = [];
  for (const p of rawPoints) {
    const rx = Math.round(p.x);
    const ry = Math.round(p.y);
    const prev = pts[pts.length - 1];
    if (!prev || prev.x !== rx || prev.y !== ry) {
      pts.push({ x: rx, y: ry });
    }
  }
  if (pts.length >= 2) {
    const f = pts[0];
    const l = pts[pts.length - 1];
    if (f.x === l.x && f.y === l.y) pts.pop();
  }
  if (pts.length < 3) return;
  const area2 = signedArea2(pts);
  if (Math.abs(area2) < 2) return;
  const ordered = (clockwise ? area2 > 0 : area2 < 0)
    ? pts.slice().reverse()
    : pts;
  path.moveTo(ordered[0].x, ordered[0].y);
  for (let i = 1; i < ordered.length; i++) {
    path.lineTo(ordered[i].x, ordered[i].y);
  }
  path.close();
}

function otfCircle(cx: number, cy: number, r: number, segs = 12): WillowPoint[] {
  return Array.from({ length: segs }, (_, i) => {
    const a = (Math.PI * 2 * i) / segs;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  });
}

function buildWillowOtfGlyphPath(
  glyph: WillowGlyphDef,
  style: RuneStyle
): opentype.Path {
  const path = new opentype.Path();
  const scale = 500;
  const centerX = 320;
  const topY = 760;
  const strokeHalf = (style.thin ? 0.045 : 0.068) * scale;
  const rand = seededRand(hashStr(glyph.char));
  const wiggleAmp = style.wiggling ? 0.028 : 0;

  const toFont = (x: number, y: number): WillowPoint => ({
    x: centerX + x * scale,
    y: topY - y * scale,
  });

  const allStrokes: WillowPoint[][] = [
    [
      { x: 0, y: 0 },
      { x: 0, y: 0.16 },
    ],
    ...glyph.strokes.map((s) => sampleWillowStroke(s, 0.16, wiggleAmp, rand)),
    [
      { x: 0, y: 0.16 + glyph.height },
      { x: 0, y: 0.34 + glyph.height },
    ],
  ];

  for (const pts of allStrokes) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = toFont(pts[i].x, pts[i].y);
      const b = toFont(pts[i + 1].x, pts[i + 1].y);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * strokeHalf;
      const ny = (dx / len) * strokeHalf;
      addOtfContour(path, [
        { x: a.x + nx, y: a.y + ny },
        { x: b.x + nx, y: b.y + ny },
        { x: b.x - nx, y: b.y - ny },
        { x: a.x - nx, y: a.y - ny },
      ]);
      addOtfContour(path, otfCircle(a.x, a.y, strokeHalf, 10));
    }
    const last = toFont(pts[pts.length - 1].x, pts[pts.length - 1].y);
    addOtfContour(path, otfCircle(last.x, last.y, strokeHalf, 10));
  }

  if (glyph.circles) {
    for (const c of glyph.circles) {
      const center = toFont(c.x, c.y + 0.16);
      const rOuter = c.r * scale + (c.filled ? 0 : strokeHalf * 0.7);
      addOtfContour(path, otfCircle(center.x, center.y, rOuter, 14), false);
      if (!c.filled) {
        const rInner = Math.max(12, c.r * scale - strokeHalf * 0.7);
        addOtfContour(path, otfCircle(center.x, center.y, rInner, 14), true);
      }
    }
  }

  return path;
}

export function exportWillowFontOtf(
  style: RuneStyle,
  familyName = 'WillowScript'
): void {
  const safeFamily =
    familyName
      .replace(/[^\x20-\x7E]/g, '')
      .trim()
      .slice(0, 32) || 'WillowScript';

  const glyphs: opentype.Glyph[] = [
    new opentype.Glyph({
      name: '.notdef',
      unicode: 0,
      advanceWidth: 640,
      path: new opentype.Path(),
    }),
    new opentype.Glyph({
      name: 'space',
      unicode: 32,
      advanceWidth: 420,
      path: new opentype.Path(),
    }),
  ];

  for (const ch of [...WILLOW_VOWELS, ...WILLOW_CONSONANTS, ...WILLOW_DIGITS]) {
    const def = WILLOW_GLYPHS[ch];
    if (!def) continue;
    const path = buildWillowOtfGlyphPath(def, style);
    const code = ch.charCodeAt(0);
    glyphs.push(
      new opentype.Glyph({
        name: ch,
        unicode: code,
        advanceWidth: 640,
        path,
      })
    );
    if (ch >= 'A' && ch <= 'Z') {
      const lower = ch.toLowerCase();
      glyphs.push(
        new opentype.Glyph({
          name: lower,
          unicode: lower.charCodeAt(0),
          advanceWidth: 640,
          path: buildWillowOtfGlyphPath(def, style),
        })
      );
    }
  }

  const font = new opentype.Font({
    familyName: safeFamily,
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs,
  });

  const buffer = font.toArrayBuffer();
  const blob = new Blob([buffer], { type: 'font/otf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = slugifyFilename(safeFamily, 'otf');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
