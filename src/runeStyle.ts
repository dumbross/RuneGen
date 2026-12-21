import { Rune, drawRuneToContext } from './rune';

export interface RuneStyle {
  script: boolean;
  brush: boolean;
  slant: boolean;
  thin: boolean;
  wiggling: boolean;
  caps: boolean;
  joints: boolean;
  pixel: boolean;
}

export const DEFAULT_RUNE_STYLE: RuneStyle = {
  script: true,
  brush: true,
  slant: false,
  thin: false,
  wiggling: true,
  caps: true,
  joints: true,
  pixel: false,
};

export interface Point {
  x: number;
  y: number;
}

export interface StrokeChain {
  points: Point[];
  startFree: boolean;
  endFree: boolean;
  closed: boolean;
}

function hashRuneKey(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function extractRuneGeometry(
  rune: Rune,
  wiggling: boolean
): { chains: StrokeChain[]; dots: Point[]; seed: number } {
  const key = rune.toKey();
  const seed = hashRuneKey(key);
  const rand = mulberry32(seed);

  const filled: boolean[][] = Array.from({ length: Rune.HEIGHT }, (_, y) =>
    Array.from({ length: Rune.WIDTH }, (_, x) => key[y * Rune.WIDTH + x] === '1')
  );

  // Precompute deterministic vertex positions with optional hand-drawn wiggle
  const nodePos: Point[][] = Array.from({ length: Rune.HEIGHT }, (_, y) =>
    Array.from({ length: Rune.WIDTH }, (_, x) => {
      const jx = (rand() - 0.5) * 0.44;
      const jy = (rand() - 0.5) * 0.44;
      return {
        x: x + (wiggling ? jx : 0),
        y: y + (wiggling ? jy : 0),
      };
    })
  );

  // Build 4-connected orthogonal adjacency list
  const adj = new Map<number, number[]>();
  const idOf = (x: number, y: number) => y * Rune.WIDTH + x;
  const xyOf = (id: number): [number, number] => [
    id % Rune.WIDTH,
    Math.floor(id / Rune.WIDTH),
  ];

  const dots: Point[] = [];

  for (let y = 0; y < Rune.HEIGHT; y++) {
    for (let x = 0; x < Rune.WIDTH; x++) {
      if (!filled[y][x]) continue;
      const neighbors: number[] = [];
      if (x > 0 && filled[y][x - 1]) neighbors.push(idOf(x - 1, y));
      if (x < Rune.WIDTH - 1 && filled[y][x + 1]) neighbors.push(idOf(x + 1, y));
      if (y > 0 && filled[y - 1][x]) neighbors.push(idOf(x, y - 1));
      if (y < Rune.HEIGHT - 1 && filled[y + 1][x]) neighbors.push(idOf(x, y + 1));

      if (neighbors.length === 0) {
        dots.push(nodePos[y][x]);
      } else {
        adj.set(idOf(x, y), neighbors);
      }
    }
  }

  const edgeKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const visitedEdges = new Set<string>();

  const degreeOf = (id: number) => adj.get(id)?.length ?? 0;

  const pickNextNeighbor = (curr: number, prev: number | null): number | null => {
    const neighbors = (adj.get(curr) ?? []).filter(
      (n) => !visitedEdges.has(edgeKey(curr, n))
    );
    if (neighbors.length === 0) return null;
    if (prev === null) return neighbors[0];

    const [cx, cy] = xyOf(curr);
    const [px, py] = xyOf(prev);
    const dx = cx - px;
    const dy = cy - py;

    // Prefer continuing straight through junctions/lines
    const straight = neighbors.find((n) => {
      const [nx, ny] = xyOf(n);
      return nx - cx === dx && ny - cy === dy;
    });
    if (straight !== undefined) return straight;

    // At a degree-2 corner, continue smoothly around the bend
    if (degreeOf(curr) === 2) {
      return neighbors[0];
    }

    // At a T or + junction with no straight continuation, stop chain cleanly
    return null;
  };

  const traceFrom = (startNode: number, firstNext: number): StrokeChain => {
    const nodeIds: number[] = [startNode, firstNext];
    visitedEdges.add(edgeKey(startNode, firstNext));

    let prev = startNode;
    let curr = firstNext;

    while (true) {
      if (curr === startNode) break;
      const next = pickNextNeighbor(curr, prev);
      if (next === null) break;
      visitedEdges.add(edgeKey(curr, next));
      nodeIds.push(next);
      prev = curr;
      curr = next;
    }

    const closed = nodeIds.length >= 4 && nodeIds[0] === nodeIds[nodeIds.length - 1];
    const points = nodeIds.map((id) => {
      const [x, y] = xyOf(id);
      return nodePos[y][x];
    });

    const startId = nodeIds[0];
    const endId = nodeIds[nodeIds.length - 1];

    return {
      points,
      startFree: !closed && degreeOf(startId) === 1,
      endFree: !closed && degreeOf(endId) === 1,
      closed,
    };
  };

  const chains: StrokeChain[] = [];

  // 1. Trace from degree-1 tips first so free strokes stay whole
  const allNodes = Array.from(adj.keys());
  const tipNodes = allNodes.filter((id) => degreeOf(id) === 1);
  for (const tip of tipNodes) {
    for (const next of adj.get(tip) ?? []) {
      if (!visitedEdges.has(edgeKey(tip, next))) {
        chains.push(traceFrom(tip, next));
      }
    }
  }

  // 2. Trace from junctions (degree >= 3)
  const junctionNodes = allNodes.filter((id) => degreeOf(id) >= 3);
  for (const jNode of junctionNodes) {
    for (const next of adj.get(jNode) ?? []) {
      if (!visitedEdges.has(edgeKey(jNode, next))) {
        chains.push(traceFrom(jNode, next));
      }
    }
  }

  // 3. Trace any remaining closed loops (all degree-2)
  for (const node of allNodes) {
    for (const next of adj.get(node) ?? []) {
      if (!visitedEdges.has(edgeKey(node, next))) {
        chains.push(traceFrom(node, next));
      }
    }
  }

  return { chains, dots, seed };
}

function lerpPoint(a: Point, b: Point, t: number): Point {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  };
}

