/**
 * Isolated Sentiment-to-Energy Engine (Stage 4)
 *
 * Strictly analyzes composition text only — never profiles or judges authors.
 * Produces continuous energy (-1.0 to +1.0), explicit confidence (0.0 to 1.0),
 * valenceMix (0.0 to 1.0), a non-judgmental sentiment class, and a transparent
 * artistic rationale explaining how the text was interpreted.
 */

export type SentimentClass =
  | 'positive'
  | 'negative'
  | 'neutral'
  | 'mixed'
  | 'uncertain';

export type EnergySource = 'linguistic' | 'gemini';

export interface EnergyReading {
  energy: number; // -1.0 (dense gravity) .. +1.0 (radiant buoyancy)
  confidence: number; // 0.0 .. 1.0
  valenceMix: number; // 0.0 .. 1.0 (simultaneous bright & dense tension)
  sentimentClass: SentimentClass;
  rationale: string;
  signals: string[];
  source: EnergySource;
}

export interface EnergyVisualProfile {
  label: string;
  energyTintHex: string;
  secondaryTintHex: string;
  tintBlend: number; // 0.0 .. 0.65 (subtle shift preserving visitor's chosen palette)
  luminosityMultiplier: number; // 0.88 .. 1.28
  haloMultiplier: number; // 0.85 .. 1.38
  pulseSpeed: number; // radians/sec multiplier
  pulseAmplitude: number; // 0.06 .. 0.24
  fluxDirection: number; // -1 (inward pull) .. 0 (orbit) .. +1 (buoyant rise)
  fluxIntensity: number; // 0.2 .. 1.0
  particleCount: number; // 8 .. 28 subtle energy motes per constellation
}

const POSITIVE_LEXICON: Record<string, number> = {
  // Radiant, buoyant, serene, affirmative words
  light: 0.62,
  starlight: 0.72,
  sunlight: 0.74,
  dawn: 0.66,
  sunrise: 0.74,
  morning: 0.42,
  bloom: 0.72,
  blossom: 0.74,
  hope: 0.82,
  hopeful: 0.8,
  joy: 0.9,
  joyful: 0.88,
  love: 0.92,
  loved: 0.86,
  loving: 0.88,
  beloved: 0.86,
  warm: 0.62,
  warmth: 0.68,
  peace: 0.8,
  peaceful: 0.78,
  calm: 0.56,
  serene: 0.68,
  serenity: 0.72,
  stillness: 0.42,
  remain: 0.48,
  endure: 0.54,
  dream: 0.58,
  dreams: 0.58,
  bright: 0.7,
  radiant: 0.82,
  luminous: 0.74,
  glow: 0.62,
  glowing: 0.66,
  shine: 0.74,
  shining: 0.76,
  spark: 0.58,
  grace: 0.76,
  wonder: 0.78,
  wonderful: 0.84,
  gentle: 0.62,
  tender: 0.64,
  kind: 0.72,
  kindness: 0.78,
  alive: 0.74,
  breathe: 0.56,
  home: 0.64,
  belong: 0.68,
  together: 0.72,
  free: 0.68,
  freedom: 0.74,
  trust: 0.68,
  solace: 0.66,
  horizon: 0.46,
  happy: 0.86,
  happiness: 0.88,
  smile: 0.74,
  laugh: 0.78,
  laughter: 0.8,
  thank: 0.72,
  thanks: 0.72,
  grateful: 0.82,
  gratitude: 0.82,
  beauty: 0.78,
  beautiful: 0.82,
  harmony: 0.78,
  harmonic: 0.72,
  open: 0.42,
  rise: 0.64,
  rising: 0.66,
  ascend: 0.68,
  awaken: 0.68,
  begin: 0.48,
  beginning: 0.52,
  welcome: 0.7,
  mercy: 0.64,
  safe: 0.62,
  shelter: 0.58,
  sweet: 0.64,
  song: 0.56,
  sing: 0.62,
  wings: 0.58,
  clarity: 0.66,
  clear: 0.46,
  heal: 0.74,
  healing: 0.76,
  golden: 0.62,
  forever: 0.52,
  courage: 0.74,
  brave: 0.72,
  faith: 0.66,
  delight: 0.86,
  adore: 0.84,
  bliss: 0.9,
  cherish: 0.82,
  friend: 0.68,
  friends: 0.68,
  gift: 0.66,
  miracle: 0.82,
  bless: 0.74,
  blessed: 0.76,
  good: 0.62,
  great: 0.68,
  best: 0.74,
  true: 0.54,
  truth: 0.54,
  pure: 0.58,
  fresh: 0.54,
  spring: 0.56,
  summer: 0.54,
  oasis: 0.66,
  sanctuary: 0.72,
  starborn: 0.64,
  celestial: 0.54,
  guide: 0.52,
  compassion: 0.82,
  wish: 0.56,
  triumph: 0.78,
  victory: 0.74,
  celebrate: 0.8,
  create: 0.58,
  flourish: 0.76,
  thrive: 0.76,
  sparkle: 0.68,
  vivid: 0.58,
  soul: 0.46,
  heart: 0.56,
};

