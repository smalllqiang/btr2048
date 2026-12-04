import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_SPAWN_DISTRIBUTION,
  SPAWN_DISTRIBUTION_IDS,
  SPAWN_DISTRIBUTIONS,
  SPAWN_VALUES,
  SPAWN_WEIGHTS,
  clampDimension,
  createEmptyBoard,
  hasMoves,
  isGameOver,
  isSpawnDistribution,
  isValidBoard,
  move,
  normalizeSpawnDistribution,
  randomSpawnValue,
  spawnTile,
} from "../js/engine.js";

const board = (rows) => rows.map((row) => row.slice());

test("move left merges each pair only once", () => {
  const start = [
    [2, 2, 2, 2],
    [4, 0, 4, 4],
    [0, 0, 0, 0],
    [8, 16, 8, 16],
  ];

  const result = move(start, "left");

  assert.deepEqual(result.board[0], [4, 4, 0, 0]);
  assert.deepEqual(result.board[1], [8, 4, 0, 0]);
  assert.equal(result.gain, 4 + 4 + 8);
  assert.equal(result.moved, true);
  assert.equal(result.merges.length, 3);
  assert.deepEqual(start, board([
    [2, 2, 2, 2],
    [4, 0, 4, 4],
    [0, 0, 0, 0],
    [8, 16, 8, 16],
  ]));
});

test("moving right uses the mirrored order and scores correctly", () => {
  const result = move(
    [
      [2, 2, 4, 0],
      [0, 4, 4, 8],
      [2, 0, 0, 2],
      [0, 0, 0, 0],
    ],
    "right",
  );

  assert.deepEqual(result.board, [
    [0, 0, 4, 4],
    [0, 0, 8, 8],
    [0, 0, 0, 4],
    [0, 0, 0, 0],
  ]);
  assert.equal(result.gain, 4 + 8 + 4);
});

test("vertical moves and merges work in both directions", () => {
  const start = [
    [2, 0, 2],
    [2, 4, 2],
    [4, 4, 8],
  ];

  const up = move(start, "up");
  assert.deepEqual(up.board, [
    [4, 8, 4],
    [4, 0, 8],
    [0, 0, 0],
  ]);
  assert.equal(up.gain, 4 + 8 + 4);

  const down = move(start, "down");
  assert.deepEqual(down.board, [
    [0, 0, 0],
    [4, 0, 4],
    [4, 8, 8],
  ]);
  assert.equal(down.gain, 4 + 8 + 4);
});