function evalQuad(p0: Point, p1: Point, p2: Point, t: number): Point {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}

function sampleSegment(a: Point, b: Point, stepLen: number): Point[] {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.max(1, Math.ceil(dist / stepLen));
  const pts: Point[] = [];
  for (let i = 1; i <= steps; i++) {
    pts.push(lerpPoint(a, b, i / steps));
  }
  return pts;
}

function sampleQuadCurve(
  p0: Point,
  ctrl: Point,
  p2: Point,
  stepLen: number
): Point[] {
  const approxLen =
    Math.hypot(ctrl.x - p0.x, ctrl.y - p0.y) +
    Math.hypot(p2.x - ctrl.x, p2.y - ctrl.y);
  const steps = Math.max(3, Math.ceil(approxLen / stepLen));
  const pts: Point[] = [];
  for (let i = 1; i <= steps; i++) {
    pts.push(evalQuad(p0, ctrl, p2, i / steps));
  }
  return pts;
}

export function buildSampledPath(
  chain: StrokeChain,
  style: RuneStyle,
  stepLen = 0.08
): Point[] {
  const pts = chain.points;
  if (pts.length < 2) return pts;

  if (!style.script) {
    // Straight carved runic strokes
    const out: Point[] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      out.push(...sampleSegment(pts[i - 1], pts[i], stepLen));
    }
    return out;
  }

  // Script mode: smooth quadratic midpoint Bézier curves around corners
  // Joints ON -> full lush 0.50 corner rounding; Joints OFF -> tighter 0.20 corner bend
  const cornerRatio = style.joints ? 0.5 : 0.2;

  if (chain.closed && pts.length >= 4) {
    const ring = pts.slice(0, pts.length - 1);
    const n = ring.length;
    const startPt = lerpPoint(ring[n - 1], ring[0], 1 - cornerRatio);
    const out: Point[] = [startPt];

    for (let i = 0; i < n; i++) {
      const prev = ring[(i - 1 + n) % n];
      const curr = ring[i];
      const next = ring[(i + 1) % n];
      const enter = lerpPoint(prev, curr, 1 - cornerRatio);
      const exit = lerpPoint(curr, next, cornerRatio);

      const last = out[out.length - 1];
      if (Math.hypot(enter.x - last.x, enter.y - last.y) > 0.02) {
        out.push(...sampleSegment(last, enter, stepLen));
      }
      out.push(...sampleQuadCurve(enter, curr, exit, stepLen));
    }

    const last = out[out.length - 1];
    if (Math.hypot(startPt.x - last.x, startPt.y - last.y) > 0.01) {
      out.push(...sampleSegment(last, startPt, stepLen));
    }
    return out;
  }

  const out: Point[] = [pts[0]];
  if (pts.length === 2) {
    if (style.wiggling) {
      // Give a single straight stroke a gentle calligraphic curve
      const mid = lerpPoint(pts[0], pts[1], 0.5);
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      const len = Math.hypot(dx, dy) || 1;
      const bulge = 0.14;
      const ctrl = {
        x: mid.x + (-dy / len) * bulge,
        y: mid.y + (dx / len) * bulge,
      };
      out.push(...sampleQuadCurve(pts[0], ctrl, pts[1], stepLen));
    } else {
      out.push(...sampleSegment(pts[0], pts[1], stepLen));
    }
    return out;
  }

  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];

    const enter = lerpPoint(prev, curr, 1 - cornerRatio);
    const exit = lerpPoint(curr, next, cornerRatio);

    const last = out[out.length - 1];
    if (Math.hypot(enter.x - last.x, enter.y - last.y) > 0.02) {
      out.push(...sampleSegment(last, enter, stepLen));
    }
    out.push(...sampleQuadCurve(enter, curr, exit, stepLen));
  }

  const last = out[out.length - 1];
  const endPt = pts[pts.length - 1];
  if (Math.hypot(endPt.x - last.x, endPt.y - last.y) > 0.01) {
    out.push(...sampleSegment(last, endPt, stepLen));
  }

  return out;
}