const NEGATIVE_LEXICON: Record<string, number> = {
  // Dense, turbulent, melancholic, intense, heavy words
  eclipse: -0.44,
  umbra: -0.52,
  shadow: -0.52,
  shadows: -0.54,
  shadowed: -0.56,
  night: -0.34,
  midnight: -0.36,
  dark: -0.52,
  darkness: -0.66,
  void: -0.68,
  abyss: -0.76,
  grief: -0.9,
  sorrow: -0.86,
  mourn: -0.82,
  mourning: -0.82,
  longing: -0.52,
  ache: -0.74,
  aching: -0.74,
  pain: -0.82,
  painful: -0.84,
  hurt: -0.76,
  hurting: -0.78,
  scar: -0.64,
  scars: -0.64,
  wound: -0.74,
  bleed: -0.76,
  storm: -0.58,
  stormy: -0.6,
  tempest: -0.64,
  thunder: -0.42,
  ash: -0.58,
  ashes: -0.62,
  burn: -0.54,
  burning: -0.56,
  broken: -0.8,
  shatter: -0.78,
  shattered: -0.82,
  fracture: -0.68,
  ruin: -0.78,
  ruins: -0.68,
  collapse: -0.76,
  wreck: -0.74,
  lost: -0.68,
  alone: -0.66,
  lonely: -0.76,
  loneliness: -0.78,
  abandoned: -0.84,
  forsaken: -0.86,
  forgotten: -0.7,
  cold: -0.48,
  frost: -0.38,
  winter: -0.36,
  fear: -0.82,
  afraid: -0.78,
  terror: -0.9,
  dread: -0.84,
  haunt: -0.66,
  haunted: -0.68,
  anger: -0.84,
  angry: -0.82,
  rage: -0.92,
  fury: -0.88,
  furious: -0.86,
  hate: -0.92,
  hatred: -0.94,
  bitter: -0.74,
  cruel: -0.84,
  hostile: -0.8,
  venom: -0.82,
  fall: -0.44,
  falling: -0.46,
  fade: -0.48,
  fading: -0.52,
  wither: -0.68,
  hollow: -0.66,
  empty: -0.66,
  heavy: -0.54,
  burden: -0.7,
  tear: -0.56,
  tears: -0.66,
  weep: -0.74,
  weeping: -0.76,
  cry: -0.64,
  crying: -0.68,
  scream: -0.74,
  grave: -0.68,
  death: -0.82,
  dead: -0.78,
  dying: -0.84,
  end: -0.36,
  ending: -0.42,
  despair: -0.92,
  hopeless: -0.9,
  bleak: -0.74,
  drown: -0.8,
  drowning: -0.82,
  sink: -0.58,
  sinking: -0.64,
  regret: -0.74,
  doubt: -0.56,
  tired: -0.52,
  weary: -0.6,
  exhausted: -0.68,
  melancholy: -0.72,
  tragic: -0.82,
  tragedy: -0.84,
  doom: -0.84,
  doomed: -0.86,
  misery: -0.9,
  agony: -0.92,
  anguish: -0.9,
  sad: -0.76,
  sadness: -0.8,
  bad: -0.58,
  worse: -0.68,
  worst: -0.78,
  fail: -0.68,
  failed: -0.7,
  failure: -0.74,
  trap: -0.64,
  trapped: -0.74,
  cage: -0.62,
  silence: -0.28,
  silent: -0.24,
  nevermore: -0.72,
  ghost: -0.46,
  chaos: -0.62,
  cursed: -0.76,
  curse: -0.74,
};

