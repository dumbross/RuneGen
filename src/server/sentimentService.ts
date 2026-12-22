import { GoogleGenAI } from '@google/genai';
import {
  analyzeTextEnergyDeterministic,
  normalizeEnergyReading,
  type EnergyReading,
} from '../universe/sentimentEnergy.ts';

let cachedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env['GEMINI_API_KEY']?.trim();
  if (!apiKey) return null;
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

const SYSTEM_INSTRUCTION = [
  'You are an isolated poetic text-energy analyzer for a celestial typography artwork.',
  'Analyze ONLY the literal and poetic emotional tone of the provided text snippet.',
  'NEVER profile, address, or judge the author.',
  'NEVER classify anything as good vs. bad; frame positive energy as buoyant/warm/open and negative energy as gravitational/dense/melancholic/intense.',
  'If the text is a single letter, proper name, cipher, or invented/ambiguous fragment, honestly return sentimentClass "uncertain" with low confidence (0.12 to 0.35).',
  'If the text mixes contrasting emotions (e.g. bittersweet longing, hopeful grief, bright storm), return sentimentClass "mixed" with high valenceMix (0.5 to 1.0).',
  'Return strictly valid JSON matching the schema. Keep rationale to one brief, non-judgmental sentence under 150 characters.',
].join(' ');

const ENERGY_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    energy: {
      type: 'number',
      description:
        'Continuous emotional energy from -1.0 (dense/gravitational/melancholic/intense) through 0.0 (equilibrium) to +1.0 (buoyant/warm/radiant).',
    },
    confidence: {
      type: 'number',
      description:
        'Interpretive certainty from 0.0 (opaque/invented/single glyph) to 1.0 (unmistakable emotional phrasing).',
    },
    valenceMix: {
      type: 'number',
      description:
        'Degree of simultaneous bright and dense currents from 0.0 (unidirectional) to 1.0 (strong bittersweet/dual tension).',
    },
    sentimentClass: {
      type: 'string',
      enum: ['positive', 'negative', 'neutral', 'mixed', 'uncertain'],
    },
    rationale: {
      type: 'string',
      description:
        'One brief, non-judgmental sentence explaining how the text itself was interpreted.',
    },
    signals: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 3 short linguistic cues observed in the text.',
    },
  },
  required: [
    'energy',
    'confidence',
    'valenceMix',
    'sentimentClass',
    'rationale',
    'signals',
  ],
};

export function isGeminiEnrichmentAvailable(): boolean {
  return Boolean(process.env['GEMINI_API_KEY']?.trim());
}

/**
 * Explicit Gemini nuance reading via Interactions API (`gemini-helium`).
 * Propagates missing-key or upstream errors transparently to the caller.
 */
export async function enrichCompositionEnergyWithGemini(
  rawText: string
): Promise<EnergyReading> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      'Nuance enrichment requires a configured GEMINI_API_KEY in Settings > Secrets.'
    );
  }

  const trimmed = String(rawText ?? '').trim().slice(0, 500);
  if (!trimmed) {
    return analyzeTextEnergyDeterministic(trimmed);
  }

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: `Composition text:\n"""\n${trimmed}\n"""`,
    system_instruction: SYSTEM_INSTRUCTION,
    generation_config: {
      thinking_level: 'minimal',
    },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: ENERGY_RESPONSE_SCHEMA,
    },
  });

  const output = interaction.output_text?.trim();
  if (!output) {
    throw new Error('Empty response returned from nuance analysis.');
  }

  const parsed = JSON.parse(output) as Partial<EnergyReading>;
  return normalizeEnergyReading({ ...parsed, source: 'gemini' }, trimmed);
}

/**
 * Primary Stage 4 energy pipeline used when creating or editing compositions:
 * 1. Computes deterministic linguistic reading immediately.
 * 2. When GEMINI_API_KEY is available and the text has multi-letter phrasing,
 *    attempts fast `gemini-helium` nuance enrichment within a bounded timeout,
 *    clearly tagging `source: 'gemini'` vs. `'linguistic'`.
 */
export async function analyzeCompositionEnergy(
  rawText: string
): Promise<EnergyReading> {
  const baseline = analyzeTextEnergyDeterministic(rawText);
  const letters = String(rawText ?? '').replace(/[^a-zA-Z]/g, '');

  // Single loose glyphs do not need remote inference; keep honest low-confidence open reading
  if (letters.length <= 1 || !isGeminiEnrichmentAvailable()) {
    return baseline;
  }

  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('timeout')), 4500);
    });
    return await Promise.race([
      enrichCompositionEnergyWithGemini(rawText),
      timeoutPromise,
    ]);
  } catch (err) {
    console.warn(
      'Gemini nuance enrichment skipped for this publish, keeping linguistic baseline:',
      err instanceof Error ? err.message : err
    );
    return baseline;
  }
}
