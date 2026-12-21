import {
  ConstellationDiagram,
  ConstellationLayoutMode,
  buildConstellation,
} from '../astronymic';

export interface StarPoint3D {
  x: number;
  y: number;
  z: number;
  role: 'root' | 'anchor' | 'peak' | 'pip';
  charIndex: number;
  wordIndex: number;
  sizeFactor: number;
}

export interface LineSegment3D {
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  charIndex: number;
  wordIndex: number;
  kind: 'primary' | 'secondary' | 'slash';
}

export interface EdgeLabel3D {
  x: number;
  y: number;
  z: number;
  char: string;
  order: number;
  wordIndex: number;
  charIndex: number;
}

export interface AstronymicMessageGeometry3D {
  words: string[];
  diagrams: ConstellationDiagram[];
  stars: StarPoint3D[];
  segments: LineSegment3D[];
  labels: EdgeLabel3D[];
  totalChars: number;
  radius: number;
  cursorTip: [number, number, number];
}

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function splitAstronymicWords(text: string): string[] {
  return text
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z]/g, '').trim().toUpperCase())
    .filter(Boolean);
}

/**
 * Translates genuine Astronymic constellation diagrams (from src/astronymic.ts)
 * into centered 3D starlight coordinates while strictly preserving vertical
 * up/down orientation (Three.js +Y = up) and clockwise reading order.
 */