const NEUTRAL_LEXICON = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'her', 'was',
  'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'man', 'new',
  'now', 'old', 'see', 'two', 'way', 'who', 'did', 'its', 'let', 'put', 'say',
  'she', 'too', 'use', 'this', 'that', 'with', 'have', 'from', 'they', 'will',
  'what', 'when', 'make', 'like', 'time', 'just', 'know', 'take', 'into',
  'year', 'your', 'some', 'them', 'than', 'then', 'look', 'only', 'come',
  'over', 'also', 'back', 'after', 'work', 'first', 'well', 'even', 'want',
  'give', 'most', 'here', 'there', 'where', 'we', 'i', 'me', 'my', 'us', 'it',
  'in', 'on', 'at', 'to', 'of', 'by', 'as', 'be', 'is', 'am', 'or', 'an', 'a',
  // Concrete, astronomical, natural, & directional vocabulary
  'north', 'south', 'east', 'west', 'wind', 'shark', 'orion', 'lyra', 'voyager',
  'meridian', 'solstice', 'equinox', 'star', 'stars', 'moon', 'sun', 'planet',
  'orbit', 'comet', 'nebula', 'galaxy', 'cosmos', 'space', 'sky', 'earth',
  'sea', 'ocean', 'river', 'water', 'stone', 'rock', 'iron', 'silver', 'glass',
  'wood', 'tree', 'forest', 'field', 'mountain', 'valley', 'road', 'path',
  'bridge', 'door', 'window', 'house', 'tower', 'city', 'ship', 'sail', 'compass',
  'clock', 'hour', 'minute', 'moment', 'book', 'page', 'paper', 'ink', 'letter',
  'word', 'words', 'name', 'names', 'sign', 'signal', 'mark', 'line', 'circle',
  'point', 'mirror', 'echo', 'voice', 'hand', 'eye', 'eyes', 'blue', 'white',
  'black', 'red', 'green', 'grey', 'gray', 'quiet', 'slow', 'fast', 'deep',
  'far', 'near', 'high', 'low', 'long', 'short', 'wide', 'narrow', 'still',
  'today', 'tomorrow', 'yesterday', 'always', 'drift', 'drifting', 'bearing',
  'zero', 'seven', 'three', 'four', 'five', 'six', 'eight', 'nine', 'ten',
  'anchor', 'vessel', 'chart', 'map', 'glyph', 'rune', 'cipher', 'constellation',
  'wanderer', 'traveler', 'watcher', 'watchers', 'keeper', 'archive', 'belt',
  'peak', 'trapezoid', 'fork', 'chain', 'ring', 'axis', 'plane', 'wave',
]);

const NEGATORS = new Set([
  'not',
  'no',
  'never',
  'neither',
  'nor',
  'without',
  'hardly',
  'scarcely',
  'none',
  'cannot',
  'cant',
  'dont',
  'doesnt',
  'didnt',
  'wont',
  'isnt',
  'arent',
  'wasnt',
  'werent',
]);

const INTENSIFIERS = new Set([
  'very',
  'deeply',
  'truly',
  'utterly',
  'purely',
  'fiercely',
  'endless',
  'endlessly',
  'forever',
  'always',
  'so',
  'completely',
  'entirely',
  'profoundly',
  'immensely',
  'eternally',
]);

const HEDGES = new Set([
  'maybe',
  'perhaps',
  'possibly',
  'almost',
  'barely',
  'slightly',
  'faintly',
  'somewhat',
  'uncertain',
  'unsure',
  'wonder',
  'if',
]);

const CONTRASTIVES = new Set([
  'but',
  'yet',
  'though',
  'although',
  'however',
  'despite',
  'while',
  'still',
]);

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/**
 * Deterministic linguistic analysis of composition text.
 * Always scoped strictly to the text itself; never judges or profiles visitors.
 */
