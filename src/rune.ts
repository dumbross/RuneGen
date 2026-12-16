export type PixelKind = 0 | 1 | 2; // 0 = empty, 1 = tip (0x99 alpha), 2 = solid (0xFF alpha)

export class Rune {
  public static readonly WIDTH = 5;
  public static readonly HEIGHT = 7;

  private static readonly MIN_WEIGHT = 11;
  private static readonly MAX_WEIGHT = 21;

  private bitmap: boolean[][];
  private dotx = -1;
  private doty = -1;

  public hSym = false;
  public vSym = false;

  constructor(existingBitmap?: boolean[][]) {
    if (existingBitmap) {
      this.bitmap = existingBitmap.map((row) => row.slice());
      return;
    }

    let w = 0;
    this.bitmap = [];
    do {
      this.bitmap = Array.from({ length: Rune.HEIGHT }, () =>
        Array.from({ length: Rune.WIDTH }, () => false)
      );

      if (Rune.coin(5 / 7)) {
        this.random1();
      } else {
        this.random2();
      }

      w = this.getWeight();
    } while (w < Rune.MIN_WEIGHT || w > Rune.MAX_WEIGHT || !this.isConnected(w));
  }

  private random1(): void {
    const b = this.bitmap;
    b[0][0] = Rune.coin(4 / 5);
    b[0][2] = Rune.coin(4 / 5);
    b[0][4] = Rune.coin(4 / 5);

    b[3][0] = Rune.coin(4 / 5);
    b[3][2] = Rune.coin(4 / 5);
    b[3][4] = Rune.coin(4 / 5);

    b[6][0] = Rune.coin(4 / 5);
    b[6][2] = Rune.coin(4 / 5);
    b[6][4] = Rune.coin(2 / 5);

    b[0][1] = b[0][0] && b[0][2] && Rune.coin(3 / 4);
    b[0][3] = b[0][2] && b[0][4] && Rune.coin(3 / 4);

    b[1][0] = b[2][0] = b[0][0] && b[3][0] && Rune.coin(2 / 3);
    b[1][2] = b[2][2] = b[0][2] && b[3][2] && Rune.coin(1 / 4);
    b[1][4] = b[2][4] = b[0][4] && b[3][4] && Rune.coin(4 / 5);

    b[3][1] = b[3][0] && b[3][2] && Rune.coin(3 / 4);
    b[3][3] = b[3][2] && b[3][4] && Rune.coin(2 / 5);

    b[4][0] = b[5][0] = b[3][0] && b[6][0] && Rune.coin(3 / 4);
    b[4][2] = b[5][2] = b[3][2] && b[6][2] && Rune.coin(2 / 4);
    b[4][4] = b[5][4] = b[3][4] && b[6][4] && Rune.coin(3 / 4);

    b[6][1] = b[6][0] && b[6][2] && Rune.coin(4 / 5);
    b[6][3] = b[6][2] && b[6][4] && Rune.coin(4 / 5);

    if (b[4][2] && b[3][1] !== b[3][3]) {
      b[5][2] = false;
    }
  }

  private random2(): void {
    const b = this.bitmap;
    b[0][0] = Rune.coin(1 / 2);
    b[0][2] = Rune.coin(1 / 2);
    b[0][4] = Rune.coin(1 / 2);

    b[2][0] = Rune.coin(3 / 4);
    b[2][2] = Rune.coin(3 / 4);
    b[2][4] = Rune.coin(3 / 4);

    b[4][0] = Rune.coin(1 / 2);
    b[4][2] = Rune.coin(1 / 2);
    b[4][4] = Rune.coin(1 / 2);

    b[6][0] = Rune.coin(1 / 2);
    b[6][2] = Rune.coin(1 / 2);
    b[6][4] = Rune.coin(1 / 2);

    b[0][1] = b[0][0] && b[0][2] && Rune.coin(1 / 4);
    b[0][3] = b[0][2] && b[0][4] && Rune.coin(1 / 4);

    b[1][0] = b[0][0] && b[2][0] && Rune.coin(3 / 4);
    b[1][2] = b[0][2] && b[2][2] && Rune.coin(3 / 4);
    b[1][4] = b[0][4] && b[2][4] && Rune.coin(3 / 4);

    b[2][1] = b[2][0] && b[2][2] && Rune.coin(3 / 4);
    b[2][3] = b[2][2] && b[2][4] && Rune.coin(3 / 4);

    b[3][0] = b[2][0] && b[4][0] && Rune.coin(3 / 4);
    b[3][2] = b[2][2] && b[4][2] && Rune.coin(1 / 2);
    b[3][4] = b[2][4] && b[4][4] && Rune.coin(3 / 4);

    b[4][1] = b[4][2];
    b[4][3] = b[4][2];

    b[5][0] = b[4][0] && b[6][0] && Rune.coin(3 / 4);
    b[5][2] = b[4][2] && b[6][2] && Rune.coin(1 / 2);
    b[5][4] = b[4][4] && b[6][4] && Rune.coin(3 / 4);

    b[6][1] = b[6][0] && b[6][2] && Rune.coin(1 / 4);
    b[6][3] = b[6][2] && b[6][4] && Rune.coin(1 / 4);
  }