test("a move that changes nothing reports moved: false", () => {
  const start = [
    [2, 4, 8, 16],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  const result = move(start, "left");
  assert.equal(result.moved, false);
  assert.equal(result.gain, 0);
  assert.deepEqual(result.plan.map((step) => step.to), result.plan.map((step) => step.from));
});

test("the plan maps merged sources to a shared destination", () => {
  const result = move(
    [
      [2, 0, 2],
      [0, 0, 0],
    ],
    "left",
  );

  assert.equal(result.plan.length, 2);
  assert.deepEqual(
    result.plan.map(({ from, to, merged }) => ({ from, to, merged })),
    [
      {
        from: { row: 0, col: 0 },
        to: { row: 0, col: 0 },
        merged: true,
      },
      {
        from: { row: 0, col: 2 },
        to: { row: 0, col: 0 },
        merged: true,
      },
    ],
  );
});

test("spawnTile uses only empty cells and does not mutate its input", () => {
  const start = [
    [2, 2],
    [2, 0],
  ];
  const randomValues = [0.1, 0];
  let cursor = 0;
  const result = spawnTile(start, {
    random: () => randomValues[cursor++],
  });

  assert.deepEqual(result.tile, { row: 1, col: 1, value: 2 });
  assert.deepEqual(start, [
    [2, 2],
    [2, 0],
  ]);
  assert.equal(result.board[1][1], 2);
});

test("forced initial spawns honour the requested value", () => {
  const result = spawnTile(createEmptyBoard(2, 2), { value: 2 });
  assert.equal(result.tile?.value, 2);
  assert.equal(result.board[result.tile.row][result.tile.col], 2);
});

test("spawnTile reports a full board", () => {
  const full = [
    [2, 4],
    [8, 16],
  ];
  const result = spawnTile(full);
  assert.equal(result.tile, null);
  assert.deepEqual(result.board, full);
});

test("spawn weights follow 1 / value and sum to a finite distribution", () => {
  assert.deepEqual(SPAWN_VALUES, [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048]);
  const total = SPAWN_WEIGHTS.reduce((sum, weight) => sum + weight, 0);
  assert.ok(Math.abs(total - (1 - 1 / 2048)) < 1e-12);
  assert.ok(Math.abs(SPAWN_WEIGHTS[0] / total - 1024 / 2047) < 1e-12);
  assert.ok(Math.abs(SPAWN_WEIGHTS[1] / total - 512 / 2047) < 1e-12);
});

test("randomSpawnValue follows the configured cumulative weights", () => {
  const samples = [
    [0, 2],
    [0.49, 2],
    [0.51, 4],
    [0.749, 4],
    [0.751, 8],
    [0.999999, 2048],
  ];

  for (const [roll, expected] of samples) {
    assert.equal(randomSpawnValue(() => roll), expected);
  }
});

test("the mostly-two distribution only spawns 2 (90%) and 4 (10%)", () => {
  const distribution = SPAWN_DISTRIBUTIONS["mostly-two"];
  assert.deepEqual(distribution.values, [2, 4]);
  assert.deepEqual(distribution.weights, [0.9, 0.1]);

  const samples = [
    [0, 2],
    [0.4999, 2],
    [0.899999, 2],
    [0.9, 4],
    [0.999999, 4],
  ];

  for (const [roll, expected] of samples) {
    assert.equal(randomSpawnValue(() => roll, "mostly-two"), expected);
  }
});

test("spawnTile honours the requested distribution", () => {
  const rolls = [0.95, 0];
  let cursor = 0;
  const result = spawnTile(createEmptyBoard(2, 2), {
    random: () => rolls[cursor++],
    distribution: "mostly-two",
  });

  assert.equal(result.tile?.value, 4);
  assert.deepEqual(result.tile, { row: 0, col: 0, value: 4 });
});

test("unknown distributions fall back to the default", () => {
  assert.equal(DEFAULT_SPAWN_DISTRIBUTION, "inverse");
  assert.deepEqual(SPAWN_DISTRIBUTION_IDS, ["inverse", "mostly-two"]);
  assert.equal(isSpawnDistribution("mostly-two"), true);
  assert.equal(isSpawnDistribution("inverse"), true);
  assert.equal(isSpawnDistribution("nope"), false);
  assert.equal(normalizeSpawnDistribution("nope"), "inverse");
  assert.equal(normalizeSpawnDistribution(null), "inverse");
  assert.equal(normalizeSpawnDistribution("mostly-two"), "mostly-two");
});

test("hasMoves recognises empty cells, neighbours, and dead boards", () => {
  assert.equal(hasMoves([[2, 0], [4, 8]]), true);
  assert.equal(hasMoves([[2, 2], [4, 8]]), true);
  assert.equal(hasMoves([[2, 4], [2, 8]]), true);
  assert.equal(hasMoves([[2, 4], [8, 16]]), false);
  assert.equal(isGameOver([[2, 4], [8, 16]]), true);
  assert.equal(isGameOver([[2, 4], [8, 8]]), false);
});

test("board validation rejects malformed and non-power-of-two boards", () => {
  assert.equal(isValidBoard([[2, 4], [8, 0]]), true);
  assert.equal(isValidBoard([[2, 3], [8, 0]]), false);
  assert.equal(isValidBoard([[2, 4, 8]]), false);
  assert.equal(isValidBoard([[2]]), false);
  assert.equal(isValidBoard([[1, 2], [4, 8]]), false);
});

test("dimension clamping stays inside supported bounds", () => {
  assert.equal(clampDimension("1"), 2);
  assert.equal(clampDimension(4.8), 4);
  assert.equal(clampDimension(99), 10);
  assert.equal(clampDimension("nope"), 2);
});

test("the board is solved when two 1024 tiles merge into 2048", () => {
  const result = move([[1024, 1024]], "left");
  assert.deepEqual(result.board, [[2048, 0]]);
  assert.equal(result.gain, 2048);
  assert.equal(result.merges[0].value, 2048);
});
