import { describe, expect, it } from 'vitest';
import {
  buildMessageGeometry3D,
  splitAstronymicWords,
  tokenizeAstronymicText,
} from '../astronymicGeometry3d';
import {
  computeNextCelestialPosition,
  replaceLetterAtCharIndex,
  UniverseMessage,
} from '../messages';

describe('Astronymic 3D Canonical Geometry & Orientation', () => {
  it('keeps B pointing strictly UP (+Y) and C pointing strictly DOWN (-Y)', () => {
    const geomB = buildMessageGeometry3D('B', 'linear', 0, 1);
    const anchorsB = geomB.stars.filter(
      (s) => s.role === 'root' || s.role === 'anchor'
    );
    const peakB = geomB.stars.find((s) => s.role === 'peak');
    const avgBaseB =
      anchorsB.reduce((sum, s) => sum + s.y, 0) / anchorsB.length;
    expect(peakB).toBeDefined();
    expect(peakB!.y).toBeGreaterThan(avgBaseB);

    const geomC = buildMessageGeometry3D('C', 'linear', 0, 1);
    const anchorsC = geomC.stars.filter(
      (s) => s.role === 'root' || s.role === 'anchor'
    );
    const peakC = geomC.stars.find((s) => s.role === 'peak');
    const avgBaseC =
      anchorsC.reduce((sum, s) => sum + s.y, 0) / anchorsC.length;
    expect(peakC).toBeDefined();
    expect(peakC!.y).toBeLessThan(avgBaseC);
  });

  it('keeps G three-star pips below (-Y) and Z three-star pips above (+Y)', () => {
    const geomG = buildMessageGeometry3D('G', 'linear', 0, 1);
    const anchorsG = geomG.stars.filter(
      (s) => s.role === 'root' || s.role === 'anchor'
    );
    const avgG = anchorsG.reduce((s, p) => s + p.y, 0) / anchorsG.length;
    const pipsG = geomG.stars.filter((s) => s.role === 'pip');
    expect(pipsG).toHaveLength(3);
    pipsG.forEach((p) => expect(p.y).toBeLessThan(avgG));

    const geomZ = buildMessageGeometry3D('Z', 'linear', 0, 1);
    const anchorsZ = geomZ.stars.filter(
      (s) => s.role === 'root' || s.role === 'anchor'
    );
    const avgZ = anchorsZ.reduce((s, p) => s + p.y, 0) / anchorsZ.length;
    const pipsZ = geomZ.stars.filter((s) => s.role === 'pip');
    expect(pipsZ).toHaveLength(3);
    pipsZ.forEach((p) => expect(p.y).toBeGreaterThan(avgZ));
  });

  it('preserves canonical H trapezoid, V double line, and W double slash shapes', () => {
    const geomH = buildMessageGeometry3D('H', 'linear', 0, 1);
    expect(geomH.stars.filter((s) => s.role === 'peak')).toHaveLength(2);

    const geomV = buildMessageGeometry3D('V', 'linear', 0, 1);
    expect(geomV.segments.filter((s) => s.kind === 'primary')).toHaveLength(2);

    const geomW = buildMessageGeometry3D('W', 'linear', 0, 1);
    expect(geomW.segments.filter((s) => s.kind === 'primary')).toHaveLength(1);
    expect(geomW.segments.filter((s) => s.kind === 'slash')).toHaveLength(2);
  });
});

describe('Multi-Sentence Tokenization, Level 3 Glyphs & Overrides', () => {
  it('preserves sentence boundaries and punctuation cadence markers', () => {
    const tokens = tokenizeAstronymicText('Orion, Lyra. We remain!');
    expect(splitAstronymicWords('Orion, Lyra. We remain!')).toEqual([
      'ORION',
      'LYRA',
      'WE',
      'REMAIN',
    ]);
    const punct = tokens.filter((t) => t.kind === 'punctuation');
    expect(punct).toHaveLength(3);

    const geom = buildMessageGeometry3D('Orion, Lyra. We remain!', 'branching');
    expect(geom.sentenceCount).toBe(2);
    expect(geom.punctuationMarkers).toHaveLength(3);
    expect(geom.stars.filter((s) => s.role === 'cadence')).toHaveLength(3);
  });

  it('produces per-glyph Level 3 metadata and applies local overrides cleanly', () => {
    const base = buildMessageGeometry3D('SHARK', 'branching', 0, 1);
    expect(base.glyphs.map((g) => g.char)).toEqual(['S', 'H', 'A', 'R', 'K']);

    const overridden = buildMessageGeometry3D('SHARK', 'branching', 0, 1, {
      2: { offset: [0.5, -0.4, 0.2], scale: 1.2, accent: 'amber' },
    });
    expect(overridden.glyphs[2].center[0]).toBeCloseTo(
      base.glyphs[2].center[0] + 0.5,
      4
    );
    expect(overridden.glyphs[2].center[1]).toBeCloseTo(
      base.glyphs[2].center[1] - 0.4,
      4
    );
    const tintedStars = overridden.stars.filter(
      (s) => s.charIndex === 2 && s.accentOverride === 'amber'
    );
    expect(tintedStars.length).toBeGreaterThan(0);
  });

  it('replaces an individual letter by charIndex without disturbing punctuation', () => {
    expect(replaceLetterAtCharIndex('ORION, LYRA.', 5, 'M')).toBe(
      'ORION, MYRA.'
    );
    expect(replaceLetterAtCharIndex('A. B!', 1, 'Z')).toBe('A. Z!');
  });

  it('computes non-overlapping 3D positions for newly placed celestial objects', () => {
    const existing: UniverseMessage[] = [
      {
        id: 'm1',
        title: 'One',
        text: 'SHARK',
        cluster: 'personal',
        layoutMode: 'branching',
        seedOffset: 0,
        position: [-2, 12, 4],
        createdAt: 1,
        isUserCreated: true,
        accent: 'celestial',
        discovered: true,
      },
    ];
    const nextPos = computeNextCelestialPosition('personal', existing);
    const dist = Math.hypot(
      nextPos[0] - existing[0].position[0],
      nextPos[1] - existing[0].position[1],
      nextPos[2] - existing[0].position[2]
    );
    expect(dist).toBeGreaterThanOrEqual(3.5);
  });
});