  public getPixels(): PixelKind[][] {
    const pixels: PixelKind[][] = [];
    for (let i = 0; i < Rune.HEIGHT; i++) {
      const row: PixelKind[] = [];
      for (let j = 0; j < Rune.WIDTH; j++) {
        if (!this.bitmap[i][j]) {
          row.push(0);
        } else {
          row.push(this.countNeighbours(j, i) === 1 ? 1 : 2);
        }
      }
      pixels.push(row);
    }
    return pixels;
  }

  public toKey(): string {
    let key = '';
    for (let i = 0; i < Rune.HEIGHT; i++) {
      for (let j = 0; j < Rune.WIDTH; j++) {
        key += this.bitmap[i][j] ? '1' : '0';
      }
    }
    return key;
  }

  public static fromKey(key: string): Rune | null {
    if (key.length !== Rune.WIDTH * Rune.HEIGHT) return null;
    const bitmap: boolean[][] = [];
    for (let i = 0; i < Rune.HEIGHT; i++) {
      const row: boolean[] = [];
      for (let j = 0; j < Rune.WIDTH; j++) {
        const ch = key[i * Rune.WIDTH + j];
        if (ch !== '0' && ch !== '1') return null;
        row.push(ch === '1');
      }
      bitmap.push(row);
    }
    return new Rune(bitmap);
  }

  public clone(): Rune {
    return new Rune(this.bitmap);
  }

  public togglePixel(x: number, y: number): Rune {
    const next = this.bitmap.map((row) => row.slice());
    if (y >= 0 && y < Rune.HEIGHT && x >= 0 && x < Rune.WIDTH) {
      next[y][x] = !next[y][x];
    }
    return new Rune(next);
  }

  private getWeight(): number {
    let w = 0;
    for (let i = 0; i < Rune.HEIGHT; i++) {
      for (let j = 0; j < Rune.WIDTH; j++) {
        if (this.bitmap[i][j]) w++;
      }
    }
    return w;
  }

  private isConnected(weight: number): boolean {
    let left = false;
    let right = false;
    for (let i = 0; i < Rune.HEIGHT; i++) {
      left = left || this.bitmap[i][0];
      right = right || this.bitmap[i][4];
    }
    if (!left || !right) return false;

    let top = false;
    let bottom = false;
    for (let i = 0; i < Rune.WIDTH; i++) {
      top = top || this.bitmap[0][i];
      bottom = bottom || this.bitmap[6][i];
    }
    if (!top || !bottom) return false;

    this.dotx = -1;
    this.doty = -1;
    for (let i = 0; i < Rune.HEIGHT; i++) {
      for (let j = 0; j < Rune.WIDTH; j++) {
        if (this.bitmap[i][j] && this.countNeighbours(j, i) === 0) {
          if (this.dotx === -1) {
            if (this.countNeighbours(j, i, 2) === 0) {
              return false;
            }
            this.dotx = j;
            this.doty = i;
          } else {
            return false;
          }
        }
      }
    }

    let startX = -1;
    let startY = -1;
    outer: for (let i = 0; i < Rune.HEIGHT; i++) {
      for (let j = 0; j < Rune.WIDTH; j++) {
        if (this.bitmap[i][j] && (i !== this.doty || j !== this.dotx)) {
          startX = j;
          startY = i;
          break outer;
        }
      }
    }

    if (startX === -1 || startY === -1) return false;

    const checked = new Set<number>();
    const fill = (x: number, y: number): number => {
      const index = x + y * Rune.WIDTH;
      if (!this.bitmap[y][x] || checked.has(index)) return 0;

      checked.add(index);

      let a = 1;
      if (x > 0) a += fill(x - 1, y);
      if (x < Rune.WIDTH - 1) a += fill(x + 1, y);
      if (y > 0) a += fill(x, y - 1);
      if (y < Rune.HEIGHT - 1) a += fill(x, y + 1);

      return a;
    };

    const a = fill(startX, startY);
    return a === weight || a === weight - 1;
  }