export function analyzeTextEnergyDeterministic(rawText: string): EnergyReading {
  const trimmed = String(rawText ?? '').trim();
  const lettersOnly = trimmed.replace(/[^a-zA-Z]/g, '');

  if (lettersOnly.length === 0) {
    return {
      energy: 0,
      confidence: 0.1,
      valenceMix: 0,
      sentimentClass: 'uncertain',
      rationale: 'No legible linguistic cues present yet.',
      signals: ['awaiting text'],
      source: 'linguistic',
    };
  }

  if (lettersOnly.length === 1) {
    return {
      energy: 0,
      confidence: 0.14,
      valenceMix: 0,
      sentimentClass: 'uncertain',
      rationale:
        'A single loose glyph holds open symbolic potential without fixed emotional polarity.',
      signals: ['single glyph'],
      source: 'linguistic',
    };
  }

  const rawTokens = trimmed
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^a-z]+/)
    .filter(Boolean);

  const hasExclamation = /!/.test(trimmed);
  const hasQuestion = /\?/.test(trimmed);
  const hasEllipsis = /\.{2,}|…/.test(trimmed);

  let posTotal = 0;
  let negTotal = 0;
  let valenceHits = 0;
  let neutralHits = 0;
  let unknownHits = 0;
  let hedgeCount = 0;
  let hasNegationShift = false;
  let hasContrast = false;

  const matchedPositive: string[] = [];
  const matchedNegative: string[] = [];

  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    if (CONTRASTIVES.has(tok)) hasContrast = true;
    if (HEDGES.has(tok)) hedgeCount++;

    let baseScore = 0;
    if (tok in POSITIVE_LEXICON) {
      baseScore = POSITIVE_LEXICON[tok];
    } else if (tok in NEGATIVE_LEXICON) {
      baseScore = NEGATIVE_LEXICON[tok];
    } else if (NEUTRAL_LEXICON.has(tok)) {
      neutralHits++;
      continue;
    } else if (NEGATORS.has(tok) || INTENSIFIERS.has(tok) || HEDGES.has(tok)) {
      neutralHits++;
      continue;
    } else {
      unknownHits++;
      continue;
    }

    // Check 2-token lookback for negation & modifiers
    const prev1 = i > 0 ? rawTokens[i - 1] : '';
    const prev2 = i > 1 ? rawTokens[i - 2] : '';

    let score = baseScore;
    if (INTENSIFIERS.has(prev1) || INTENSIFIERS.has(prev2)) {
      score *= 1.24;
    }
    if (HEDGES.has(prev1)) {
      score *= 0.72;
    }
    if (NEGATORS.has(prev1) || NEGATORS.has(prev2)) {
      score = -score * 0.68;
      hasNegationShift = true;
    }

    valenceHits++;
    if (score > 0) {
      posTotal += score;
      if (matchedPositive.length < 3) matchedPositive.push(tok);
    } else if (score < 0) {
      negTotal += Math.abs(score);
      if (matchedNegative.length < 3) matchedNegative.push(tok);
    }
  }

  const totalTokens = Math.max(1, rawTokens.length);
  const recognizedRatio = (valenceHits + neutralHits) / totalTokens;
  const totalMagnitude = posTotal + negTotal;

  const signals: string[] = [];
  if (matchedPositive.length > 0) {
    signals.push(`bright cues: ${matchedPositive.join(', ')}`);
  }
  if (matchedNegative.length > 0) {
    signals.push(`dense cues: ${matchedNegative.join(', ')}`);
  }
  if (hasNegationShift) signals.push('negation inversion');
  if (hasContrast && posTotal > 0 && negTotal > 0) {
    signals.push('contrastive tension');
  }
  if (hasQuestion) signals.push('open inquiry (?)');
  if (hasExclamation) signals.push('heightened emphasis (!)');
  if (hasEllipsis) signals.push('suspended cadence (...)');

  // Case 1: Primarily unrecognized / invented / cryptic words
  if (valenceHits === 0 && recognizedRatio < 0.45) {
    const conf = round3(clamp(0.18 + recognizedRatio * 0.22, 0.16, 0.34));
    return {
      energy: 0,
      confidence: conf,
      valenceMix: 0,
      sentimentClass: 'uncertain',
      rationale:
        'Unfamiliar, proper-noun, or invented phrasing reads as open-ended with low interpretive certainty.',
      signals: signals.length > 0 ? signals.slice(0, 4) : ['invented or proper phrasing'],
      source: 'linguistic',
    };
  }

  // Case 2: Recognized descriptive language with no strong emotional polarity
  if (valenceHits === 0) {
    const conf = round3(
      clamp(
        0.48 + recognizedRatio * 0.22 - (hasQuestion ? 0.08 : 0) - hedgeCount * 0.05,
        0.32,
        0.74
      )
    );
    return {
      energy: 0,
      confidence: conf,
      valenceMix: 0,
      sentimentClass: 'neutral',
      rationale:
        'Descriptive or observational phrasing rests in steady equilibrium without strong emotional pull.',
      signals: signals.length > 0 ? signals.slice(0, 4) : ['balanced phrasing'],
      source: 'linguistic',
    };
  }

  // Compute continuous net energy (-1..+1) and dual-valence mix (0..1)
  const rawNet = (posTotal - negTotal) / (totalMagnitude + 0.45);
  const punctBoost = hasExclamation ? 1.12 : hasQuestion ? 0.9 : 1.0;
  const energy = round3(clamp(rawNet * punctBoost, -1, 1));

  const minSide = Math.min(posTotal, negTotal);
  const maxSide = Math.max(posTotal, negTotal);
  const valenceMix = round3(
    maxSide > 0 ? clamp((minSide / maxSide) * (hasContrast ? 1.15 : 1.0), 0, 1) : 0
  );

  // Determine sentiment class honestly
  let sentimentClass: SentimentClass;
  if (posTotal >= 0.32 && negTotal >= 0.32 && valenceMix >= 0.38) {
    sentimentClass = 'mixed';
  } else if (Math.abs(energy) < 0.16) {
    sentimentClass = unknownHits > neutralHits ? 'uncertain' : 'neutral';
  } else if (energy > 0) {
    sentimentClass = 'positive';
  } else {
    sentimentClass = 'negative';
  }

  // Confidence reflects density of emotional cues, text recognition, and absence of ambiguity
  const baseConf =
    0.44 +
    Math.min(0.32, valenceHits * 0.12) +
    recognizedRatio * 0.16 -
    (sentimentClass === 'mixed' ? 0.08 : 0) -
    hedgeCount * 0.07 -
    (hasQuestion ? 0.06 : 0) -
    (hasEllipsis ? 0.04 : 0);

  const confidence = round3(clamp(baseConf, 0.22, 0.92));

  let rationale: string;
  if (sentimentClass === 'mixed') {
    rationale =
      'The wording holds both radiant uplift and dense gravity together in expressive tension.';
  } else if (sentimentClass === 'positive') {
    rationale =
      energy >= 0.55
        ? 'The wording carries strong radiant buoyancy and luminous warmth.'
        : 'The wording leans gently toward openness, warmth, and lift.';
  } else if (sentimentClass === 'negative') {
    rationale =
      energy <= -0.55
        ? 'The wording carries deep gravitational weight and intense contrast.'
        : 'The wording leans toward quiet shadow, longing, or inward pull.';
  } else if (sentimentClass === 'uncertain') {
    rationale =
      'Subtle or ambiguous phrasing leaves this constellation open to multiple readings.';
  } else {
    rationale =
      'The phrasing balances close to center, drifting in calm equilibrium.';
  }

  return {
    energy,
    confidence,
    valenceMix,
    sentimentClass,
    rationale,
    signals: signals.slice(0, 4),
    source: 'linguistic',
  };
}

