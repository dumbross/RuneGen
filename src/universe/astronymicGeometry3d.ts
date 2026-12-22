import {
  AstronymicGlyphDef,
  ConstellationDiagram,
  ConstellationLayoutMode,
  buildConstellation,
} from '../astronymic';
import { GlyphOverride, StarAccent } from './messages';

export type AstronymicTextToken =
  | {
      kind: 'word';
      raw: string;
      letters: string;
      wordIndex: number;
      sentenceIndex: number;
    }
  | {
      kind: 'punctuation';
      symbol: string;
      sentenceIndex: number;
      isSentenceEnd: boolean;
    }
  | {
      kind: 'newline';
      sentenceIndex: number;
    };

export interface StarPoint3D {
  x: number;
  y: number;
  z: number;
  role: 'root' | 'anchor' | 'peak' | 'pip' | 'cadence';
  charIndex: number;
  wordIndex: number;
  sizeFactor: number;
  accentOverride?: StarAccent;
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
  accentOverride?: StarAccent;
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

export interface GlyphInstance3D {
  charIndex: number;
  wordIndex: number;
  edgeIndex: number;
  orderInWord: number;
  char: string;
  word: string;
  glyphDef: AstronymicGlyphDef;
  center: [number, number, number];
  radius: number;
  starIndices: number[];
  segmentIndices: number[];
}

export interface PunctuationMarker3D {
  x: number;
  y: number;
  z: number;
  symbol: string;
  isSentenceEnd: boolean;
  sentenceIndex: number;
}

export interface AstronymicMessageGeometry3D {
  words: string[];
  tokens: AstronymicTextToken[];
  sentenceCount: number;
  diagrams: ConstellationDiagram[];
  stars: StarPoint3D[];
  segments: LineSegment3D[];
  labels: EdgeLabel3D[];
  glyphs: GlyphInstance3D[];
  punctuationMarkers: PunctuationMarker3D[];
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

/**
 * Tokenizes human text into canonical Astronymic words while preserving spaces,
 * inline punctuation pauses, sentence boundaries, and manual line breaks.
 */
export function tokenizeAstronymicText(text: string): AstronymicTextToken[] {
  const tokens: AstronymicTextToken[] = [];
  let sentenceIndex = 0;
  let wordIndex = 0;

  const lines = text.split(/\r?\n/);

  lines.forEach((line, lineIdx) => {
    const matcher = /([a-zA-Z]+(?:'[a-zA-Z]+)*)|([.,!?;:—–-])/g;
    let match: RegExpExecArray | null;
    while ((match = matcher.exec(line)) !== null) {
      if (match[1]) {
        const letters = match[1].replace(/[^a-zA-Z]/g, '').toUpperCase();
        if (letters.length > 0) {
          tokens.push({
            kind: 'word',
            raw: match[1],
            letters,
            wordIndex: wordIndex++,
            sentenceIndex,
          });
        }
      } else if (match[2]) {
        const sym = match[2];
        const isEnd = sym === '.' || sym === '!' || sym === '?';
        tokens.push({
          kind: 'punctuation',
          symbol: sym,
          sentenceIndex,
          isSentenceEnd: isEnd,
        });
        if (isEnd) {
          sentenceIndex++;
        }
      }
    }

    if (lineIdx < lines.length - 1) {
      tokens.push({ kind: 'newline', sentenceIndex });
      sentenceIndex++;
    }
  });

  return tokens;
}

export function splitAstronymicWords(text: string): string[] {
  return tokenizeAstronymicText(text)
    .filter(
      (t): t is Extract<AstronymicTextToken, { kind: 'word' }> =>
        t.kind === 'word'
    )
    .map((t) => t.letters);
}

interface PositionedWordCell {
  wordIndex: number;
  word: string;
  diagram: ConstellationDiagram;
  sentenceIndex: number;
  trailingPunct?: { symbol: string; isSentenceEnd: boolean };
  width: number;
  height: number;
}

/**
 * Translates genuine Astronymic constellation diagrams (from src/astronymic.ts)
 * into centered 3D starlight coordinates while strictly preserving vertical
 * up/down orientation (Three.js +Y = up), clockwise reading order, sentence
 * cadence metadata, and per-glyph Level 3 overrides.
 */
export function buildMessageGeometry3D(
  text: string,
  layoutMode: ConstellationLayoutMode,
  seedOffset = 0,
  spacing = 1.0,
  glyphOverrides?: Record<number, GlyphOverride>
): AstronymicMessageGeometry3D {
  const tokens = tokenizeAstronymicText(text);
  const wordTokens = tokens.filter(
    (t): t is Extract<AstronymicTextToken, { kind: 'word' }> =>
      t.kind === 'word'
  );

  if (wordTokens.length === 0) {
    return {
      words: [],
      tokens,
      sentenceCount: 0,
      diagrams: [],
      stars: [],
      segments: [],
      labels: [],
      glyphs: [],
      punctuationMarkers: [],
      totalChars: 0,
      radius: 1.5,
      cursorTip: [0, 0, 0],
    };
  }

  const words = wordTokens.map((w) => w.letters);
  const diagrams = words.map((word, idx) =>
    buildConstellation(word, layoutMode, seedOffset + idx * 7)
  );

  // Pair each word with any immediately following punctuation symbol for cadence markers
  const wordCells: PositionedWordCell[] = [];
  const wordScale = 1.15 * spacing;

  for (let ti = 0; ti < tokens.length; ti++) {
    const tok = tokens[ti];
    if (tok.kind !== 'word') continue;
    const diagram = diagrams[tok.wordIndex];
    const nextTok = tokens[ti + 1];
    const trailingPunct =
      nextTok && nextTok.kind === 'punctuation'
        ? { symbol: nextTok.symbol, isSentenceEnd: nextTok.isSentenceEnd }
        : undefined;

    wordCells.push({
      wordIndex: tok.wordIndex,
      word: tok.letters,
      diagram,
      sentenceIndex: tok.sentenceIndex,
      trailingPunct,
      width: Math.max(1.25, (diagram.maxX - diagram.minX) * wordScale),
      height: Math.max(1.05, (diagram.maxY - diagram.minY) * wordScale),
    });
  }

  // Group cells into visual rows respecting sentence breaks (max 3 words per visual row)
  const visualRows: { cells: PositionedWordCell[]; sentenceIndex: number }[] = [];
  const maxPerRow = wordCells.length <= 2 ? 2 : 3;

  for (const cell of wordCells) {
    const currentRow = visualRows[visualRows.length - 1];
    if (
      !currentRow ||
      currentRow.sentenceIndex !== cell.sentenceIndex ||
      currentRow.cells.length >= maxPerRow
    ) {
      visualRows.push({ cells: [cell], sentenceIndex: cell.sentenceIndex });
    } else {
      currentRow.cells.push(cell);
    }
  }

  const gapX = 1.2 * spacing;
  const gapY = 1.15 * spacing;
  const sentenceExtraGapY = 0.75 * spacing;

  const rowMetrics = visualRows.map((row) => {
    const w =
      row.cells.reduce((sum, c) => sum + c.width, 0) +
      Math.max(0, row.cells.length - 1) * gapX;
    const h = row.cells.reduce((m, c) => Math.max(m, c.height), 1.0);
    return { w, h };
  });

  let totalH = 0;
  rowMetrics.forEach((rm, rIdx) => {
    totalH += rm.h;
    if (rIdx > 0) {
      const prevSentence = visualRows[rIdx - 1].sentenceIndex;
      const curSentence = visualRows[rIdx].sentenceIndex;
      totalH += gapY + (curSentence !== prevSentence ? sentenceExtraGapY : 0);
    }
  });

  const stars: StarPoint3D[] = [];
  const segments: LineSegment3D[] = [];
  const labels: EdgeLabel3D[] = [];
  const glyphs: GlyphInstance3D[] = [];
  const punctuationMarkers: PunctuationMarker3D[] = [];

  let globalCharIndex = 0;
  let lastTip: [number, number, number] = [0, 0, 0];

  let cursorY = totalH / 2;

  visualRows.forEach((row, rIdx) => {
    const rm = rowMetrics[rIdx];
    if (rIdx > 0) {
      const prevSentence = visualRows[rIdx - 1].sentenceIndex;
      const curSentence = row.sentenceIndex;
      cursorY -=
        gapY + (curSentence !== prevSentence ? sentenceExtraGapY : 0);
    }
    const rowCenterY = cursorY - rm.h / 2;
    cursorY -= rm.h;

    let cursorX = -rm.w / 2;

    row.cells.forEach((cell) => {
      const cellCenterX = cursorX + cell.width / 2;
      const cellCenterY = rowCenterY;
      cursorX += cell.width + gapX;

      const { diagram, wordIndex } = cell;
      const diagMidX = (diagram.minX + diagram.maxX) / 2;
      const diagMidY = (diagram.minY + diagram.maxY) / 2;

      // Gentle organic depth variation per word so multi-word constellations have parallax
      const wordZ =
        wordCells.length === 1
          ? 0
          : ((hashSeed(diagram.word + wordIndex) % 100) / 100 - 0.5) * 0.45;

      // Map 2D Astronymic node -> Three.js 3D point (invert Y so Canvas-up becomes Three +Y)
      const nodePos3D = diagram.nodes.map((node) => {
        const nx = cellCenterX + (node.x - diagMidX) * wordScale;
        const ny = cellCenterY - (node.y - diagMidY) * wordScale;
        const nz =
          wordZ +
          Math.sin(node.id * 1.7 + wordIndex * 2.1) * 0.16 * spacing;
        return { x: nx, y: ny, z: nz };
      });

      const nodeBirthChar = new Map<number, number>();
      nodeBirthChar.set(0, globalCharIndex);

      const starGap = 0.135 * wordScale;
      const pipOffset = 0.145 * wordScale;

      for (const edge of diagram.edges) {
        const charIndex = globalCharIndex++;
        if (!nodeBirthChar.has(edge.from)) {
          nodeBirthChar.set(edge.from, charIndex);
        }
        if (!nodeBirthChar.has(edge.to)) {
          nodeBirthChar.set(edge.to, charIndex);
        }

        const override = glyphOverrides?.[charIndex];
        const ovOffX = override?.offset?.[0] ?? 0;
        const ovOffY = override?.offset?.[1] ?? 0;
        const ovOffZ = override?.offset?.[2] ?? 0;
        const ovScale = override?.scale ?? 1.0;
        const ovAccent = override?.accent;

        const rawP1 = nodePos3D[edge.from];
        const rawP2 = nodePos3D[edge.to];
        const midX = (rawP1.x + rawP2.x) * 0.5;
        const midY = (rawP1.y + rawP2.y) * 0.5;
        const midZ = (rawP1.z + rawP2.z) * 0.5;

        const transformPoint = (px: number, py: number, pz: number) => ({
          x: midX + (px - midX) * ovScale + ovOffX,
          y: midY + (py - midY) * ovScale + ovOffY,
          z: midZ + (pz - midZ) * ovScale + ovOffZ,
        });

        const p1 = transformPoint(rawP1.x, rawP1.y, rawP1.z);
        const p2 = transformPoint(rawP2.x, rawP2.y, rawP2.z);
        lastTip = [p2.x, p2.y, p2.z];

        // Always orient basis left-to-right so up normal strictly points toward +Y (UP in Three.js)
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
        const scaledWord = wordScale * ovScale;
        const scaledGap = starGap * ovScale;

        const pt = (t: number, upUnits: number) => ({
          x: ax + dx * t + upX * (upUnits * scaledWord),
          y: ay + dy * t + upY * (upUnits * scaledWord),
          z: az + dz * t,
        });

        // Keep line draw direction flowing from edge.from -> edge.to for animation
        const fdx = p2.x - p1.x;
        const fdy = p2.y - p1.y;
        const fdz = p2.z - p1.z;
        const flen = Math.hypot(fdx, fdy, fdz) || 1;
        const fux = fdx / flen;
        const fuy = fdy / flen;
        const fuz = fdz / flen;

        const sx1 = p1.x + fux * scaledGap;
        const sy1 = p1.y + fuy * scaledGap;
        const sz1 = p1.z + fuz * scaledGap;
        const sx2 = p2.x - fux * scaledGap;
        const sy2 = p2.y - fuy * scaledGap;
        const sz2 = p2.z - fuz * scaledGap;

        const g = edge.glyph;
        const glyphStarIndices: number[] = [];
        const glyphSegmentIndices: number[] = [];

        const pushSeg = (seg: LineSegment3D) => {
          glyphSegmentIndices.push(segments.length);
          segments.push(seg);
        };
        const pushStar = (st: StarPoint3D) => {
          glyphStarIndices.push(stars.length);
          stars.push(st);
        };

        if (g.shape === 'double') {
          const sep = 0.038 * scaledWord;
          pushSeg({
            x1: sx1 + upX * sep,
            y1: sy1 + upY * sep,
            z1: sz1,
            x2: sx2 + upX * sep,
            y2: sy2 + upY * sep,
            z2: sz2,
            charIndex,
            wordIndex,
            kind: 'primary',
            accentOverride: ovAccent,
          });
          pushSeg({
            x1: sx1 - upX * sep,
            y1: sy1 - upY * sep,
            z1: sz1,
            x2: sx2 - upX * sep,
            y2: sy2 - upY * sep,
            z2: sz2,
            charIndex,
            wordIndex,
            kind: 'primary',
            accentOverride: ovAccent,
          });
        } else {
          pushSeg({
            x1: sx1,
            y1: sy1,
            z1: sz1,
            x2: sx2,
            y2: sy2,
            z2: sz2,
            charIndex,
            wordIndex,
            kind: 'primary',
            accentOverride: ovAccent,
          });
        }

        if (g.shape === 'double-slash') {
          const tickH = 0.11 * scaledWord;
          const tickLean = 0.048 * scaledWord;
          for (const offset of [-0.046, 0.046]) {
            const c = pt(0.5 + offset, 0);
            pushSeg({
              x1: c.x - ux * tickLean - upX * tickH,
              y1: c.y - uy * tickLean - upY * tickH,
              z1: c.z,
              x2: c.x + ux * tickLean + upX * tickH,
              y2: c.y + uy * tickLean + upY * tickH,
              z2: c.z,
              charIndex,
              wordIndex,
              kind: 'slash',
              accentOverride: ovAccent,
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
            pushSeg({
              x1: pA.x + (ldx / llen) * scaledGap,
              y1: pA.y + (ldy / llen) * scaledGap,
              z1: pA.z + (ldz / llen) * scaledGap,
              x2: pB.x - (ldx / llen) * (scaledGap * 0.85),
              y2: pB.y - (ldy / llen) * (scaledGap * 0.85),
              z2: pB.z - (ldz / llen) * (scaledGap * 0.85),
              charIndex,
              wordIndex,
              kind: 'secondary',
              accentOverride: ovAccent,
            });
          };

          pushLeg({ x: ax, y: ay, z: az }, peak);
          pushLeg({ x: bx, y: by, z: bz }, peak);

          pushStar({
            x: peak.x,
            y: peak.y,
            z: peak.z,
            role: 'peak',
            charIndex,
            wordIndex,
            sizeFactor: 0.92 * ovScale,
            accentOverride: ovAccent,
          });

          if (g.innerPip) {
            const inner = pt(0.5, dir * 0.135);
            pushStar({
              x: inner.x,
              y: inner.y,
              z: inner.z,
              role: 'pip',
              charIndex,
              wordIndex,
              sizeFactor: 0.64 * ovScale,
              accentOverride: ovAccent,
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
            pushSeg({
              x1: pA.x + (ldx / llen) * (scaledGap * 0.9),
              y1: pA.y + (ldy / llen) * (scaledGap * 0.9),
              z1: pA.z + (ldz / llen) * (scaledGap * 0.9),
              x2: pB.x - (ldx / llen) * (scaledGap * 0.9),
              y2: pB.y - (ldy / llen) * (scaledGap * 0.9),
              z2: pB.z - (ldz / llen) * (scaledGap * 0.9),
              charIndex,
              wordIndex,
              kind: 'secondary',
              accentOverride: ovAccent,
            });
          };

          pushLeg({ x: ax, y: ay, z: az }, pL);
          pushLeg(pL, pR);
          pushLeg(pR, { x: bx, y: by, z: bz });

          pushStar({
            x: pL.x,
            y: pL.y,
            z: pL.z,
            role: 'peak',
            charIndex,
            wordIndex,
            sizeFactor: 0.85 * ovScale,
            accentOverride: ovAccent,
          });
          pushStar({
            x: pR.x,
            y: pR.y,
            z: pR.z,
            role: 'peak',
            charIndex,
            wordIndex,
            sizeFactor: 0.85 * ovScale,
            accentOverride: ovAccent,
          });
        }

        // Top pips (strictly +up normal)
        for (const t of g.topPips) {
          const p = pt(t, pipOffset / wordScale);
          pushStar({
            x: p.x,
            y: p.y,
            z: p.z,
            role: 'pip',
            charIndex,
            wordIndex,
            sizeFactor: 0.62 * ovScale,
            accentOverride: ovAccent,
          });
        }

        // Bottom pips (strictly -up normal)
        for (const t of g.bottomPips) {
          const p = pt(t, -pipOffset / wordScale);
          pushStar({
            x: p.x,
            y: p.y,
            z: p.z,
            role: 'pip',
            charIndex,
            wordIndex,
            sizeFactor: 0.62 * ovScale,
            accentOverride: ovAccent,
          });
        }

        // If an individual glyph has a custom offset, emit dedicated local anchor endpoints
        if (ovOffX !== 0 || ovOffY !== 0 || ovOffZ !== 0 || ovAccent) {
          pushStar({
            x: p1.x,
            y: p1.y,
            z: p1.z,
            role: 'anchor',
            charIndex,
            wordIndex,
            sizeFactor: 0.98 * ovScale,
            accentOverride: ovAccent,
          });
          pushStar({
            x: p2.x,
            y: p2.y,
            z: p2.z,
            role: 'anchor',
            charIndex,
            wordIndex,
            sizeFactor: 0.98 * ovScale,
            accentOverride: ovAccent,
          });
        }

        const labelPos = pt(0.5, g.shape === 'triangle-down' ? 0.24 : -0.34);
        labels.push({
          x: labelPos.x,
          y: labelPos.y,
          z: labelPos.z,
          char: edge.char,
          order: edge.index + 1,
          wordIndex,
          charIndex,
        });

        glyphs.push({
          charIndex,
          wordIndex,
          edgeIndex: edge.index,
          orderInWord: edge.index + 1,
          char: edge.char,
          word: diagram.word,
          glyphDef: edge.glyph,
          center: [
            (p1.x + p2.x) * 0.5,
            (p1.y + p2.y) * 0.5,
            (p1.z + p2.z) * 0.5,
          ],
          radius: Math.max(0.55, flen * 0.58),
          starIndices: glyphStarIndices,
          segmentIndices: glyphSegmentIndices,
        });
      }

      // Add unique anchor stars for each node in the word
      diagram.nodes.forEach((node, nIdx) => {
        const p = nodePos3D[nIdx];
        const birthIdx =
          nodeBirthChar.get(node.id) ?? Math.max(0, globalCharIndex - 1);
        stars.push({
          x: p.x,
          y: p.y,
          z: p.z,
          role: node.isRoot ? 'root' : 'anchor',
          charIndex: birthIdx,
          wordIndex,
          sizeFactor: node.isRoot ? 1.28 : 1.0,
        });
      });

      // Add subtle celestial cadence marker if followed by punctuation
      if (cell.trailingPunct) {
        const markerX = cellCenterX + cell.width * 0.5 + gapX * 0.36;
        const markerY = cellCenterY - 0.12 * wordScale;
        const markerZ = wordZ;
        punctuationMarkers.push({
          x: markerX,
          y: markerY,
          z: markerZ,
          symbol: cell.trailingPunct.symbol,
          isSentenceEnd: cell.trailingPunct.isSentenceEnd,
          sentenceIndex: cell.sentenceIndex,
        });
        stars.push({
          x: markerX,
          y: markerY,
          z: markerZ,
          role: 'cadence',
          charIndex: Math.max(0, globalCharIndex - 1),
          wordIndex,
          sizeFactor: cell.trailingPunct.isSentenceEnd ? 0.58 : 0.44,
        });
      }
    });
  });

  // Compute bounding sphere radius for framing & click hitboxes
  let maxDistSq = 1.5 * 1.5;
  for (const s of stars) {
    const d2 = s.x * s.x + s.y * s.y + s.z * s.z;
    if (d2 > maxDistSq) maxDistSq = d2;
  }

  const distinctSentences = new Set(wordCells.map((c) => c.sentenceIndex)).size;

  return {
    words,
    tokens,
    sentenceCount: distinctSentences,
    diagrams,
    stars,
    segments,
    labels,
    glyphs,
    punctuationMarkers,
    totalChars: globalCharIndex,
    radius: Math.sqrt(maxDistSq) + 0.8,
    cursorTip: lastTip,
  };
}
