/**
 * Pure 2048 game rules. No DOM, no storage, injectable randomness.
 */

export const MIN_DIMENSION = 2;
export const MAX_DIMENSION = 10;
export const DIRECTIONS = Object.freeze(["up", "down", "left", "right"]);

/**
 * The "inverse" distribution is P(tile = x) ∝ 1 / x. An infinite support cannot
 * be normalised, so the tail is capped at 2048 (the classic win tile).
 */
export const MAX_SPAWN_VALUE = 2048;
export const SPAWN_VALUES = Object.freeze(
  Array.from({ length: 11 }, (_, index) => 2 ** (index + 1)),
);
export const SPAWN_WEIGHTS = Object.freeze(SPAWN_VALUES.map((value) => 1 / value));

/**
 * Selectable spawn distributions. `inverse` keeps the original 1 / value
 * weighting; `mostly-two` is the familiar 2048 split of 90% twos and 10% fours.
 * Values stay ordered so cumulative weight lookup is a simple linear scan.
 */
export const SPAWN_DISTRIBUTIONS = Object.freeze({
  inverse: Object.freeze({
    id: "inverse",
    values: SPAWN_VALUES,
    weights: SPAWN_WEIGHTS,
  }),
  "mostly-two": Object.freeze({
    id: "mostly-two",
    values: Object.freeze([2, 4]),
    weights: Object.freeze([0.9, 0.1]),
  }),
});
export const DEFAULT_SPAWN_DISTRIBUTION = "inverse";
export const SPAWN_DISTRIBUTION_IDS = Object.freeze(Object.keys(SPAWN_DISTRIBUTIONS));

const spawnTotals = new Map(
  SPAWN_DISTRIBUTION_IDS.map((id) => {
    const weights = SPAWN_DISTRIBUTIONS[id].weights;
    return [id, weights.reduce((sum, weight) => sum + weight, 0)];
  }),
);

export function isSpawnDistribution(value) {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(SPAWN_DISTRIBUTIONS, value)
  );
}

export function normalizeSpawnDistribution(value) {
  return isSpawnDistribution(value) ? value : DEFAULT_SPAWN_DISTRIBUTION;
}

export function clampDimension(value) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return MIN_DIMENSION;
  return Math.min(MAX_DIMENSION, Math.max(MIN_DIMENSION, parsed));
}

export function createEmptyBoard(rows, cols) {
  return Array.from({ length: rows }, () => Array(cols).fill(0));
}

export function cloneBoard(board) {
  return board.map((row) => row.slice());
}

export function getEmptyCells(board) {
  const cells = [];
  for (let row = 0; row < board.length; row += 1) {
    for (let col = 0; col < board[row].length; col += 1) {
      if (board[row][col] === 0) cells.push({ row, col });
    }
  }
  return cells;
}

export function getMaxTile(board) {
  let max = 0;
  for (const row of board) {
    for (const value of row) {
      if (value > max) max = value;
    }
  }
  return max;
}

export function isValidBoard(board) {
  if (!Array.isArray(board) || board.length < MIN_DIMENSION) return false;
  const cols = board[0]?.length;
  if (!Number.isInteger(cols) || cols < MIN_DIMENSION || cols > MAX_DIMENSION) {
    return false;
  }
  if (board.length > MAX_DIMENSION) return false;

  return board.every(
    (row) =>
      Array.isArray(row) &&
      row.length === cols &&
      row.every((value) => {
        if (value === 0) return true;
        return (
          Number.isInteger(value) &&
          value >= 2 &&
          Number.isInteger(Math.log2(value))
        );
      }),
  );
}

/**
 * Pick a spawn value from the requested distribution.
 * @param {() => number} random
 * @param {"inverse"|"mostly-two"} distribution
 */
export function randomSpawnValue(
  random = Math.random,
  distribution = DEFAULT_SPAWN_DISTRIBUTION,
) {
  const id = normalizeSpawnDistribution(distribution);
  const { values, weights } = SPAWN_DISTRIBUTIONS[id];
  const total = spawnTotals.get(id) ?? 1;
  let roll = random() * total;

  for (let index = 0; index < values.length; index += 1) {
    roll -= weights[index];
    if (roll < 0) return values[index];
  }
  return values[values.length - 1];
}