export function normalizeEnergyReading(
  raw: Partial<EnergyReading> | null | undefined,
  fallbackText: string
): EnergyReading {
  if (!raw || typeof raw !== 'object') {
    return analyzeTextEnergyDeterministic(fallbackText);
  }
  const validClasses: SentimentClass[] = [
    'positive',
    'negative',
    'neutral',
    'mixed',
    'uncertain',
  ];
  const sentimentClass = validClasses.includes(
    raw.sentimentClass as SentimentClass
  )
    ? (raw.sentimentClass as SentimentClass)
    : 'neutral';

  const energy =
    typeof raw.energy === 'number' && Number.isFinite(raw.energy)
      ? round3(clamp(raw.energy, -1, 1))
      : 0;
  const confidence =
    typeof raw.confidence === 'number' && Number.isFinite(raw.confidence)
      ? round3(clamp(raw.confidence, 0, 1))
      : 0.4;
  const valenceMix =
    typeof raw.valenceMix === 'number' && Number.isFinite(raw.valenceMix)
      ? round3(clamp(raw.valenceMix, 0, 1))
      : 0;

  return {
    energy,
    confidence,
    valenceMix,
    sentimentClass,
    rationale:
      typeof raw.rationale === 'string' && raw.rationale.trim()
        ? raw.rationale.trim().slice(0, 220)
        : analyzeTextEnergyDeterministic(fallbackText).rationale,
    signals: Array.isArray(raw.signals)
      ? raw.signals
          .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          .map((s) => s.trim().slice(0, 48))
          .slice(0, 4)
      : [],
    source: raw.source === 'gemini' ? 'gemini' : 'linguistic',
  };
}