function drawBrushRibbon(
  ctx: CanvasRenderingContext2D,
  samples: Point[],
  baseWidth: number,
  chain: StrokeChain,
  style: RuneStyle,
  color: string
): void {
  if (samples.length < 2) return;

  // Compute cumulative arc length
  const cumLen: number[] = [0];
  for (let i = 1; i < samples.length; i++) {
    const d = Math.hypot(
      samples[i].x - samples[i - 1].x,
      samples[i].y - samples[i - 1].y
    );
    cumLen.push(cumLen[i - 1] + d);
  }
  const totalLen = cumLen[cumLen.length - 1];
  if (totalLen < 1e-4) return;

  // Compute tangents & half-widths
  const radii: number[] = [];
  const normals: Point[] = [];
  const baseRadius = baseWidth * 0.52;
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

    const distFromStart = cumLen[i];
    const distFromEnd = totalLen - cumLen[i];
    const t = distFromStart / totalLen;

    // Subtle calligraphic nib pressure modulation
    const nibAngleFactor = 0.88 + 0.22 * Math.abs(tx * 0.85 - ty * 0.52);
    const bodySwell = 0.94 + 0.12 * Math.sin(t * Math.PI);
    let r = baseRadius * nibAngleFactor * bodySwell;

    // Taper free tail end into a graceful calligraphic brush point
    if (chain.endFree && distFromEnd < endTaperLen) {
      const u = distFromEnd / endTaperLen; // 0 at tip, 1 inland
      const taper = 0.1 + 0.9 * Math.pow(u, 0.72);
      r *= taper;
    }

    // Handle free start end: rounded ink press if Caps ON, slender entry if Caps OFF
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

  ctx.fillStyle = color;

  // Draw smooth tangent-aligned quads between consecutive samples
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    const na = normals[i];
    const nb = normals[i + 1];
    const ra = radii[i];
    const rb = radii[i + 1];

    ctx.beginPath();
    ctx.moveTo(a.x + na.x * ra, a.y + na.y * ra);
    ctx.lineTo(b.x + nb.x * rb, b.y + nb.y * rb);
    ctx.lineTo(b.x - nb.x * rb, b.y - nb.y * rb);
    ctx.lineTo(a.x - na.x * ra, a.y - na.y * ra);
    ctx.closePath();
    ctx.fill();

    // Fill interior round joints to eliminate corner gaps smoothly
    if (style.joints && i > 0) {
      ctx.beginPath();
      ctx.arc(a.x, a.y, ra, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Endpoint caps
  if (style.caps) {
    const first = samples[0];
    const last = samples[samples.length - 1];
    ctx.beginPath();
    ctx.arc(first.x, first.y, radii[0], 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(last.x, last.y, radii[radii.length - 1], 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMonolineStroke(
  ctx: CanvasRenderingContext2D,
  samples: Point[],
  baseWidth: number,
  chain: StrokeChain,
  style: RuneStyle,
  color: string
): void {
  if (samples.length < 2) return;

  ctx.strokeStyle = color;
  ctx.lineWidth = baseWidth;
  ctx.lineCap = style.caps ? 'round' : 'butt';
  ctx.lineJoin = style.joints ? 'round' : 'miter';
  ctx.miterLimit = 3;

  ctx.beginPath();
  ctx.moveTo(samples[0].x, samples[0].y);
  for (let i = 1; i < samples.length; i++) {
    ctx.lineTo(samples[i].x, samples[i].y);
  }
  if (chain.closed) {
    ctx.closePath();
  }
  ctx.stroke();
}

export function drawStyledRune(
  ctx: CanvasRenderingContext2D,
  rune: Rune,
  x: number,
  y: number,
  width: number,
  height: number,
  style: RuneStyle,
  color = '#222222'
): void {
  if (style.pixel) {
    const pixelSize = Math.max(
      1,
      Math.floor(Math.min(width / Rune.WIDTH, height / Rune.HEIGHT))
    );
    const ox = x + Math.round((width - pixelSize * Rune.WIDTH) / 2);
    const oy = y + Math.round((height - pixelSize * Rune.HEIGHT) / 2);
    let rgb: [number, number, number] = [34, 34, 34];
    const hexMatch = /^#?([0-9a-f]{6})$/i.exec(color.trim());
    if (hexMatch) {
      const n = parseInt(hexMatch[1], 16);
      rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    drawRuneToContext(ctx, rune, ox, oy, pixelSize, rgb);
    return;
  }

  const { chains, dots } = extractRuneGeometry(rune, style.wiggling);

  // Coordinate system: grid spans x in [0, 4], y in [0, 6]
  const padX = 1.25;
  const padY = 1.15;
  const worldW = Rune.WIDTH - 1 + padX * 2; // 6.5
  const worldH = Rune.HEIGHT - 1 + padY * 2; // 8.3

  const scale = Math.min(width / worldW, height / worldH);
  const offsetX = x + (width - worldW * scale) / 2 + padX * scale;
  const offsetY = y + (height - worldH * scale) / 2 + padY * scale;

  const baseWidth = style.thin ? 0.36 : 0.84;

  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);

  if (style.slant) {
    const cx = (Rune.WIDTH - 1) / 2;
    const cy = (Rune.HEIGHT - 1) / 2;
    ctx.translate(cx, cy);
    ctx.transform(1, 0, -0.22, 1, 0, 0);
    ctx.translate(-cx, -cy);
  }

  for (const chain of chains) {
    const samples = buildSampledPath(chain, style, 0.08);
    if (style.brush) {
      drawBrushRibbon(ctx, samples, baseWidth, chain, style, color);
    } else {
      drawMonolineStroke(ctx, samples, baseWidth, chain, style, color);
    }
  }

  // Draw isolated ink dots
  ctx.fillStyle = color;
  const dotRadius = baseWidth * (style.brush ? 0.62 : 0.56);
  for (const dot of dots) {
    ctx.beginPath();
    if (style.caps || style.brush) {
      ctx.arc(dot.x, dot.y, dotRadius, 0, Math.PI * 2);
    } else {
      ctx.rect(
        dot.x - dotRadius,
        dot.y - dotRadius,
        dotRadius * 2,
        dotRadius * 2
      );
    }
    ctx.fill();
  }

  ctx.restore();
}

export interface StyledExportEntry {
  char: string;
  rune: Rune | null;
}

export interface SheetExportOptions {
  title?: string;
  includeLabels?: boolean;
  transparent?: boolean;
  filename?: string;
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

function buildBrushSvgElements(
  samples: Point[],
  baseWidth: number,
  chain: StrokeChain,
  style: RuneStyle,
  color: string
): string[] {
  if (samples.length < 2) return [];

  const cumLen: number[] = [0];
  for (let i = 1; i < samples.length; i++) {
    const d = Math.hypot(
      samples[i].x - samples[i - 1].x,
      samples[i].y - samples[i - 1].y
    );
    cumLen.push(cumLen[i - 1] + d);
  }
  const totalLen = cumLen[cumLen.length - 1];
  if (totalLen < 1e-4) return [];

  const radii: number[] = [];
  const normals: Point[] = [];
  const baseRadius = baseWidth * 0.52;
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

  const els: string[] = [];

  // Build smooth segment quads + round joint circles to match canvas brush faithfully
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    const na = normals[i];
    const nb = normals[i + 1];
    const ra = radii[i];
    const rb = radii[i + 1];

    const d = [
      `M${fmt(a.x + na.x * ra)} ${fmt(a.y + na.y * ra)}`,
      `L${fmt(b.x + nb.x * rb)} ${fmt(b.y + nb.y * rb)}`,
      `L${fmt(b.x - nb.x * rb)} ${fmt(b.y - nb.y * rb)}`,
      `L${fmt(a.x - na.x * ra)} ${fmt(a.y - na.y * ra)}Z`,
    ].join(' ');
    els.push(`<path d="${d}" fill="${color}" />`);

    if (style.joints && i > 0) {
      els.push(
        `<circle cx="${fmt(a.x)}" cy="${fmt(a.y)}" r="${fmt(ra)}" fill="${color}" />`
      );
    }
  }

  if (style.caps) {
    const first = samples[0];
    const last = samples[samples.length - 1];
    els.push(
      `<circle cx="${fmt(first.x)}" cy="${fmt(first.y)}" r="${fmt(radii[0])}" fill="${color}" />`
    );
    els.push(
      `<circle cx="${fmt(last.x)}" cy="${fmt(last.y)}" r="${fmt(radii[radii.length - 1])}" fill="${color}" />`
    );
  }

  return els;
}

export function buildStyledRuneSvgGroup(
  rune: Rune,
  x: number,
  y: number,
  width: number,
  height: number,
  style: RuneStyle,
  color = '#222222'
): string {
  if (style.pixel) {
    const pixelSize = Math.max(
      1,
      Math.floor(Math.min(width / Rune.WIDTH, height / Rune.HEIGHT))
    );
    const ox = x + Math.round((width - pixelSize * Rune.WIDTH) / 2);
    const oy = y + Math.round((height - pixelSize * Rune.HEIGHT) / 2);
    const pixels = rune.getPixels();
    const rects: string[] = [];

    for (let row = 0; row < Rune.HEIGHT; row++) {
      for (let col = 0; col < Rune.WIDTH; col++) {
        const kind = pixels[row][col];
        if (kind === 0) continue;
        const opacity = kind === 1 ? ' fill-opacity="0.6"' : '';
        rects.push(
          `<rect x="${ox + col * pixelSize}" y="${oy + row * pixelSize}" width="${pixelSize}" height="${pixelSize}" fill="${color}"${opacity} />`
        );
      }
    }
    return rects.join('\n      ');
  }

  const { chains, dots } = extractRuneGeometry(rune, style.wiggling);
  const padX = 1.25;
  const padY = 1.15;
  const worldW = Rune.WIDTH - 1 + padX * 2;
  const worldH = Rune.HEIGHT - 1 + padY * 2;

  const scale = Math.min(width / worldW, height / worldH);
  const offsetX = x + (width - worldW * scale) / 2 + padX * scale;
  const offsetY = y + (height - worldH * scale) / 2 + padY * scale;

  const baseWidth = style.thin ? 0.36 : 0.84;
  const shapes: string[] = [];

  for (const chain of chains) {
    const samples = buildSampledPath(chain, style, 0.12);
    if (style.brush) {
      shapes.push(
        ...buildBrushSvgElements(samples, baseWidth, chain, style, color)
      );
    } else if (samples.length >= 2) {
      const d =
        samples
          .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${fmt(p.x)} ${fmt(p.y)}`)
          .join(' ') + (chain.closed ? ' Z' : '');
      const cap = style.caps ? 'round' : 'butt';
      const join = style.joints ? 'round' : 'miter';
      shapes.push(
        `<path d="${d}" fill="none" stroke="${color}" stroke-width="${fmt(baseWidth)}" stroke-linecap="${cap}" stroke-linejoin="${join}" stroke-miterlimit="3" />`
      );
    }
  }

  const dotRadius = baseWidth * (style.brush ? 0.62 : 0.56);
  for (const dot of dots) {
    if (style.caps || style.brush) {
      shapes.push(
        `<circle cx="${fmt(dot.x)}" cy="${fmt(dot.y)}" r="${fmt(dotRadius)}" fill="${color}" />`
      );
    } else {
      shapes.push(
        `<rect x="${fmt(dot.x - dotRadius)}" y="${fmt(dot.y - dotRadius)}" width="${fmt(dotRadius * 2)}" height="${fmt(dotRadius * 2)}" fill="${color}" />`
      );
    }
  }

  const cx = (Rune.WIDTH - 1) / 2;
  const cy = (Rune.HEIGHT - 1) / 2;
  const innerTransform = style.slant
    ? ` transform="translate(${fmt(cx)} ${fmt(cy)}) matrix(1 0 -0.22 1 0 0) translate(${fmt(-cx)} ${fmt(-cy)})"`
    : '';

  return `<g transform="translate(${fmt(offsetX)} ${fmt(offsetY)}) scale(${fmt(scale)})"><g${innerTransform}>
      ${shapes.join('\n      ')}
    </g></g>`;
}

export function exportStyledAlphabetSvg(
  entries: StyledExportEntry[],
  style: RuneStyle,
  options: SheetExportOptions = {}
): void {
  const {
    title = '',
    includeLabels = true,
    transparent = false,
    filename = 'rune-dictionary.svg',
  } = options;

  const cols = Math.min(9, Math.max(1, entries.length));
  const rows = Math.ceil(entries.length / cols);

  const cellW = 104;
  const cellH = includeLabels ? 136 : 110;
  const padX = 52;
  const headerH = title.trim() ? 46 : 0;
  const padY = 48;

  const totalW = padX * 2 + cols * cellW;
  const totalH = padY * 2 + headerH + rows * cellH;

  const bgRect = transparent
    ? ''
    : `  <rect width="${totalW}" height="${totalH}" fill="#cccac2" />\n`;

  const titleEl = title.trim()
    ? `  <text x="${padX + 4}" y="${padY + 20}" font-family="IBM Plex Mono, monospace" font-size="20" font-weight="600" fill="#222222">${escapeXml(title.trim())}</text>\n`
    : '';

  const cellGroups = entries.map((entry, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const cellX = padX + col * cellW;
    const cellY = padY + headerH + row * cellH;

    const glyphW = 66;
    const glyphH = 84;
    const glyphX = cellX + Math.round((cellW - glyphW) / 2);
    const glyphY = cellY + 12;

    const border = transparent
      ? ''
      : `    <rect x="${cellX + 4.5}" y="${cellY + 4.5}" width="${cellW - 9}" height="${cellH - 9}" fill="none" stroke="#222222" stroke-opacity="0.14" stroke-width="1" />\n`;

    const glyphSvg = entry.rune
      ? `    ${buildStyledRuneSvgGroup(entry.rune, glyphX, glyphY, glyphW, glyphH, style)}\n`
      : `    <text x="${cellX + cellW / 2}" y="${glyphY + 48}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="18" fill="#222222" fill-opacity="0.25">—</text>\n`;

    const labelSvg = includeLabels
      ? `    <text x="${cellX + cellW / 2}" y="${glyphY + glyphH + 24}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="18" font-weight="600" fill="#222222">${escapeXml(entry.char)}</text>\n`
      : '';

    return `  <g data-char="${escapeXml(entry.char)}">\n${border}${glyphSvg}${labelSvg}  </g>`;
  });

  const svgContent = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}">
${bgRect}${titleEl}${cellGroups.join('\n')}
</svg>
`;

  const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportStyledAlphabetPng(
  entries: StyledExportEntry[],
  style: RuneStyle,
  options: SheetExportOptions = {}
): void {
  const {
    title = '',
    includeLabels = true,
    transparent = false,
    filename = 'rune-dictionary.png',
  } = options;

  const cols = Math.min(9, Math.max(1, entries.length));
  const rows = Math.ceil(entries.length / cols);

  const cellW = 104;
  const cellH = includeLabels ? 136 : 110;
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

  entries.forEach((entry, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const cellX = padX + col * cellW;
    const cellY = padY + headerH + row * cellH;

    if (!transparent) {
      ctx.strokeStyle = 'rgba(34, 34, 34, 0.14)';
      ctx.lineWidth = 1;
      ctx.strokeRect(cellX + 4.5, cellY + 4.5, cellW - 9, cellH - 9);
    }

    const glyphW = 66;
    const glyphH = 84;
    const glyphX = cellX + Math.round((cellW - glyphW) / 2);
    const glyphY = cellY + 12;

    if (entry.rune) {
      drawStyledRune(ctx, entry.rune, glyphX, glyphY, glyphW, glyphH, style);
    } else {
      ctx.fillStyle = 'rgba(34, 34, 34, 0.25)';
      ctx.fillText('—', cellX + cellW / 2, glyphY + 32);
    }

    if (includeLabels) {
      ctx.fillStyle = '#222222';
      ctx.fillText(entry.char, cellX + cellW / 2, glyphY + glyphH + 10);
    }
  });

  const url = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
