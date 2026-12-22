import { describe, expect, it } from 'vitest';
import {
  analyzeTextEnergyDeterministic,
  getEnergyVisualProfile,
  getSentimentDisplayLabel,
  normalizeEnergyReading,
} from '../sentimentEnergy';

describe('sentimentEnergy engine', () => {
  it('classifies buoyant affirmative phrasing as positive with elevated energy', () => {
    const reading = analyzeTextEnergyDeterministic('STARLIGHT. WE REMAIN.');
    expect(reading.sentimentClass).toBe('positive');
    expect(reading.energy).toBeGreaterThan(0.3);
    expect(reading.confidence).toBeGreaterThan(0.5);
    expect(reading.source).toBe('linguistic');

    const joy = analyzeTextEnergyDeterministic('HOPE AND JOY AT DAWN!');
    expect(joy.sentimentClass).toBe('positive');
    expect(joy.energy).toBeGreaterThan(0.6);
  });

  it('classifies dense or melancholic phrasing as negative with gravitational energy', () => {
    const eclipse = analyzeTextEnergyDeterministic('ECLIPSE');
    expect(eclipse.sentimentClass).toBe('negative');
    expect(eclipse.energy).toBeLessThan(-0.3);

    const grief = analyzeTextEnergyDeterministic('GRIEF AND SORROW IN THE ABYSS');
    expect(grief.sentimentClass).toBe('negative');
    expect(grief.energy).toBeLessThan(-0.6);
  });

  it('recognizes dual-valence contrastive tension as mixed with high valenceMix', () => {
    const mixed1 = analyzeTextEnergyDeterministic('BITTER JOY');
    expect(mixed1.sentimentClass).toBe('mixed');
    expect(mixed1.valenceMix).toBeGreaterThanOrEqual(0.4);

    const mixed2 = analyzeTextEnergyDeterministic('LOST YET SHINING');
    expect(mixed2.sentimentClass).toBe('mixed');
    expect(mixed2.valenceMix).toBeGreaterThanOrEqual(0.4);
    expect(mixed2.signals).toContain('contrastive tension');
  });

  it('inverts polarity cleanly under negation', () => {
    const reading = analyzeTextEnergyDeterministic('NOT AFRAID');
    expect(reading.energy).toBeGreaterThan(0);
    expect(reading.sentimentClass).toBe('positive');
    expect(reading.signals).toContain('negation inversion');
  });

  it('treats descriptive observational phrases as neutral equilibrium', () => {
    const northWind = analyzeTextEnergyDeterministic('NORTH WIND');
    expect(northWind.sentimentClass).toBe('neutral');
    expect(northWind.energy).toBe(0);

    const stars = analyzeTextEnergyDeterministic('ORION, LYRA.');
    expect(stars.sentimentClass).toBe('neutral');
    expect(stars.energy).toBe(0);
  });

  it('handles single loose glyphs and invented words honestly as uncertain with low confidence', () => {
    const loose = analyzeTextEnergyDeterministic('P');
    expect(loose.sentimentClass).toBe('uncertain');
    expect(loose.confidence).toBeLessThan(0.25);
    expect(loose.energy).toBe(0);

    const invented = analyzeTextEnergyDeterministic('XYLOR QVETH');
    expect(invented.sentimentClass).toBe('uncertain');
    expect(invented.confidence).toBeLessThan(0.35);
    expect(invented.energy).toBe(0);
  });

  it('normalizes partial or out-of-range persisted readings safely', () => {
    const normalized = normalizeEnergyReading(
      {
        energy: 4.2,
        confidence: -0.5,
        valenceMix: 1.8,
        sentimentClass: 'positive',
        rationale: 'Radiant uplift.',
        signals: ['warmth'],
        source: 'gemini',
      },
      'HOPE'
    );
    expect(normalized.energy).toBe(1);
    expect(normalized.confidence).toBe(0);
    expect(normalized.valenceMix).toBe(1);
    expect(normalized.source).toBe('gemini');
  });

  it('maps each sentiment class to non-judgmental labels and distinct 3D flux directions', () => {
    expect(getSentimentDisplayLabel('positive')).toBe('Buoyant');
    expect(getSentimentDisplayLabel('negative')).toBe('Gravitational');
    expect(getSentimentDisplayLabel('mixed')).toBe('Dual Current');
    expect(getSentimentDisplayLabel('neutral')).toBe('Equilibrium');
    expect(getSentimentDisplayLabel('uncertain')).toBe('Open / Uncertain');

    const posVis = getEnergyVisualProfile(
      analyzeTextEnergyDeterministic('HOPE AND SUNLIGHT')
    );
    const negVis = getEnergyVisualProfile(
      analyzeTextEnergyDeterministic('GRIEF AND SHADOW')
    );
    const mixVis = getEnergyVisualProfile(
      analyzeTextEnergyDeterministic('BITTER JOY')
    );
    const neuVis = getEnergyVisualProfile(
      analyzeTextEnergyDeterministic('NORTH WIND')
    );

    expect(posVis.fluxDirection).toBe(1);
    expect(negVis.fluxDirection).toBe(-1);
    expect(mixVis.fluxDirection).toBe(0);
    expect(neuVis.fluxDirection).toBe(0);
    expect(posVis.luminosityMultiplier).toBeGreaterThan(1);
    expect(mixVis.particleCount).toBeGreaterThan(neuVis.particleCount);
  });
});