  public diff(another: Rune): number {
    let r = 0;
    for (let i = 0; i < Rune.HEIGHT; i++) {
      const row1 = this.bitmap[i];
      const row2 = another.bitmap[i];
      for (let j = 0; j < Rune.WIDTH; j++) {
        if (row1[j] !== row2[j]) r++;
      }
    }
    return r;
  }

  private countNeighbours(x: number, y: number, r = 1): number {
    let n = 0;
    if (x > r - 1 && this.bitmap[y][x - r]) n++;
    if (x < Rune.WIDTH - r && this.bitmap[y][x + r]) n++;
    if (y > r - 1 && this.bitmap[y - r][x]) n++;
    if (y < Rune.HEIGHT - r && this.bitmap[y + r][x]) n++;
    return n;
  }

  public mirrorX(): Rune {
    return new Rune(
      Array.from({ length: Rune.HEIGHT }, (_, i) =>
        Array.from({ length: Rune.WIDTH }, (_, j) => this.bitmap[i][Rune.WIDTH - j - 1])
      )
    );
  }

  public mirrorY(): Rune {
    return new Rune(
      Array.from({ length: Rune.HEIGHT }, (_, i) =>
        Array.from({ length: Rune.WIDTH }, (_, j) => this.bitmap[Rune.HEIGHT - i - 1][j])
      )
    );
  }

  public rotate180(): Rune {
    return new Rune(
      Array.from({ length: Rune.HEIGHT }, (_, i) =>
        Array.from(
          { length: Rune.WIDTH },
          (_, j) => this.bitmap[Rune.HEIGHT - i - 1][Rune.WIDTH - j - 1]
        )
      )
    );
  }

  public isSymmetric(): boolean {
    this.hSym = true;
    for (const row of this.bitmap) {
      if (row[0] !== row[4] || row[1] !== row[3]) {
        this.hSym = false;
        break;
      }
    }

    this.vSym = true;
    for (let j = 0; j < Rune.WIDTH; j++) {
      if (
        this.bitmap[0][j] !== this.bitmap[6][j] ||
        this.bitmap[1][j] !== this.bitmap[5][j] ||
        this.bitmap[2][j] !== this.bitmap[4][j]
      ) {
        this.vSym = false;
        break;
      }
    }

    return this.hSym || this.vSym;
  }

  private static coin(chance = 0.5): boolean {
    return Math.random() < chance;
  }
}

function canAddRuneToAlphabet(
  alphabet: Rune[],
  rune: Rune,
  minDiff = 5,
  symmetryBias = 0.9
): boolean {
  if (!rune.isSymmetric() && Math.random() < symmetryBias) {
    return false;
  }

  const mirrX = rune.mirrorX();
  const mirrY = rune.mirrorY();
  const rot180 = !rune.vSym && !rune.hSym ? rune.rotate180() : null;

  for (const r of alphabet) {
    if (rune.diff(r) < minDiff) return false;
    if (minDiff >= 4) {
      if (!rune.hSym && r.diff(mirrX) < 3) return false;
      if (!rune.vSym && r.diff(mirrY) < 3) return false;
      if (rot180 && r.diff(rot180) < 1) return false;
    }
  }

  return true;
}