export function buildMessageGeometry3D(
  text: string,
  layoutMode: ConstellationLayoutMode,
  seedOffset = 0,
  spacing = 1.0
): AstronymicMessageGeometry3D {
  const words = splitAstronymicWords(text);
  if (words.length === 0) {
    return {
      words: [],
      diagrams: [],
      stars: [],
      segments: [],
      labels: [],
      totalChars: 0,
      radius: 1.5,
      cursorTip: [0, 0, 0],
    };
  }

  const diagrams = words.map((word, idx) =>
    buildConstellation(word, layoutMode, seedOffset + idx * 7)
  );

  // Arrange multi-word messages in clean star-chart rows (max 2 words per row)
  const wordScale = 1.15 * spacing;
  const cols = words.length === 1 ? 1 : words.length <= 4 ? 2 : 3;

  const wordSizes = diagrams.map((d) => ({
    w: Math.max(1.2, (d.maxX - d.minX) * wordScale),
    h: Math.max(1.0, (d.maxY - d.minY) * wordScale),
  }));

  // Compute grid cell widths/heights
  const rows = Math.ceil(diagrams.length / cols);
  const colWidths = Array.from({ length: cols }, () => 0);
  const rowHeights = Array.from({ length: rows }, () => 0);

  wordSizes.forEach((sz, idx) => {
    const c = idx % cols;
    const r = Math.floor(idx / cols);
    colWidths[c] = Math.max(colWidths[c], sz.w);
    rowHeights[r] = Math.max(rowHeights[r], sz.h);
  });

  const gapX = 1.1 * spacing;
  const gapY = 1.15 * spacing;
  const totalW =
    colWidths.reduce((a, b) => a + b, 0) + Math.max(0, cols - 1) * gapX;
  const totalH =
    rowHeights.reduce((a, b) => a + b, 0) + Math.max(0, rows - 1) * gapY;

  const stars: StarPoint3D[] = [];
  const segments: LineSegment3D[] = [];
  const labels: EdgeLabel3D[] = [];

  let globalCharIndex = 0;
  let lastTip: [number, number, number] = [0, 0, 0];

  diagrams.forEach((diagram, wordIdx) => {
    const col = wordIdx % cols;
    const row = Math.floor(wordIdx / cols);

    let cellLeft = -totalW / 2;
    for (let c = 0; c < col; c++) cellLeft += colWidths[c] + gapX;
    const cellCenterX = cellLeft + colWidths[col] / 2;

    let cellTop = totalH / 2;
    for (let r = 0; r < row; r++) cellTop -= rowHeights[r] + gapY;
    const cellCenterY = cellTop - rowHeights[row] / 2;

    const diagMidX = (diagram.minX + diagram.maxX) / 2;
    const diagMidY = (diagram.minY + diagram.maxY) / 2;

    // Gentle organic depth variation per word so multi-word constellations have parallax
    const wordZ = ((hashSeed(diagram.word) % 100) / 100 - 0.5) * 0.45;

    // Map 2D Astronymic node -> Three.js 3D point (invert Y so Canvas-up becomes Three +Y)
    const nodePos3D = diagram.nodes.map((node) => {
      const nx = cellCenterX + (node.x - diagMidX) * wordScale;
      const ny = cellCenterY - (node.y - diagMidY) * wordScale;
      const nz =
        wordZ +
        Math.sin(node.id * 1.7 + wordIdx * 2.1) * 0.16 * spacing;
      return { x: nx, y: ny, z: nz };
    });

    // Track first charIndex that touches each node so anchor stars materialize cleanly
    const nodeBirthChar = new Map<number, number>();
    nodeBirthChar.set(0, globalCharIndex);

    const starGap = 0.135 * wordScale;
    const pipOffset = 0.145 * wordScale;

    for (const edge of diagram.edges) {
      const charIndex = globalCharIndex++;
      if (!nodeBirthChar.has(edge.from)) nodeBirthChar.set(edge.from, charIndex);
      if (!nodeBirthChar.has(edge.to)) nodeBirthChar.set(edge.to, charIndex);

      const p1 = nodePos3D[edge.from];
      const p2 = nodePos3D[edge.to];
      lastTip = [p2.x, p2.y, p2.z];

      // Always orient basis left-to-right so eUp strictly points toward +Y (UP in Three.js)
      const flipped = p2.x < p1.x;
      const ax = flipped ? p2.x : p1.x;
      const ay = flipped ? p2.y : p1.y;
      const az = flipped ? p2.z : p1.z;
      const bx = flipped ? p1.x : p2.x;
      const by = flipped ? p1.y : p2.y;
      const bz = flipped ? p1.z : p2.z;

      const dx = bx - ax;
      const dy = by - ay;
      const dz = bz - az;
      const len2D = Math.hypot(dx, dy) || 1;
      const ux = dx / len2D;
      const uy = dy / len2D;

      // In Three.js (+Y is up), for ux > 0, (-uy, ux) always has y = ux > 0 (STRICTLY UP)
      const upX = -uy;
      const upY = ux;

      const pt = (t: number, upUnits: number) => ({
        x: ax + dx * t + upX * (upUnits * wordScale),
        y: ay + dy * t + upY * (upUnits * wordScale),
        z: az + dz * t,
      });

      // Keep line draw direction flowing from edge.from -> edge.to for animation!
      const fdx = p2.x - p1.x;
      const fdy = p2.y - p1.y;
      const fdz = p2.z - p1.z;
      const flen = Math.hypot(fdx, fdy, fdz) || 1;
      const fux = fdx / flen;
      const fuy = fdy / flen;
      const fuz = fdz / flen;

      const sx1 = p1.x + fux * starGap;
      const sy1 = p1.y + fuy * starGap;
      const sz1 = p1.z + fuz * starGap;
      const sx2 = p2.x - fux * starGap;
      const sy2 = p2.y - fuy * starGap;
      const sz2 = p2.z - fuz * starGap;

      const g = edge.glyph;

      if (g.shape === 'double') {
        const sep = 0.038 * wordScale;
        segments.push({
          x1: sx1 + upX * sep,
          y1: sy1 + upY * sep,
          z1: sz1,
          x2: sx2 + upX * sep,
          y2: sy2 + upY * sep,
          z2: sz2,
          charIndex,
          wordIndex: wordIdx,
          kind: 'primary',
        });
        segments.push({
          x1: sx1 - upX * sep,
          y1: sy1 - upY * sep,
          z1: sz1,
          x2: sx2 - upX * sep,
          y2: sy2 - upY * sep,
          z2: sz2,
          charIndex,
          wordIndex: wordIdx,
          kind: 'primary',
        });
      } else {
        segments.push({
          x1: sx1,
          y1: sy1,
          z1: sz1,
          x2: sx2,
          y2: sy2,
          z2: sz2,
          charIndex,
          wordIndex: wordIdx,
          kind: 'primary',
        });
      }

      if (g.shape === 'double-slash') {
        const tickH = 0.11 * wordScale;
        const tickLean = 0.048 * wordScale;
        for (const offset of [-0.046, 0.046]) {
          const c = pt(0.5 + offset, 0);
          segments.push({
            x1: c.x - ux * tickLean - upX * tickH,
            y1: c.y - uy * tickLean - upY * tickH,
            z1: c.z,
            x2: c.x + ux * tickLean + upX * tickH,
            y2: c.y + uy * tickLean + upY * tickH,
            z2: c.z,
            charIndex,
            wordIndex: wordIdx,
            kind: 'slash',
          });
        }
      } else if (g.shape === 'triangle-up' || g.shape === 'triangle-down') {
        const dir = g.shape === 'triangle-up' ? 1 : -1;
        const peak = pt(0.5, dir * 0.28);

        const pushLeg = (
          pA: { x: number; y: number; z: number },
          pB: { x: number; y: number; z: number }
        ) => {
          const ldx = pB.x - pA.x;
          const ldy = pB.y - pA.y;
          const ldz = pB.z - pA.z;
          const llen = Math.hypot(ldx, ldy, ldz) || 1;
          segments.push({
            x1: pA.x + (ldx / llen) * starGap,
            y1: pA.y + (ldy / llen) * starGap,
            z1: pA.z + (ldz / llen) * starGap,
            x2: pB.x - (ldx / llen) * (starGap * 0.85),
            y2: pB.y - (ldy / llen) * (starGap * 0.85),
            z2: pB.z - (ldz / llen) * (starGap * 0.85),
            charIndex,
            wordIndex: wordIdx,
            kind: 'secondary',
          });
        };

        pushLeg({ x: ax, y: ay, z: az }, peak);
        pushLeg({ x: bx, y: by, z: bz }, peak);

        stars.push({
          x: peak.x,
          y: peak.y,
          z: peak.z,
          role: 'peak',
          charIndex,
          wordIndex: wordIdx,
          sizeFactor: 0.92,
        });

        if (g.innerPip) {
          const inner = pt(0.5, dir * 0.135);
          stars.push({
            x: inner.x,
            y: inner.y,
            z: inner.z,
            role: 'pip',
            charIndex,
            wordIndex: wordIdx,
            sizeFactor: 0.64,
          });
        }
      } else if (g.shape === 'trapezoid') {
        const pL = pt(0.28, 0.27);
        const pR = pt(0.72, 0.27);

        const pushLeg = (
          pA: { x: number; y: number; z: number },
          pB: { x: number; y: number; z: number }
        ) => {
          const ldx = pB.x - pA.x;
          const ldy = pB.y - pA.y;
          const ldz = pB.z - pA.z;
          const llen = Math.hypot(ldx, ldy, ldz) || 1;
          segments.push({
            x1: pA.x + (ldx / llen) * (starGap * 0.9),
            y1: pA.y + (ldy / llen) * (starGap * 0.9),
            z1: pA.z + (ldz / llen) * (starGap * 0.9),
            x2: pB.x - (ldx / llen) * (starGap * 0.9),
            y2: pB.y - (ldy / llen) * (starGap * 0.9),
            z2: pB.z - (ldz / llen) * (starGap * 0.9),
            charIndex,
            wordIndex: wordIdx,
            kind: 'secondary',
          });
        };

        pushLeg({ x: ax, y: ay, z: az }, pL);
        pushLeg(pL, pR);
        pushLeg(pR, { x: bx, y: by, z: bz });

        stars.push({
          x: pL.x,
          y: pL.y,
          z: pL.z,
          role: 'peak',
          charIndex,
          wordIndex: wordIdx,
          sizeFactor: 0.85,
        });
        stars.push({
          x: pR.x,
          y: pR.y,
          z: pR.z,
          role: 'peak',
          charIndex,
          wordIndex: wordIdx,
          sizeFactor: 0.85,
        });
      }

      // Top pips (strictly +up normal)
      for (const t of g.topPips) {
        const p = pt(t, pipOffset / wordScale);
        stars.push({
          x: p.x,
          y: p.y,
          z: p.z,
          role: 'pip',
          charIndex,
          wordIndex: wordIdx,
          sizeFactor: 0.62,
        });
      }

      // Bottom pips (strictly -up normal)
      for (const t of g.bottomPips) {
        const p = pt(t, -pipOffset / wordScale);
        stars.push({
          x: p.x,
          y: p.y,
          z: p.z,
          role: 'pip',
          charIndex,
          wordIndex: wordIdx,
          sizeFactor: 0.62,
        });
      }

      const labelPos = pt(0.5, g.shape === 'triangle-down' ? 0.24 : -0.34);
      labels.push({
        x: labelPos.x,
        y: labelPos.y,
        z: labelPos.z,
        char: edge.char,
        order: edge.index + 1,
        wordIndex: wordIdx,
        charIndex,
      });
    }

    // Add unique anchor stars for each node in the word
    diagram.nodes.forEach((node, nIdx) => {
      const p = nodePos3D[nIdx];
      stars.push({
        x: p.x,
        y: p.y,
        z: p.z,
        role: node.isRoot ? 'root' : 'anchor',
        charIndex: nodeBirthChar.get(node.id) ?? Math.max(0, globalCharIndex - 1),
        wordIndex: wordIdx,
        sizeFactor: node.isRoot ? 1.28 : 1.0,
      });
    });
  });

  // Compute bounding sphere radius for framing & click hitboxes
  let maxDistSq = 1.5 * 1.5;
  for (const s of stars) {
    const d2 = s.x * s.x + s.y * s.y + s.z * s.z;
    if (d2 > maxDistSq) maxDistSq = d2;
  }

  return {
    words,
    diagrams,
    stars,
    segments,
    labels,
    totalChars: globalCharIndex,
    radius: Math.sqrt(maxDistSq) + 0.8,
    cursorTip: lastTip,
  };
}
