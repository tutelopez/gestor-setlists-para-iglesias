export const MIN_SIZE = 8;
export const MAX_SIZE = 48;
/** Beyond this, a short song would look out of proportion. */
const MAX_FIT_SIZE = 32;
/** Narrower columns than this cut every line. */
const MIN_COLUMN_WIDTH = 150;

export interface SheetFit {
  size: number;
  columns: number;
  /** False when the song is too long even at the smallest size. */
  fits: boolean;
}

export const clampSize = (size: number) => Math.min(MAX_SIZE, Math.max(MIN_SIZE, size));

/** The largest letters, and the fewest columns for them, with which the whole song is in view. */
export function findFit(width: number, fits: (size: number, columns: number) => boolean): SheetFit {
  const maxColumns = Math.min(4, Math.max(1, Math.floor(width / MIN_COLUMN_WIDTH)));
  let best: SheetFit = { size: MIN_SIZE, columns: maxColumns, fits: false };
  for (let columns = 1; columns <= maxColumns; columns++) {
    // In half pixels. Another column has to earn its place with larger letters
    let low = best.fits ? best.size * 2 + 1 : MIN_SIZE * 2;
    let high = MAX_FIT_SIZE * 2;
    if (low > high || !fits(low / 2, columns)) continue;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (fits(middle / 2, columns)) low = middle;
      else high = middle - 1;
    }
    best = { size: low / 2, columns, fits: true };
  }
  return best;
}