export function generateDistinctRune(existing: Rune[]): Rune {
  for (let attempt = 0; attempt < 400; attempt++) {
    const candidate = new Rune();
    if (canAddRuneToAlphabet(existing, candidate, 5, 0.9)) {
      return candidate;
    }
  }
  for (let attempt = 0; attempt < 400; attempt++) {
    const candidate = new Rune();
    if (canAddRuneToAlphabet(existing, candidate, 3, 0)) {
      return candidate;
    }
  }
  for (let attempt = 0; attempt < 400; attempt++) {
    const candidate = new Rune();
    if (existing.every((r) => candidate.diff(r) >= 1)) {
      return candidate;
    }
  }
  return new Rune();
}

export function generateAlphabet(count = 24): Rune[] {
  const alphabet: Rune[] = [];
  for (let i = 0; i < count; i++) {
    alphabet.push(generateDistinctRune(alphabet));
  }
  return alphabet;
}

export function replaceAlphabetRune(alphabet: Rune[], index: number): Rune[] {
  const next = alphabet.slice();
  next.splice(index, 1);
  const rune = generateDistinctRune(next);
  next.splice(index, 0, rune);
  return next;
}

export function generateTable(rows = 10, cols = 10): Rune[] {
  return Array.from({ length: rows * cols }, () => new Rune());
}

export function generateCandidatePool(
  count: number,
  options?: { symmetricOnly?: boolean }
): Rune[] {
  const pool: Rune[] = [];
  const seen = new Set<string>();
  const symmetricOnly = options?.symmetricOnly ?? false;

  let guard = 0;
  while (pool.length < count && guard < count * 80) {
    guard++;
    const rune = new Rune();
    if (symmetricOnly && !rune.isSymmetric()) continue;
    const key = rune.toKey();
    if (seen.has(key)) continue;
    seen.add(key);
    pool.push(rune);
  }

  while (pool.length < count) {
    pool.push(new Rune());
  }

  return pool;
}

export function drawRuneToContext(
  ctx: CanvasRenderingContext2D,
  rune: Rune,
  offsetX: number,
  offsetY: number,
  pixelSize: number,
  colorRgb: [number, number, number] = [34, 34, 34]
): void {
  const pixels = rune.getPixels();
  const [r, g, b] = colorRgb;
  const solid = `rgb(${r}, ${g}, ${b})`;
  const tip = `rgba(${r}, ${g}, ${b}, 0.6)`;

  for (let row = 0; row < Rune.HEIGHT; row++) {
    for (let col = 0; col < Rune.WIDTH; col++) {
      const kind = pixels[row][col];
      if (kind === 0) continue;
      ctx.fillStyle = kind === 1 ? tip : solid;
      ctx.fillRect(
        offsetX + col * pixelSize,
        offsetY + row * pixelSize,
        pixelSize,
        pixelSize
      );
    }
  }
}

export interface ExportRuneEntry {
  char: string;
  rune: Rune | null;
}

export function exportAlphabetTablePng(entries: ExportRuneEntry[]): void {
  const cols = Math.min(9, Math.max(1, entries.length));
  const rows = Math.ceil(entries.length / cols);

  const pixelSize = 10;
  const runeW = Rune.WIDTH * pixelSize; // 50
  const runeH = Rune.HEIGHT * pixelSize; // 70
  const cellW = 88;
  const cellH = 122;
  const padX = 48;
  const padY = 48;

  const canvas = document.createElement('canvas');
  canvas.width = padX * 2 + cols * cellW;
  canvas.height = padY * 2 + rows * cellH;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#cccac2';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.font = '600 18px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  entries.forEach((entry, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const cellX = padX + col * cellW;
    const cellY = padY + row * cellH;

    // Subtle hairline cell guide
    ctx.strokeStyle = 'rgba(34, 34, 34, 0.14)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cellX + 4.5, cellY + 4.5, cellW - 9, cellH - 9);

    const runeX = cellX + Math.round((cellW - runeW) / 2);
    const runeY = cellY + 14;

    if (entry.rune) {
      drawRuneToContext(ctx, entry.rune, runeX, runeY, pixelSize);
    } else {
      ctx.fillStyle = 'rgba(34, 34, 34, 0.25)';
      ctx.fillText('—', cellX + cellW / 2, runeY + 24);
    }

    ctx.fillStyle = '#222222';
    ctx.fillText(entry.char, cellX + cellW / 2, runeY + runeH + 12);
  });

  const url = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = url;
  link.download = 'rune-alphabet-table.png';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