/**
 * Spawn a tile into a uniformly chosen empty cell.
 * Returns a fresh board and the spawned tile, or tile: null when full.
 *
 * @param {number[][]} board
 * @param {{ random?: () => number, value?: number, distribution?: string }} options
 */
export function spawnTile(
  board,
  { random = Math.random, value, distribution = DEFAULT_SPAWN_DISTRIBUTION } = {},
) {
  const emptyCells = getEmptyCells(board);
  if (emptyCells.length === 0) {
    return { board: cloneBoard(board), tile: null };
  }

  const spawnedValue = value ?? randomSpawnValue(random, distribution);
  const index = Math.min(
    emptyCells.length - 1,
    Math.floor(random() * emptyCells.length),
  );
  const { row, col } = emptyCells[index];
  const next = cloneBoard(board);
  next[row][col] = spawnedValue;

  return { board: next, tile: { row, col, value: spawnedValue } };
}

/**
 * @typedef {{ row: number, col: number }} Position
 * @typedef {{ from: Position, to: Position, value: number, merged: boolean }} MoveStep
 * @typedef {{ row: number, col: number, value: number }} Merge
 */

/**
 * Resolve one move. The returned board is always a new array.
 * `plan` maps every original non-zero tile onto its destination, which the UI
 * uses for the sliding animation.
 *
 * @param {number[][]} board
 * @param {"up"|"down"|"left"|"right"} direction
 * @returns {{ board: number[][], moved: boolean, gain: number, plan: MoveStep[], merges: Merge[] }}
 */
export function move(board, direction) {
  if (!DIRECTIONS.includes(direction)) {
    throw new Error(`Unknown direction: ${direction}`);
  }

  const rows = board.length;
  const cols = board[0].length;
  const next = createEmptyBoard(rows, cols);
  const plan = [];
  const merges = [];
  let gain = 0;
  let moved = false;

  const lines = [];

  if (direction === "left" || direction === "right") {
    for (let row = 0; row < rows; row += 1) {
      const line = [];
      for (let col = 0; col < cols; col += 1) {
        line.push({ row, col });
      }
      if (direction === "right") line.reverse();
      lines.push(line);
    }
  } else {
    for (let col = 0; col < cols; col += 1) {
      const line = [];
      for (let row = 0; row < rows; row += 1) {
        line.push({ row, col });
      }
      if (direction === "down") line.reverse();
      lines.push(line);
    }
  }

  for (const line of lines) {
    const sources = line
      .map((position) => ({
        ...position,
        value: board[position.row][position.col],
      }))
      .filter((source) => source.value !== 0);

    let targetIndex = 0;
    for (let index = 0; index < sources.length; index += 1) {
      const source = sources[index];
      const destination = line[targetIndex];
      const partner = sources[index + 1];

      if (partner && partner.value === source.value) {
        const mergedValue = source.value * 2;
        next[destination.row][destination.col] = mergedValue;
        plan.push({
          from: { row: source.row, col: source.col },
          to: { row: destination.row, col: destination.col },
          value: source.value,
          merged: true,
        });
        plan.push({
          from: { row: partner.row, col: partner.col },
          to: { row: destination.row, col: destination.col },
          value: partner.value,
          merged: true,
        });
        merges.push({
          row: destination.row,
          col: destination.col,
          value: mergedValue,
        });
        gain += mergedValue;
        moved = true;
        index += 1;
      } else {
        next[destination.row][destination.col] = source.value;
        plan.push({
          from: { row: source.row, col: source.col },
          to: { row: destination.row, col: destination.col },
          value: source.value,
          merged: false,
        });
        if (source.row !== destination.row || source.col !== destination.col) {
          moved = true;
        }
      }

      targetIndex += 1;
    }
  }

  return { board: next, moved, gain, plan, merges };
}

export function hasMoves(board) {
  for (let row = 0; row < board.length; row += 1) {
    for (let col = 0; col < board[row].length; col += 1) {
      const value = board[row][col];
      if (value === 0) return true;
      if (col + 1 < board[row].length && value === board[row][col + 1]) return true;
      if (row + 1 < board.length && value === board[row + 1][col]) return true;
    }
  }
  return false;
}

export function isGameOver(board) {
  return !hasMoves(board);
}
