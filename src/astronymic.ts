import * as opentype from 'opentype.js';
import { RuneStyle } from './runeStyle';
import { slugifyFilename } from './dictionary';

export type AstronymicShape =
  | 'line'
  | 'triangle-up'
  | 'triangle-down'
  | 'trapezoid'
  | 'double'
  | 'double-slash';

export interface AstronymicGlyphDef {
  char: string;
  category: 'vowel' | 'consonant';
  shape: AstronymicShape;
  topPips: number[];
  bottomPips: number[];
  innerPip?: boolean;
  note?: string;
}

export const ASTRONYMIC_VOWELS = ['A', 'E', 'I', 'O', 'U'];
export const ASTRONYMIC_CONSONANTS = [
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

export const ASTRONYMIC_GLYPHS: Record<string, AstronymicGlyphDef> = {
  // === VOWELS (Boxed top-left of reference chart) ===
  A: { char: 'A', category: 'vowel', shape: 'line', topPips: [], bottomPips: [] },
  E: { char: 'E', category: 'vowel', shape: 'line', topPips: [0.5], bottomPips: [] },
  I: {
    char: 'I',
    category: 'vowel',
    shape: 'line',
    topPips: [],
    bottomPips: [0.5],
    note: 'Shares single bottom star with J',
  },
  O: {
    char: 'O',
    category: 'vowel',
    shape: 'line',
    topPips: [0.33, 0.67],
    bottomPips: [],
  },
  U: {
    char: 'U',
    category: 'vowel',
    shape: 'line',
    topPips: [],
    bottomPips: [0.33, 0.67],
  },

  // === CONSONANTS (Exact transcription from reference chart) ===
  B: {
    char: 'B',
    category: 'consonant',
    shape: 'triangle-up',
    topPips: [],
    bottomPips: [],
  },
  C: {
    char: 'C',
    category: 'consonant',
    shape: 'triangle-down',
    topPips: [],
    bottomPips: [],
  },
  D: {
    char: 'D',
    category: 'consonant',
    shape: 'line',
    topPips: [0.28, 0.66],
    bottomPips: [0.46, 0.84],
  },
  F: {
    char: 'F',
    category: 'consonant',
    shape: 'line',
    topPips: [0.6, 0.78],
    bottomPips: [0.28],
  },
  G: {
    char: 'G',
    category: 'consonant',
    shape: 'line',
    topPips: [],
    bottomPips: [0.3, 0.5, 0.7],
  },
  H: {
    char: 'H',
    category: 'consonant',
    shape: 'trapezoid',
    topPips: [],
    bottomPips: [],
  },
  J: {
    char: 'J',
    category: 'consonant',
    shape: 'line',
    topPips: [],
    bottomPips: [0.5],
    note: 'Shares single bottom star with I',
  },
  K: {
    char: 'K',
    category: 'consonant',
    shape: 'line',
    topPips: [0.22, 0.78],
    bottomPips: [0.78],
  },
  L: {
    char: 'L',
    category: 'consonant',
    shape: 'line',
    topPips: [0.78],
    bottomPips: [0.22, 0.78],
  },
  M: {
    char: 'M',
    category: 'consonant',
    shape: 'line',
    topPips: [0.28, 0.72],
    bottomPips: [0.5],
  },
  N: {
    char: 'N',
    category: 'consonant',
    shape: 'line',
    topPips: [0.5],
    bottomPips: [0.28, 0.72],
  },
  P: {
    char: 'P',
    category: 'consonant',
    shape: 'triangle-up',
    topPips: [],
    bottomPips: [],
    innerPip: true,
  },
  Q: {
    char: 'Q',
    category: 'consonant',
    shape: 'triangle-down',
    topPips: [],
    bottomPips: [],
    innerPip: true,
  },
  R: {
    char: 'R',
    category: 'consonant',
    shape: 'line',
    topPips: [0.5],
    bottomPips: [0.5],
  },
  S: {
    char: 'S',
    category: 'consonant',
    shape: 'line',
    topPips: [0.25],
    bottomPips: [0.6, 0.78],
  },
  T: {
    char: 'T',
    category: 'consonant',
    shape: 'line',
    topPips: [0.32],
    bottomPips: [0.72],
  },
  V: {
    char: 'V',
    category: 'consonant',
    shape: 'double',
    topPips: [],
    bottomPips: [],
  },
  W: {
    char: 'W',
    category: 'consonant',
    shape: 'double-slash',
    topPips: [],
    bottomPips: [],
  },
  X: {
    char: 'X',
    category: 'consonant',
    shape: 'line',
    topPips: [0.38, 0.62],
    bottomPips: [0.28, 0.5, 0.72],
  },
  Y: {
    char: 'Y',
    category: 'consonant',
    shape: 'line',
    topPips: [0.22],
    bottomPips: [0.22, 0.78],
  },
  Z: {
    char: 'Z',
    category: 'consonant',
    shape: 'line',
    topPips: [0.3, 0.5, 0.7],
    bottomPips: [],
  },
};

export type ConstellationLayoutMode = 'branching' | 'chain' | 'linear';

export interface AstroNode {
  id: number;
  x: number;
  y: number;
  isRoot?: boolean;
}

export interface AstroEdge {
  index: number;
  char: string;
  glyph: AstronymicGlyphDef;
  from: number;
  to: number;
}

export interface ConstellationDiagram {
  word: string;
  nodes: AstroNode[];
  edges: AstroEdge[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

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

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Generates a decodable Astronymic constellation for a single word.
 * - No edge is ever strictly vertical (angles strictly within [-48°, +48°] or [132°, 228°]).
 * - Whenever 2 edges branch from the same star, the earlier letter is placed
 *   counter-clockwise of the later letter so reading proceeds strictly CLOCKWISE.
 */
export function buildConstellation(
  word: string,
  mode: ConstellationLayoutMode,
  seedOffset = 0
): ConstellationDiagram {
  const letters = word
    .toUpperCase()
    .split('')
    .filter((ch) => Boolean(ASTRONYMIC_GLYPHS[ch]));

  if (letters.length === 0) {
    return {
      word,
      nodes: [],
      edges: [],
      minX: 0,
      maxX: 1,
      minY: 0,
      maxY: 1,
    };
  }

  const rand = seededRand(hashStr(`${word.toUpperCase()}#${seedOffset}`));
  const nodes: AstroNode[] = [{ id: 0, x: 0, y: 0, isRoot: true }];
  const edges: AstroEdge[] = [];

  const addNode = (x: number, y: number): number => {
    const id = nodes.length;
    nodes.push({ id, x, y });
    return id;
  };

  if (mode === 'linear') {
    let curr = 0;
    for (let i = 0; i < letters.length; i++) {
      const next = addNode((i + 1) * 1.12, 0);
      edges.push({
        index: i,
        char: letters[i],
        glyph: ASTRONYMIC_GLYPHS[letters[i]],
        from: curr,
        to: next,
      });
      curr = next;
    }
  } else if (mode === 'chain') {
    let curr = 0;
    let sign = rand() < 0.5 ? -1 : 1;
    for (let i = 0; i < letters.length; i++) {
      const angleDeg = sign * (12 + rand() * 26);
      const len = 1.05 + rand() * 0.22;
      const fromNode = nodes[curr];
      const next = addNode(
        fromNode.x + Math.cos(degToRad(angleDeg)) * len,
        fromNode.y + Math.sin(degToRad(angleDeg)) * len
      );
      edges.push({
        index: i,
        char: letters[i],
        glyph: ASTRONYMIC_GLYPHS[letters[i]],
        from: curr,
        to: next,
      });
      curr = next;
      if (rand() < 0.72) sign *= -1;
    }
  } else {
    // Branching constellation with strict clockwise branching order!
    // Plan a clean spine + occasional 2-way clockwise forks (just like "shark" -> S-H-A-(R, K))
    let curr = 0;
    let i = 0;
    let driftSign = rand() < 0.5 ? -1 : 1;

    while (i < letters.length) {
      const remaining = letters.length - i;
      const fromNode = nodes[curr];

      // Create a clockwise 2-way branch when >= 2 letters remain and after at least 1 stem edge
      const shouldBranch =
        remaining >= 2 &&
        (remaining === 2
          ? i >= 1 && rand() < 0.72
          : i >= 1 && rand() < 0.45);

      if (shouldBranch) {
        // Branch 1 (upper-right, smaller angle -> read FIRST clockwise)
        // Branch 2 (lower-right, larger angle -> read SECOND clockwise)
        const upperDeg = -(22 + rand() * 24);
        const lowerDeg = 20 + rand() * 24;
        const len1 = 1.04 + rand() * 0.22;
        const len2 = 1.08 + rand() * 0.24;

        const n1 = addNode(
          fromNode.x + Math.cos(degToRad(upperDeg)) * len1,
          fromNode.y + Math.sin(degToRad(upperDeg)) * len1
        );
        const n2 = addNode(
          fromNode.x + Math.cos(degToRad(lowerDeg)) * len2,
          fromNode.y + Math.sin(degToRad(lowerDeg)) * len2
        );

        edges.push({
          index: i,
          char: letters[i],
          glyph: ASTRONYMIC_GLYPHS[letters[i]],
          from: curr,
          to: n1,
        });
        edges.push({
          index: i + 1,
          char: letters[i + 1],
          glyph: ASTRONYMIC_GLYPHS[letters[i + 1]],
          from: curr,
          to: n2,
        });

        i += 2;
        // Continue from the second (clockwise-last) branch so reading order stays unambiguous!
        curr = n2;
        driftSign = -1;
      } else {
        const angleDeg = driftSign * (10 + rand() * 26);
        const len = 1.04 + rand() * 0.22;
        const next = addNode(
          fromNode.x + Math.cos(degToRad(angleDeg)) * len,
          fromNode.y + Math.sin(degToRad(angleDeg)) * len
        );
        edges.push({
          index: i,
          char: letters[i],
          glyph: ASTRONYMIC_GLYPHS[letters[i]],
          from: curr,
          to: next,
        });
        curr = next;
        i += 1;
        if (rand() < 0.65) driftSign *= -1;
      }
    }
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    if (n.x < minX) minX = n.x;
    if (n.x > maxX) maxX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.y > maxY) maxY = n.y;
  }

  // Extra padding for B/C/H/P/Q peaks and top/bottom pips
  const padX = 0.42;
  const padY = 0.56;
  return {
    word,
    nodes,
    edges,
    minX: minX - padX,
    maxX: maxX + padX,
    minY: minY - padY,
    maxY: maxY + padY,
  };
}

/**
 * Draws Astronymic's signature concave 4-pointed hollow diamond star.
 */
function drawFourPointStarCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  lineWidth: number,
  color: string,
  filled = false
): void {
  const innerR = outerR * 0.34;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerR);
  ctx.quadraticCurveTo(cx + innerR * 0.6, cy - innerR * 0.6, cx + outerR, cy);
  ctx.quadraticCurveTo(cx + innerR * 0.6, cy + innerR * 0.6, cx, cy + outerR);
  ctx.quadraticCurveTo(cx - innerR * 0.6, cy + innerR * 0.6, cx - outerR, cy);
  ctx.quadraticCurveTo(cx - innerR * 0.6, cy - innerR * 0.6, cx, cy - outerR);
  ctx.closePath();

  if (filled) {
    ctx.fillStyle = color;
    ctx.fill();
  } else {
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function drawWiggledLineCanvas(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  wiggle: number,
  rand: () => number
): void {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  if (wiggle > 0) {
    const mx = (x1 + x2) / 2 + (rand() - 0.5) * wiggle;
    const my = (y1 + y2) / 2 + (rand() - 0.5) * wiggle;
    ctx.quadraticCurveTo(mx, my, x2, y2);
  } else {
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();
}

export interface DrawAstroEdgeOptions {
  unitSize: number;
  style: RuneStyle;
  color?: string;
  showLabel?: string;
  showOrder?: number;
}

/**
 * Draws a single Astronymic letter edge between two anchor star coordinates (x1, y1) and (x2, y2).
 * Does NOT draw the endpoint anchor stars themselves (the caller draws each unique node once).
 */
export function drawAstronymicEdgeCanvas(
  ctx: CanvasRenderingContext2D,
  glyph: AstronymicGlyphDef,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  options: DrawAstroEdgeOptions
): void {
  const { unitSize, style, color = '#222222', showLabel, showOrder } = options;

  // Always orient basis left-to-right so eUp strictly points toward top of page (eUp.y < 0)
  const flipped = x2 < x1;
  const ax = flipped ? x2 : x1;
  const ay = flipped ? y2 : y1;
  const bx = flipped ? x1 : x2;
  const by = flipped ? y1 : y2;

  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;

  // Upward unit normal: since ux > 0, (uy, -ux) always has y = -ux < 0 (UP)
  const upX = uy;
  const upY = -ux;

  const lineW = (style.thin ? 0.022 : 0.036) * unitSize;
  const starGap = 0.13 * unitSize;
  const pipR = (style.thin ? 0.052 : 0.062) * unitSize;
  const pipOffset = 0.13 * unitSize;
  const wiggle = style.wiggling ? 0.028 * unitSize : 0;
  const rand = seededRand(hashStr(`${glyph.char}:${Math.round(ax)}:${Math.round(ay)}`));

  const pt = (t: number, upUnits: number) => ({
    x: ax + ux * (t * len) + upX * (upUnits * unitSize),
    y: ay + uy * (t * len) + upY * (upUnits * unitSize),
  });

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineW;
  ctx.lineCap = style.caps ? 'round' : 'butt';
  ctx.lineJoin = style.joints ? 'round' : 'miter';

  const sx1 = ax + ux * starGap;
  const sy1 = ay + uy * starGap;
  const sx2 = bx - ux * starGap;
  const sy2 = by - uy * starGap;

  if (glyph.shape === 'double') {
    const sep = 0.034 * unitSize;
    drawWiggledLineCanvas(
      ctx,
      sx1 + upX * sep,
      sy1 + upY * sep,
      sx2 + upX * sep,
      sy2 + upY * sep,
      wiggle,
      rand
    );
    drawWiggledLineCanvas(
      ctx,
      sx1 - upX * sep,
      sy1 - upY * sep,
      sx2 - upX * sep,
      sy2 - upY * sep,
      wiggle,
      rand
    );
  } else {
    // Primary base line
    drawWiggledLineCanvas(ctx, sx1, sy1, sx2, sy2, wiggle, rand);
  }

  if (glyph.shape === 'double-slash') {
    // Two diagonal ticks // across the midpoint (letter W)
    const tickH = 0.1 * unitSize;
    const tickLean = 0.045 * unitSize;
    for (const offset of [-0.045, 0.045]) {
      const c = pt(0.5 + offset, 0);
      drawWiggledLineCanvas(
        ctx,
        c.x - ux * tickLean - upX * tickH,
        c.y - uy * tickLean - upY * tickH,
        c.x + ux * tickLean + upX * tickH,
        c.y + uy * tickLean + upY * tickH,
        wiggle * 0.4,
        rand
      );
    }
  } else if (glyph.shape === 'triangle-up' || glyph.shape === 'triangle-down') {
    const dir = glyph.shape === 'triangle-up' ? 1 : -1;
    const peak = pt(0.5, dir * 0.28);

    // Draw slanted triangle legs stopping short of anchor stars and peak star
    const drawLeg = (pStart: { x: number; y: number }, pEnd: { x: number; y: number }) => {
      const ldx = pEnd.x - pStart.x;
      const ldy = pEnd.y - pStart.y;
      const llen = Math.hypot(ldx, ldy) || 1;
      const lux = ldx / llen;
      const luy = ldy / llen;
      drawWiggledLineCanvas(
        ctx,
        pStart.x + lux * starGap,
        pStart.y + luy * starGap,
        pEnd.x - lux * (starGap * 0.85),
        pEnd.y - luy * (starGap * 0.85),
        wiggle,
        rand
      );
    };

    drawLeg({ x: ax, y: ay }, peak);
    drawLeg({ x: bx, y: by }, peak);
    drawFourPointStarCanvas(ctx, peak.x, peak.y, 0.085 * unitSize, lineW * 0.9, color, style.brush);

    if (glyph.innerPip) {
      const inner = pt(0.5, dir * 0.13);
      drawFourPointStarCanvas(ctx, inner.x, inner.y, pipR, lineW * 0.85, color, style.brush);
    }
  } else if (glyph.shape === 'trapezoid') {
    // H: raised flat top with 2 intermediate stars
    const pL = pt(0.28, 0.27);
    const pR = pt(0.72, 0.27);

    const drawLeg = (pStart: { x: number; y: number }, pEnd: { x: number; y: number }) => {
      const ldx = pEnd.x - pStart.x;
      const ldy = pEnd.y - pStart.y;
      const llen = Math.hypot(ldx, ldy) || 1;
      const lux = ldx / llen;
      const luy = ldy / llen;
      drawWiggledLineCanvas(
        ctx,
        pStart.x + lux * (starGap * 0.9),
        pStart.y + luy * (starGap * 0.9),
        pEnd.x - lux * (starGap * 0.9),
        pEnd.y - luy * (starGap * 0.9),
        wiggle,
        rand
      );
    };

    drawLeg({ x: ax, y: ay }, pL);
    drawLeg(pL, pR);
    drawLeg(pR, { x: bx, y: by });

    drawFourPointStarCanvas(ctx, pL.x, pL.y, 0.075 * unitSize, lineW * 0.9, color, style.brush);
    drawFourPointStarCanvas(ctx, pR.x, pR.y, 0.075 * unitSize, lineW * 0.9, color, style.brush);
  }

  // Top pip stars (strictly upward normal)
  for (const t of glyph.topPips) {
    const p = pt(t, pipOffset / unitSize);
    drawFourPointStarCanvas(ctx, p.x, p.y, pipR, lineW * 0.85, color, style.brush);
  }

  // Bottom pip stars (strictly downward normal)
  for (const t of glyph.bottomPips) {
    const p = pt(t, -pipOffset / unitSize);
    drawFourPointStarCanvas(ctx, p.x, p.y, pipR, lineW * 0.85, color, style.brush);
  }

  // Optional reading label / order hint
  if (showLabel || showOrder !== undefined) {
    const labelPos = pt(0.5, glyph.shape === 'triangle-down' ? 0.22 : -0.32);
    ctx.font = `600 ${Math.max(10, Math.round(unitSize * 0.14))}px "IBM Plex Mono", monospace`;
    ctx.fillStyle = 'rgba(34, 34, 34, 0.55)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text =
      showOrder !== undefined && showLabel
        ? `${showOrder}.${showLabel}`
        : showLabel ?? String(showOrder);
    ctx.fillText(text, labelPos.x, labelPos.y);
  }

  ctx.restore();
}

export function drawConstellationCanvas(
  ctx: CanvasRenderingContext2D,
  diagram: ConstellationDiagram,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  style: RuneStyle,
  options: {
    showOrder?: boolean;
    highlightStart?: boolean;
    color?: string;
  } = {}
): void {
  if (diagram.nodes.length === 0) return;

  const { showOrder = false, highlightStart = false, color = '#222222' } =
    options;

  const spanX = Math.max(0.5, diagram.maxX - diagram.minX);
  const spanY = Math.max(0.5, diagram.maxY - diagram.minY);
  const unitSize = Math.min(boxW / spanX, boxH / spanY);

  const usedW = spanX * unitSize;
  const usedH = spanY * unitSize;
  const ox = boxX + (boxW - usedW) / 2 - diagram.minX * unitSize;
  const oy = boxY + (boxH - usedH) / 2 - diagram.minY * unitSize;

  const mapNode = (n: AstroNode) => ({
    x: ox + n.x * unitSize,
    y: oy + n.y * unitSize,
  });

  // Draw all letter edges first
  for (const edge of diagram.edges) {
    const p1 = mapNode(diagram.nodes[edge.from]);
    const p2 = mapNode(diagram.nodes[edge.to]);
    drawAstronymicEdgeCanvas(ctx, edge.glyph, p1.x, p1.y, p2.x, p2.y, {
      unitSize,
      style,
      color,
      showLabel: showOrder ? edge.char : undefined,
      showOrder: showOrder ? edge.index + 1 : undefined,
    });
  }

  // Draw anchor stars at every constellation node
  const starR = (style.thin ? 0.088 : 0.1) * unitSize;
  const lineW = (style.thin ? 0.022 : 0.036) * unitSize;
  for (const node of diagram.nodes) {
    const p = mapNode(node);
    const isRoot = highlightStart && node.isRoot;
    drawFourPointStarCanvas(
      ctx,
      p.x,
      p.y,
      isRoot ? starR * 1.25 : starR,
      lineW,
      color,
      isRoot || style.brush
    );
  }
}

export function drawSingleAstronymicGlyphCanvas(
  ctx: CanvasRenderingContext2D,
  glyph: AstronymicGlyphDef,
  width: number,
  height: number,
  style: RuneStyle,
  color = '#222222'
): void {
  const unitSize = Math.min(width / 1.38, height / 0.85);
  const halfLen = unitSize * 0.5;
  const cy = height / 2;
  const x1 = width / 2 - halfLen;
  const x2 = width / 2 + halfLen;
  const starR = (style.thin ? 0.095 : 0.105) * unitSize;
  const lineW = (style.thin ? 0.024 : 0.038) * unitSize;

  drawAstronymicEdgeCanvas(ctx, glyph, x1, cy, x2, cy, {
    unitSize,
    style,
    color,
  });
  drawFourPointStarCanvas(ctx, x1, cy, starR, lineW, color, style.brush);
  drawFourPointStarCanvas(ctx, x2, cy, starR, lineW, color, style.brush);
}

// === SVG & PNG Exports ===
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

function starSvgPath(cx: number, cy: number, outerR: number): string {
  const innerR = outerR * 0.34;
  return [
    `M${fmt(cx)} ${fmt(cy - outerR)}`,
    `Q${fmt(cx + innerR * 0.6)} ${fmt(cy - innerR * 0.6)} ${fmt(cx + outerR)} ${fmt(cy)}`,
    `Q${fmt(cx + innerR * 0.6)} ${fmt(cy + innerR * 0.6)} ${fmt(cx)} ${fmt(cy + outerR)}`,
    `Q${fmt(cx - innerR * 0.6)} ${fmt(cy + innerR * 0.6)} ${fmt(cx - outerR)} ${fmt(cy)}`,
    `Q${fmt(cx - innerR * 0.6)} ${fmt(cy - innerR * 0.6)} ${fmt(cx)} ${fmt(cy - outerR)}Z`,
  ].join(' ');
}

function buildConstellationSvgGroup(
  diagram: ConstellationDiagram,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  style: RuneStyle,
  options: { showOrder?: boolean; highlightStart?: boolean; color?: string } = {}
): string {
  if (diagram.nodes.length === 0) return '';
  const { showOrder = false, highlightStart = false, color = '#222222' } =
    options;

  const spanX = Math.max(0.5, diagram.maxX - diagram.minX);
  const spanY = Math.max(0.5, diagram.maxY - diagram.minY);
  const unitSize = Math.min(boxW / spanX, boxH / spanY);
  const usedW = spanX * unitSize;
  const usedH = spanY * unitSize;
  const ox = boxX + (boxW - usedW) / 2 - diagram.minX * unitSize;
  const oy = boxY + (boxH - usedH) / 2 - diagram.minY * unitSize;

  const lineW = (style.thin ? 0.022 : 0.036) * unitSize;
  const starGap = 0.13 * unitSize;
  const pipR = (style.thin ? 0.052 : 0.062) * unitSize;
  const pipOffset = 0.13 * unitSize;
  const starR = (style.thin ? 0.088 : 0.1) * unitSize;
  const cap = style.caps ? 'round' : 'butt';

  const parts: string[] = [];

  const pushStar = (cx: number, cy: number, r: number, filled: boolean) => {
    const d = starSvgPath(cx, cy, r);
    if (filled) {
      parts.push(`<path d="${d}" fill="${color}" />`);
    } else {
      parts.push(
        `<path d="${d}" fill="none" stroke="${color}" stroke-width="${fmt(lineW * 0.9)}" />`
      );
    }
  };

  const pushLine = (x1: number, y1: number, x2: number, y2: number) => {
    parts.push(
      `<line x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" stroke="${color}" stroke-width="${fmt(lineW)}" stroke-linecap="${cap}" />`
    );
  };

  for (const edge of diagram.edges) {
    const n1 = diagram.nodes[edge.from];
    const n2 = diagram.nodes[edge.to];
    const x1 = ox + n1.x * unitSize;
    const y1 = oy + n1.y * unitSize;
    const x2 = ox + n2.x * unitSize;
    const y2 = oy + n2.y * unitSize;

    const flipped = x2 < x1;
    const ax = flipped ? x2 : x1;
    const ay = flipped ? y2 : y1;
    const bx = flipped ? x1 : x2;
    const by = flipped ? y1 : y2;

    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const upX = uy;
    const upY = -ux;

    const pt = (t: number, upUnits: number) => ({
      x: ax + ux * (t * len) + upX * (upUnits * unitSize),
      y: ay + uy * (t * len) + upY * (upUnits * unitSize),
    });

    const sx1 = ax + ux * starGap;
    const sy1 = ay + uy * starGap;
    const sx2 = bx - ux * starGap;
    const sy2 = by - uy * starGap;

    const g = edge.glyph;
    if (g.shape === 'double') {
      const sep = 0.034 * unitSize;
      pushLine(sx1 + upX * sep, sy1 + upY * sep, sx2 + upX * sep, sy2 + upY * sep);
      pushLine(sx1 - upX * sep, sy1 - upY * sep, sx2 - upX * sep, sy2 - upY * sep);
    } else {
      pushLine(sx1, sy1, sx2, sy2);
    }

    if (g.shape === 'double-slash') {
      const tickH = 0.1 * unitSize;
      const tickLean = 0.045 * unitSize;
      for (const offset of [-0.045, 0.045]) {
        const c = pt(0.5 + offset, 0);
        pushLine(
          c.x - ux * tickLean - upX * tickH,
          c.y - uy * tickLean - upY * tickH,
          c.x + ux * tickLean + upX * tickH,
          c.y + uy * tickLean + upY * tickH
        );
      }
    } else if (g.shape === 'triangle-up' || g.shape === 'triangle-down') {
      const dir = g.shape === 'triangle-up' ? 1 : -1;
      const peak = pt(0.5, dir * 0.28);
      const leg = (pA: { x: number; y: number }, pB: { x: number; y: number }) => {
        const ldx = pB.x - pA.x;
        const ldy = pB.y - pA.y;
        const llen = Math.hypot(ldx, ldy) || 1;
        pushLine(
          pA.x + (ldx / llen) * starGap,
          pA.y + (ldy / llen) * starGap,
          pB.x - (ldx / llen) * (starGap * 0.85),
          pB.y - (ldy / llen) * (starGap * 0.85)
        );
      };
      leg({ x: ax, y: ay }, peak);
      leg({ x: bx, y: by }, peak);
      pushStar(peak.x, peak.y, 0.085 * unitSize, style.brush);
      if (g.innerPip) {
        const inner = pt(0.5, dir * 0.13);
        pushStar(inner.x, inner.y, pipR, style.brush);
      }
    } else if (g.shape === 'trapezoid') {
      const pL = pt(0.28, 0.27);
      const pR = pt(0.72, 0.27);
      const leg = (pA: { x: number; y: number }, pB: { x: number; y: number }) => {
        const ldx = pB.x - pA.x;
        const ldy = pB.y - pA.y;
        const llen = Math.hypot(ldx, ldy) || 1;
        pushLine(
          pA.x + (ldx / llen) * (starGap * 0.9),
          pA.y + (ldy / llen) * (starGap * 0.9),
          pB.x - (ldx / llen) * (starGap * 0.9),
          pB.y - (ldy / llen) * (starGap * 0.9)
        );
      };
      leg({ x: ax, y: ay }, pL);
      leg(pL, pR);
      leg(pR, { x: bx, y: by });
      pushStar(pL.x, pL.y, 0.075 * unitSize, style.brush);
      pushStar(pR.x, pR.y, 0.075 * unitSize, style.brush);
    }

    for (const t of g.topPips) {
      const p = pt(t, pipOffset / unitSize);
      pushStar(p.x, p.y, pipR, style.brush);
    }
    for (const t of g.bottomPips) {
      const p = pt(t, -pipOffset / unitSize);
      pushStar(p.x, p.y, pipR, style.brush);
    }

    if (showOrder) {
      const labelPos = pt(0.5, g.shape === 'triangle-down' ? 0.22 : -0.32);
      parts.push(
        `<text x="${fmt(labelPos.x)}" y="${fmt(labelPos.y)}" text-anchor="middle" dominant-baseline="central" font-family="IBM Plex Mono, monospace" font-size="${Math.max(10, Math.round(unitSize * 0.14))}" font-weight="600" fill="${color}" fill-opacity="0.55">${edge.index + 1}.${escapeXml(edge.char)}</text>`
      );
    }
  }

  for (const node of diagram.nodes) {
    const px = ox + node.x * unitSize;
    const py = oy + node.y * unitSize;
    const isRoot = highlightStart && node.isRoot;
    pushStar(px, py, isRoot ? starR * 1.25 : starR, isRoot || style.brush);
  }

  return `<g data-word="${escapeXml(diagram.word.toUpperCase())}">\n    ${parts.join('\n    ')}\n  </g>`;
}

export interface AstroHandoutOptions {
  showCaptions?: boolean;
  showOrder?: boolean;
  highlightStart?: boolean;
  transparent?: boolean;
  filename?: string;
}

export function exportAstronymicHandoutPng(
  diagrams: ConstellationDiagram[],
  style: RuneStyle,
  options: AstroHandoutOptions = {}
): void {
  if (diagrams.length === 0) return;
  const {
    showCaptions = true,
    showOrder = false,
    highlightStart = false,
    transparent = false,
    filename = 'astronymic-constellation.png',
  } = options;

  const cols = diagrams.length === 1 ? 1 : 2;
  const rows = Math.ceil(diagrams.length / cols);
  const cardW = diagrams.length === 1 ? 680 : 460;
  const cardH = diagrams.length === 1 ? 420 : 320;
  const pad = 44;
  const gap = 28;

  const width = pad * 2 + cols * cardW + (cols - 1) * gap;
  const height = pad * 2 + rows * cardH + (rows - 1) * gap;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (!transparent) {
    ctx.fillStyle = '#cccac2';
    ctx.fillRect(0, 0, width, height);
  }

  diagrams.forEach((diagram, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = pad + col * (cardW + gap);
    const y = pad + row * (cardH + gap);

    if (!transparent && diagrams.length > 1) {
      ctx.strokeStyle = 'rgba(34, 34, 34, 0.14)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, cardW - 1, cardH - 1);
    }

    const topPad = showCaptions ? 34 : 16;
    if (showCaptions) {
      ctx.font = '600 15px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#222222';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(diagram.word.toUpperCase(), x + cardW / 2, y + 12);
    }

    drawConstellationCanvas(
      ctx,
      diagram,
      x + 20,
      y + topPad,
      cardW - 40,
      cardH - topPad - 20,
      style,
      { showOrder, highlightStart }
    );
  });

  const url = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function exportAstronymicHandoutSvg(
  diagrams: ConstellationDiagram[],
  style: RuneStyle,
  options: AstroHandoutOptions = {}
): void {
  if (diagrams.length === 0) return;
  const {
    showCaptions = true,
    showOrder = false,
    highlightStart = false,
    transparent = false,
    filename = 'astronymic-constellation.svg',
  } = options;

  const cols = diagrams.length === 1 ? 1 : 2;
  const rows = Math.ceil(diagrams.length / cols);
  const cardW = diagrams.length === 1 ? 680 : 460;
  const cardH = diagrams.length === 1 ? 420 : 320;
  const pad = 44;
  const gap = 28;

  const width = pad * 2 + cols * cardW + (cols - 1) * gap;
  const height = pad * 2 + rows * cardH + (rows - 1) * gap;

  const bgRect = transparent
    ? ''
    : `  <rect width="${width}" height="${height}" fill="#cccac2" />\n`;

  const groups = diagrams.map((diagram, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = pad + col * (cardW + gap);
    const y = pad + row * (cardH + gap);
    const topPad = showCaptions ? 34 : 16;

    const caption = showCaptions
      ? `  <text x="${x + cardW / 2}" y="${y + 24}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="15" font-weight="600" fill="#222222">${escapeXml(diagram.word.toUpperCase())}</text>\n`
      : '';
    const body = buildConstellationSvgGroup(
      diagram,
      x + 20,
      y + topPad,
      cardW - 40,
      cardH - topPad - 20,
      style,
      { showOrder, highlightStart }
    );
    return `${caption}  ${body}`;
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

export function exportAstronymicAlphabetPng(
  style: RuneStyle,
  options: { title?: string; transparent?: boolean; filename?: string } = {}
): void {
  const {
    title = 'Astronymic',
    transparent = false,
    filename = 'astronymic-alphabet.png',
  } = options;

  const allChars = [...ASTRONYMIC_VOWELS, ...ASTRONYMIC_CONSONANTS];
  const cols = 4;
  const rows = Math.ceil(allChars.length / cols);

  const cellW = 210;
  const cellH = 104;
  const padX = 48;
  const headerH = title.trim() ? 46 : 0;
  const padY = 44;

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

    ctx.font = '600 18px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#222222';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(ch, cellX + 18, cellY + cellH / 2);

    ctx.save();
    ctx.translate(cellX + 46, cellY + 12);
    drawSingleAstronymicGlyphCanvas(
      ctx,
      ASTRONYMIC_GLYPHS[ch],
      cellW - 60,
      cellH - 24,
      style
    );
    ctx.restore();
  });

  const url = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// === OpenType (.otf) Exporter for Astronymic ===
interface Pt2 {
  x: number;
  y: number;
}

function area2(pts: Pt2[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s;
}

function addOtfPoly(path: opentype.Path, raw: Pt2[], cw = false): void {
  const pts = raw.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  if (pts.length < 3) return;
  const a2 = area2(pts);
  if (Math.abs(a2) < 2) return;
  const ord = (cw ? a2 > 0 : a2 < 0) ? pts.slice().reverse() : pts;
  path.moveTo(ord[0].x, ord[0].y);
  for (let i = 1; i < ord.length; i++) path.lineTo(ord[i].x, ord[i].y);
  path.close();
}

function addOtfSegment(
  path: opentype.Path,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  halfW: number
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * halfW;
  const ny = (dx / len) * halfW;
  addOtfPoly(path, [
    { x: x1 + nx, y: y1 + ny },
    { x: x2 + nx, y: y2 + ny },
    { x: x2 - nx, y: y2 - ny },
    { x: x1 - nx, y: y1 - ny },
  ]);
}

function addOtfDiamondStar(
  path: opentype.Path,
  cx: number,
  cy: number,
  r: number
): void {
  const ir = r * 0.36;
  addOtfPoly(path, [
    { x: cx, y: cy + r },
    { x: cx + ir, y: cy + ir },
    { x: cx + r, y: cy },
    { x: cx + ir, y: cy - ir },
    { x: cx, y: cy - r },
    { x: cx - ir, y: cy - ir },
    { x: cx - r, y: cy },
    { x: cx - ir, y: cy + ir },
  ]);
}

function buildAstroOtfPath(
  glyph: AstronymicGlyphDef,
  style: RuneStyle
): opentype.Path {
  const path = new opentype.Path();
  const x1 = 110;
  const x2 = 790;
  const cy = 380;
  const len = x2 - x1;
  const halfW = style.thin ? 12 : 18;
  const gap = 82;
  const pipR = 38;
  const pipY = 95;

  if (glyph.shape === 'double') {
    addOtfSegment(path, x1 + gap, cy + 22, x2 - gap, cy + 22, halfW);
    addOtfSegment(path, x1 + gap, cy - 22, x2 - gap, cy - 22, halfW);
  } else {
    addOtfSegment(path, x1 + gap, cy, x2 - gap, cy, halfW);
  }

  if (glyph.shape === 'double-slash') {
    for (const dx of [-28, 28]) {
      addOtfSegment(
        path,
        450 + dx - 28,
        cy - 68,
        450 + dx + 28,
        cy + 68,
        halfW
      );
    }
  } else if (glyph.shape === 'triangle-up' || glyph.shape === 'triangle-down') {
    const dir = glyph.shape === 'triangle-up' ? 1 : -1;
    const py = cy + dir * 210;
    addOtfSegment(path, x1 + gap, cy + dir * 32, 450 - 52, py - dir * 28, halfW);
    addOtfSegment(path, x2 - gap, cy + dir * 32, 450 + 52, py - dir * 28, halfW);
    addOtfDiamondStar(path, 450, py, 56);
    if (glyph.innerPip) {
      addOtfDiamondStar(path, 450, cy + dir * 100, pipR);
    }
  } else if (glyph.shape === 'trapezoid') {
    const lx = x1 + len * 0.28;
    const rx = x1 + len * 0.72;
    const ty = cy + 200;
    addOtfSegment(path, x1 + 60, cy + 56, lx - 48, ty - 48, halfW);
    addOtfSegment(path, lx + 56, ty, rx - 56, ty, halfW);
    addOtfSegment(path, rx + 48, ty - 48, x2 - 60, cy + 56, halfW);
    addOtfDiamondStar(path, lx, ty, 52);
    addOtfDiamondStar(path, rx, ty, 52);
  }

  for (const t of glyph.topPips) {
    addOtfDiamondStar(path, x1 + t * len, cy + pipY, pipR);
  }
  for (const t of glyph.bottomPips) {
    addOtfDiamondStar(path, x1 + t * len, cy - pipY, pipR);
  }

  addOtfDiamondStar(path, x1, cy, 64);
  addOtfDiamondStar(path, x2, cy, 64);

  return path;
}

export function exportAstronymicFontOtf(
  style: RuneStyle,
  familyName = 'Astronymic'
): void {
  const safeFamily =
    familyName
      .replace(/[^\x20-\x7E]/g, '')
      .trim()
      .slice(0, 32) || 'Astronymic';

  const glyphs: opentype.Glyph[] = [
    new opentype.Glyph({
      name: '.notdef',
      unicode: 0,
      advanceWidth: 900,
      path: new opentype.Path(),
    }),
    new opentype.Glyph({
      name: 'space',
      unicode: 32,
      advanceWidth: 460,
      path: new opentype.Path(),
    }),
  ];

  for (const ch of [...ASTRONYMIC_VOWELS, ...ASTRONYMIC_CONSONANTS]) {
    const def = ASTRONYMIC_GLYPHS[ch];
    if (!def) continue;
    glyphs.push(
      new opentype.Glyph({
        name: ch,
        unicode: ch.charCodeAt(0),
        advanceWidth: 900,
        path: buildAstroOtfPath(def, style),
      })
    );
    const lower = ch.toLowerCase();
    glyphs.push(
      new opentype.Glyph({
        name: lower,
        unicode: lower.charCodeAt(0),
        advanceWidth: 900,
        path: buildAstroOtfPath(def, style),
      })
    );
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