export function getSentimentDisplayLabel(cls: SentimentClass): string {
  switch (cls) {
    case 'positive':
      return 'Buoyant';
    case 'negative':
      return 'Gravitational';
    case 'mixed':
      return 'Dual Current';
    case 'uncertain':
      return 'Open / Uncertain';
    case 'neutral':
    default:
      return 'Equilibrium';
  }
}

/**
 * Translates continuous text energy into restrained celestial light, hue nuance,
 * and particle flux parameters for Three.js rendering.
 */
export function getEnergyVisualProfile(
  reading: Pick<
    EnergyReading,
    'energy' | 'confidence' | 'valenceMix' | 'sentimentClass'
  >
): EnergyVisualProfile {
  const e = clamp(reading.energy ?? 0, -1, 1);
  const conf = clamp(reading.confidence ?? 0.35, 0, 1);
  const mix = clamp(reading.valenceMix ?? 0, 0, 1);
  const absE = Math.abs(e);
  const weight = 0.35 + conf * 0.65;

  if (reading.sentimentClass === 'mixed' || mix >= 0.45) {
    return {
      label: getSentimentDisplayLabel('mixed'),
      energyTintHex: '#e6cfaa',
      secondaryTintHex: '#a58ce0',
      tintBlend: clamp(0.28 + mix * 0.25, 0.2, 0.55),
      luminosityMultiplier: 1.06 + mix * 0.14,
      haloMultiplier: 1.08 + mix * 0.24,
      pulseSpeed: 1.55,
      pulseAmplitude: 0.17,
      fluxDirection: 0,
      fluxIntensity: clamp(0.5 + mix * 0.45, 0.4, 0.95),
      particleCount: 22,
    };
  }

  if (reading.sentimentClass === 'positive' || e > 0.16) {
    return {
      label: getSentimentDisplayLabel('positive'),
      energyTintHex: '#f2dfb8',
      secondaryTintHex: '#bcd9fa',
      tintBlend: clamp((0.18 + absE * 0.42) * weight, 0.12, 0.58),
      luminosityMultiplier: 1.05 + absE * 0.22 * weight,
      haloMultiplier: 1.06 + absE * 0.3 * weight,
      pulseSpeed: 1.25 + absE * 0.45,
      pulseAmplitude: 0.11 + absE * 0.08,
      fluxDirection: 1,
      fluxIntensity: clamp(0.35 + absE * 0.6 * weight, 0.25, 0.95),
      particleCount: Math.round(14 + absE * 12),
    };
  }

  if (reading.sentimentClass === 'negative' || e < -0.16) {
    return {
      label: getSentimentDisplayLabel('negative'),
      energyTintHex: '#967fd8',
      secondaryTintHex: '#c07a92',
      tintBlend: clamp((0.2 + absE * 0.44) * weight, 0.14, 0.6),
      luminosityMultiplier: 0.94 + absE * 0.18 * weight,
      haloMultiplier: 1.04 + absE * 0.28 * weight,
      pulseSpeed: 0.72 + absE * 0.25,
      pulseAmplitude: 0.14 + absE * 0.09,
      fluxDirection: -1,
      fluxIntensity: clamp(0.38 + absE * 0.58 * weight, 0.28, 0.95),
      particleCount: Math.round(14 + absE * 12),
    };
  }

  if (reading.sentimentClass === 'uncertain') {
    return {
      label: getSentimentDisplayLabel('uncertain'),
      energyTintHex: '#b8d3e8',
      secondaryTintHex: '#99aec7',
      tintBlend: 0.16,
      luminosityMultiplier: 0.96,
      haloMultiplier: 0.92,
      pulseSpeed: 0.68,
      pulseAmplitude: 0.08,
      fluxDirection: 0,
      fluxIntensity: 0.26,
      particleCount: 10,
    };
  }

  // Neutral equilibrium
  return {
    label: getSentimentDisplayLabel('neutral'),
    energyTintHex: '#c6daf5',
    secondaryTintHex: '#9cbbe6',
    tintBlend: 0.12,
    luminosityMultiplier: 1.0,
    haloMultiplier: 1.0,
    pulseSpeed: 0.92,
    pulseAmplitude: 0.09,
    fluxDirection: 0,
    fluxIntensity: 0.3,
    particleCount: 12,
  };
}
