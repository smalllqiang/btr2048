import {
  DEFAULT_SPAWN_DISTRIBUTION,
  clampDimension,
  createEmptyBoard,
  getMaxTile,
  isGameOver,
  isValidBoard,
  move,
  normalizeSpawnDistribution,
  spawnTile,
} from "./engine.js";

const STORAGE_PREFIX = "btr2048.v1";
const SAVE_KEY = `${STORAGE_PREFIX}.save`;
const LAST_SIZE_KEY = `${STORAGE_PREFIX}.last-size`;
const SPAWN_DISTRIBUTION_KEY = `${STORAGE_PREFIX}.spawn-distribution`;
const THEME_KEY = `${STORAGE_PREFIX}.theme`;
const THEME_COLORS = {
  light: "#f4eee3",
  dark: "#14100c",
};
const bestKey = (rows, cols, distribution) => {
  const id = normalizeSpawnDistribution(distribution);
  const base = `${STORAGE_PREFIX}.best.${rows}x${cols}`;
  return id === DEFAULT_SPAWN_DISTRIBUTION ? base : `${base}.${id}`;
};
const SAVE_VERSION = 1;

const numberFormatter = new Intl.NumberFormat("zh-CN");
const formatNumber = (value) => numberFormatter.format(value);

const directionLabels = {
  up: "上",
  down: "下",
  left: "左",
  right: "右",
};

const spawnDistributionNames = {
  inverse: "按 1/大小加权",
  "mostly-two": "90% 2 / 10% 4",
};

const spawnDistributionShortNames = {
  inverse: "1/大小",
  "mostly-two": "90/10",
};

const els = {
  board: document.querySelector("#board"),
  boardShell: document.querySelector("#board-shell"),
  boardCells: document.querySelector("#board-cells"),
  boardTiles: document.querySelector("#board-tiles"),
  boardGhosts: document.querySelector("#board-ghosts"),
  boardFooter: document.querySelector(".board-footer"),
  boardStatus: document.querySelector("#board-status"),
  sizePill: document.querySelector("#size-pill"),
  spawnLabel: document.querySelector("#spawn-label"),
  scoreValue: document.querySelector("#score-value"),
  scoreGainLayer: document.querySelector("#score-gain-layer"),
  bestCard: document.querySelector("#best-card"),
  bestValue: document.querySelector("#best-value"),
  bestSizeLabel: document.querySelector("#best-size-label"),
  newGameButton: document.querySelector("#new-game-button"),
  boardButton: document.querySelector("#board-button"),
  boardButtonLabel: document.querySelector("#board-button-label"),
  helpButton: document.querySelector("#help-button"),
  themeToggle: document.querySelector("#theme-toggle"),
  themeColorMeta: document.querySelector('meta[name="theme-color"]'),
  installButton: document.querySelector("#install-button"),
  announcer: document.querySelector("#announcer"),
  toast: document.querySelector("#toast"),

  setupDialog: document.querySelector("#setup-dialog"),
  setupForm: document.querySelector("#setup-form"),
  setupClose: document.querySelector("#setup-close"),
  setupEyebrow: document.querySelector("#setup-eyebrow"),
  setupTitleText: document.querySelector("#setup-title-text"),
  rowsInput: document.querySelector("#rows-input"),
  colsInput: document.querySelector("#cols-input"),
  startGameLabel: document.querySelector("#start-game-label"),
  setupGridSummary: document.querySelector("#setup-grid-summary"),
  setupBestValue: document.querySelector("#setup-best-value"),
  presetChips: Array.from(document.querySelectorAll("[data-preset]")),
  stepperButtons: Array.from(document.querySelectorAll("[data-dimension]")),
  spawnRadios: Array.from(
    document.querySelectorAll('input[name="spawn-distribution"]'),
  ),

  helpDialog: document.querySelector("#help-dialog"),
  helpClose: document.querySelector("#help-close"),
  helpOkButton: document.querySelector("#help-ok-button"),

  gameOverDialog: document.querySelector("#game-over-dialog"),
  gameOverClose: document.querySelector("#game-over-close"),
  finalScore: document.querySelector("#final-score"),
  finalBest: document.querySelector("#final-best"),
  gameOverNote: document.querySelector("#game-over-note"),
  playAgainButton: document.querySelector("#play-again-button"),
  changeBoardButton: document.querySelector("#change-board-button"),
  viewBoardButton: document.querySelector("#view-board-button"),
};

const state = {
  rows: 4,
  cols: 4,
  board: createEmptyBoard(4, 4),
  score: 0,
  best: 0,
  spawnDistribution: DEFAULT_SPAWN_DISTRIBUTION,
  started: false,
  busy: false,
  gameOver: false,
  won2048: false,
  newRecord: false,
  moveCount: 0,
};

const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const prefersDarkTheme = window.matchMedia("(prefers-color-scheme: dark)");
let setupMode = "initial";
let gameOverTimer = 0;
let fitFrame = 0;
let toastTimer = 0;
let deferredInstallPrompt = null;
let swipeStart = null;

init();

/* --------------------------------------------------------------------------
   Boot
   -------------------------------------------------------------------------- */

function init() {
  initTheme();
  const lastSize = readLastSize();
  state.rows = lastSize.rows;
  state.cols = lastSize.cols;
  state.spawnDistribution = readLastSpawnDistribution();
  state.board = createEmptyBoard(state.rows, state.cols);
  state.best = readBest(state.rows, state.cols, state.spawnDistribution);

  applyBoardSize(state.rows, state.cols);
  bindEvents();
  updateMeta();
  updateScores();
  renderTiles();
  setStatus("选择棋盘尺寸，开始游戏");

  const restored = restoreGame();
  if (!restored) {
    window.requestAnimationFrame(() => openSetupDialog("initial"));
  }

  setupInstallation();
  registerServiceWorker();
}

/* --------------------------------------------------------------------------
   Storage
   -------------------------------------------------------------------------- */

function storageGet(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key, value) {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function readJson(key) {
  const raw = storageGet(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeJson(key, value) {
  return storageSet(key, JSON.stringify(value));
}

function readBest(rows, cols, distribution = DEFAULT_SPAWN_DISTRIBUTION) {
  const parsed = Number.parseInt(
    storageGet(bestKey(rows, cols, distribution)) ?? "0",
    10,
  );
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function writeBest(rows, cols, distribution, value) {
  storageSet(bestKey(rows, cols, distribution), String(value));
}

function readLastSize() {
  const saved = readJson(LAST_SIZE_KEY);
  return {
    rows: clampDimension(saved?.rows ?? 4),
    cols: clampDimension(saved?.cols ?? 4),
  };
}

function persistLastSize() {
  writeJson(LAST_SIZE_KEY, { rows: state.rows, cols: state.cols });
}

function readLastSpawnDistribution() {
  return normalizeSpawnDistribution(storageGet(SPAWN_DISTRIBUTION_KEY));
}

function persistSpawnDistribution() {
  storageSet(SPAWN_DISTRIBUTION_KEY, state.spawnDistribution);
}

function persistGame() {
  if (!state.started) return;
  writeJson(SAVE_KEY, {
    version: SAVE_VERSION,
    rows: state.rows,
    cols: state.cols,
    board: state.board.map((row) => row.slice()),
    score: state.score,
    spawnDistribution: state.spawnDistribution,
    won2048: state.won2048,
    gameOver: state.gameOver,
    moveCount: state.moveCount,
  });
}

function restoreGame() {
  const saved = readJson(SAVE_KEY);
  if (!saved || saved.version !== SAVE_VERSION) return false;

  const rows = clampDimension(saved.rows);
  const cols = clampDimension(saved.cols);
  if (saved.rows !== rows || saved.cols !== cols) return false;
  if (!isValidBoard(saved.board)) return false;
  if (saved.board.length !== rows || saved.board[0].length !== cols) return false;
  if (getMaxTile(saved.board) === 0) return false;

  const score = Number(saved.score);
  if (!Number.isInteger(score) || score < 0) return false;

  const spawnDistribution = normalizeSpawnDistribution(saved.spawnDistribution);

  state.rows = rows;
  state.cols = cols;
  state.board = saved.board.map((row) => row.slice());
  state.score = score;
  state.spawnDistribution = spawnDistribution;
  state.best = readBest(rows, cols, spawnDistribution);
  if (score > state.best) {
    state.best = score;
    writeBest(rows, cols, spawnDistribution, state.best);
  }
  state.won2048 = Boolean(saved.won2048);
  state.gameOver = Boolean(saved.gameOver) || isGameOver(state.board);
  state.moveCount = Number.isInteger(saved.moveCount) ? Math.max(0, saved.moveCount) : 0;
  state.started = true;
  state.newRecord = false;

  applyBoardSize(rows, cols);
  updateMeta();
  updateScores();
  renderTiles();

  if (state.gameOver) {
    setStatus("上局已结束 · 没有可移动的方向", "over");
    scheduleGameOverDialog();
  } else {
    setStatus("已恢复上次进度 · 继续合并");
  }

  return true;
}

/* --------------------------------------------------------------------------
   Theme
   -------------------------------------------------------------------------- */

function readStoredTheme() {
  const value = storageGet(THEME_KEY);
  return value === "light" || value === "dark" ? value : null;
}

function currentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function applyTheme(theme, { persist = false } = {}) {
  const next = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = next;
  els.themeColorMeta?.setAttribute("content", THEME_COLORS[next]);

  if (els.themeToggle) {
    const isDark = next === "dark";
    const label = isDark ? "切换到日间模式" : "切换到夜间模式";
    els.themeToggle.setAttribute("aria-pressed", String(isDark));
    els.themeToggle.setAttribute("aria-label", label);
    els.themeToggle.title = label;
  }

  if (persist) storageSet(THEME_KEY, next);
}

function initTheme() {
  const stored = readStoredTheme();
  applyTheme(stored ?? (prefersDarkTheme.matches ? "dark" : "light"));

  // Until the player picks a theme explicitly, keep following the system.
  prefersDarkTheme.addEventListener("change", (event) => {
    if (readStoredTheme()) return;
    applyTheme(event.matches ? "dark" : "light");
  });
}

/* --------------------------------------------------------------------------
   Layout and board rendering
   -------------------------------------------------------------------------- */

function applyBoardSize(rows, cols) {
  state.rows = rows;
  state.cols = cols;
  els.board.style.aspectRatio = `${cols} / ${rows}`;
  buildCells();
  updateMeta();
  fitBoard();
  window.requestAnimationFrame(fitBoard);
}

function buildCells() {
  const fragment = document.createDocumentFragment();
  const cellWidth = 100 / state.cols;
  const cellHeight = 100 / state.rows;

  for (let row = 0; row < state.rows; row += 1) {
    for (let col = 0; col < state.cols; col += 1) {
      const cell = document.createElement("div");
      cell.className = "board-cell";
      cell.style.width = `${cellWidth}%`;
      cell.style.height = `${cellHeight}%`;
      cell.style.transform = `translate(${col * 100}%, ${row * 100}%)`;

      const face = document.createElement("div");
      face.className = "board-cell__face";
      cell.appendChild(face);
      fragment.appendChild(cell);
    }
  }

  els.boardCells.replaceChildren(fragment);
}

function fitBoard() {
  const shellWidth = els.boardShell.clientWidth || 560;
  const maxWidth = Math.min(shellWidth, 560);
  const maxHeight = Math.min(window.innerHeight * 0.68, 620);
  const ratio = state.cols / state.rows;

  let width = maxWidth;
  let height = width / ratio;
  if (height > maxHeight) {
    height = maxHeight;
    width = height * ratio;
  }

  els.board.style.width = `${width}px`;
  els.board.style.height = `${height}px`;

  const cellWidth = width / state.cols;
  const cellHeight = height / state.rows;
  const cell = Math.min(cellWidth, cellHeight);
  const gap = Math.max(3.5, Math.min(11, cell * 0.09));
  const tileFont = Math.max(9, Math.min(54, cell * 0.38));
  const cellRadius = Math.max(5, Math.min(22, cell * 0.12));
  const boardRadius = Math.max(14, Math.min(27, Math.min(width, height) * 0.06));

  els.board.style.setProperty("--gap", `${gap}px`);
  els.board.style.setProperty("--tile-font", `${tileFont}px`);
  els.board.style.setProperty("--cell-radius", `${cellRadius}px`);
  els.board.style.setProperty("--radius-board", `${boardRadius}px`);
}

function renderTiles({ newTile = null, merges = [] } = {}) {
  const mergedKeys = new Set(merges.map((merge) => `${merge.row}:${merge.col}`));
  const fragment = document.createDocumentFragment();
  const tileWidth = 100 / state.cols;
  const tileHeight = 100 / state.rows;

  for (let row = 0; row < state.rows; row += 1) {
    for (let col = 0; col < state.cols; col += 1) {
      const value = state.board[row][col];
      if (value === 0) continue;

      const tile = document.createElement("div");
      tile.className = "tile";
      tile.dataset.value = String(value);
      tile.dataset.row = String(row);
      tile.dataset.col = String(col);
      tile.style.width = `${tileWidth}%`;
      tile.style.height = `${tileHeight}%`;
      tile.style.transform = `translate(${col * 100}%, ${row * 100}%)`;
      tile.setAttribute("role", "img");
      tile.setAttribute(
        "aria-label",
        `数字 ${value}，第 ${row + 1} 行第 ${col + 1} 列`,
      );

      if (value > 2048) tile.classList.add("is-super");
      if (newTile && newTile.row === row && newTile.col === col) {
        tile.classList.add("is-new");
      } else if (mergedKeys.has(`${row}:${col}`)) {
        tile.classList.add("is-merged");
      }

      const face = document.createElement("div");
      face.className = "tile__face";
      face.dataset.digits = String(String(value).length);
      face.textContent = String(value);
      tile.appendChild(face);
      fragment.appendChild(tile);
    }
  }

  els.boardTiles.replaceChildren(fragment);
  els.boardTiles.classList.remove("is-hidden");

  els.board.setAttribute(
    "aria-label",
    `${state.rows} 乘 ${state.cols} 游戏棋盘，当前 ${state.score} 分。使用方向键或 WASD 移动方块。`,
  );
}

function animateMove(plan) {
  if (
    prefersReducedMotion.matches ||
    typeof Element.prototype.animate !== "function" ||
    plan.length === 0
  ) {
    return Promise.resolve();
  }

  const tiles = Array.from(els.boardTiles.querySelectorAll(".tile"));
  if (tiles.length === 0) return Promise.resolve();

  const destinations = new Map(
    plan.map((step) => [`${step.from.row}:${step.from.col}`, step]),
  );
  const finished = [];
  let ghostCount = 0;

  for (const tile of tiles) {
    const key = `${tile.dataset.row}:${tile.dataset.col}`;
    const step = destinations.get(key);
    if (!step) continue;

    const ghost = tile.cloneNode(true);
    ghost.classList.remove("is-new", "is-merged");
    els.boardGhosts.appendChild(ghost);

    const fromTransform = tile.style.transform;
    const toTransform = `translate(${step.to.col * 100}%, ${step.to.row * 100}%)`;
    const animation = ghost.animate(
      [
        { transform: fromTransform, opacity: 1 },
        {
          transform: toTransform,
          opacity: step.merged ? 0.32 : 1,
        },
      ],
      {
        duration: 118,
        easing: "cubic-bezier(0.2, 0.72, 0.28, 1)",
        fill: "forwards",
      },
    );

    ghostCount += 1;
    finished.push(animation.finished.catch(() => undefined));
  }

  if (ghostCount === 0) {
    els.boardGhosts.replaceChildren();
    return Promise.resolve();
  }

  els.boardTiles.classList.add("is-hidden");

  return Promise.race([
    Promise.all(finished),
    new Promise((resolve) => window.setTimeout(resolve, 230)),
  ]).finally(() => {
    els.boardGhosts.replaceChildren();
    els.boardTiles.classList.remove("is-hidden");
  });
}

/* --------------------------------------------------------------------------
   Game flow
   -------------------------------------------------------------------------- */

async function handleMove(direction) {
  if (!canPlay()) return;

  const outcome = move(state.board, direction);
  if (!outcome.moved) {
    shakeBoard(direction);
    setStatus("这个方向无法移动 · 换一个方向试试");
    announce(`向${directionLabels[direction]}无法移动`);
    return;
  }

  state.busy = true;
  const previousBest = state.best;

  state.board = outcome.board;
  state.score += outcome.gain;
  state.moveCount += 1;

  if (state.score > state.best) {
    state.best = state.score;
    state.newRecord = true;
    writeBest(state.rows, state.cols, state.spawnDistribution, state.best);
  }

  const spawn = spawnTile(state.board, {
    distribution: state.spawnDistribution,
  });
  state.board = spawn.board;

  const wonBefore = state.won2048;
  if (!state.won2048 && getMaxTile(state.board) >= 2048) {
    state.won2048 = true;
  }
  state.gameOver = isGameOver(state.board);

  updateScores({ gain: outcome.gain, animate: !prefersReducedMotion.matches });
  if (outcome.gain > 0) floatScoreGain(outcome.gain);

  const recordNow = state.score > previousBest;
  announce(
    `向${directionLabels[direction]}移动${
      outcome.gain > 0 ? `，合并加 ${outcome.gain} 分` : ""
    }，当前 ${state.score} 分`,
  );

  try {
    await animateMove(outcome.plan);
    renderTiles({ newTile: spawn.tile, merges: outcome.merges });
  } finally {
    state.busy = false;
    persistGame();
  }

  if (!wonBefore && state.won2048) {
    showToast("达成 2048！继续合并，看看你能走多远。");
  }

  if (state.gameOver) {
    setStatus("没有可移动的方向 · 本局结束", "over");
    announce(`没有可移动的方向，本局结束，最终得分 ${state.score}`);
    scheduleGameOverDialog();
    return;
  }

  if (recordNow) {
    setStatus(`新纪录 · 该设置最高分 ${formatNumber(state.best)}`, "record");
  } else if (outcome.gain > 0) {
    setStatus(
      `合并 +${outcome.gain} · 第 ${state.moveCount} 步 · 当前 ${formatNumber(state.score)} 分`,
    );
  } else {
    setStatus(`移动成功 · 第 ${state.moveCount} 步`);
  }
}

function canPlay() {
  if (!state.started || state.busy || state.gameOver) return false;
  if (document.querySelector("dialog[open]")) return false;
  return true;
}

function shakeBoard(direction) {
  if (prefersReducedMotion.matches) return;
  const className = `shake-${direction}`;
  els.board.classList.remove(
    "shake-up",
    "shake-down",
    "shake-left",
    "shake-right",
  );
  // Force a style flush so repeated invalid moves restart the animation.
  void els.board.offsetWidth;
  els.board.classList.add(className);
  window.setTimeout(() => els.board.classList.remove(className), 220);
}

function beginGame(rows, cols, distribution = state.spawnDistribution) {
  clearTimeout(gameOverTimer);
  if (els.gameOverDialog.open) els.gameOverDialog.close();

  state.rows = rows;
  state.cols = cols;
  state.board = createEmptyBoard(rows, cols);
  state.score = 0;
  state.spawnDistribution = normalizeSpawnDistribution(distribution);
  state.best = readBest(rows, cols, state.spawnDistribution);
  state.started = true;
  state.busy = false;
  state.gameOver = false;
  state.won2048 = false;
  state.newRecord = false;
  state.moveCount = 0;

  const initial = spawnTile(state.board, { value: 2 });
  state.board = initial.board;

  applyBoardSize(rows, cols);
  updateMeta();
  updateScores();
  renderTiles({ newTile: initial.tile });
  setStatus("游戏开始 · 找到你的第一组合并");

  persistLastSize();
  persistSpawnDistribution();
  persistGame();
  announce(
    `新游戏开始，${rows} 行 ${cols} 列，新方块${spawnDistributionNames[state.spawnDistribution]}`,
  );
  window.requestAnimationFrame(fitBoard);
}

/* --------------------------------------------------------------------------
   Score and status
   -------------------------------------------------------------------------- */

function updateScores({ gain = 0, animate = false } = {}) {
  els.scoreValue.textContent = formatNumber(state.score);
  els.bestValue.textContent = formatNumber(state.best);

  if (animate && gain > 0) {
    els.scoreValue.animate(
      [
        { transform: "scale(1)" },
        { transform: "scale(1.16)" },
        { transform: "scale(1)" },
      ],
      { duration: 260, easing: "cubic-bezier(0.2, 0.8, 0.3, 1)" },
    );
  }

  if (state.newRecord) {
    els.bestCard.classList.add("is-record");
  } else {
    els.bestCard.classList.remove("is-record");
  }
}

function floatScoreGain(gain) {
  const chip = document.createElement("span");
  chip.className = "score-gain";
  chip.textContent = `+${formatNumber(gain)}`;
  els.scoreGainLayer.appendChild(chip);
  window.setTimeout(() => chip.remove(), 900);
}

function setStatus(text, mode = "default") {
  els.boardStatus.textContent = text;
  els.boardFooter.classList.toggle("is-over", mode === "over");
  els.boardFooter.classList.toggle("is-record", mode === "record");
}

function updateMeta() {
  const dimensions = `${state.rows} × ${state.cols}`;
  const distribution =
    spawnDistributionShortNames[state.spawnDistribution] ??
    spawnDistributionShortNames[DEFAULT_SPAWN_DISTRIBUTION];
  els.sizePill.textContent = dimensions;
  els.spawnLabel.textContent = distribution;
  els.boardButtonLabel.textContent = `棋盘 ${dimensions}`;
  els.bestSizeLabel.textContent = `${dimensions} · ${distribution}`;
}

function announce(message) {
  els.announcer.textContent = "";
  window.setTimeout(() => {
    els.announcer.textContent = message;
  }, 30);
}

function showToast(message, duration = 3400) {
  clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.classList.add("is-visible");
  toastTimer = window.setTimeout(() => {
    els.toast.classList.remove("is-visible");
  }, duration);
}

/* --------------------------------------------------------------------------
   Setup dialog
   -------------------------------------------------------------------------- */

function openSetupDialog(mode = "settings") {
  setupMode = mode === "initial" && !state.started ? "initial" : "settings";
  if (els.setupDialog.open) return;

  const rows = state.started ? state.rows : readLastSize().rows;
  const cols = state.started ? state.cols : readLastSize().cols;
  const distribution = state.started
    ? state.spawnDistribution
    : readLastSpawnDistribution();

  els.rowsInput.value = String(rows);
  els.colsInput.value = String(cols);
  setSetupDistribution(distribution);
  els.setupClose.hidden = setupMode === "initial";
  els.setupEyebrow.textContent = setupMode === "initial" ? "准备开始" : "调整棋盘";
  els.setupTitleText.textContent = setupMode === "initial" ? "选择棋盘" : "调整棋盘";
  els.startGameLabel.textContent = setupMode === "initial" ? "开始游戏" : "开始新游戏";

  updateSetupPreview();
  els.setupDialog.showModal();
}

function selectedSetupDistribution() {
  const checked = els.spawnRadios.find((radio) => radio.checked);
  return normalizeSpawnDistribution(checked?.value);
}

function setSetupDistribution(distribution) {
  const id = normalizeSpawnDistribution(distribution);
  for (const radio of els.spawnRadios) {
    radio.checked = radio.value === id;
  }
}

function updateSetupPreview() {
  const rows = clampDimension(els.rowsInput.value);
  const cols = clampDimension(els.colsInput.value);
  const total = rows * cols;

  els.setupGridSummary.textContent = `${rows} × ${cols} · ${total} 格`;
  els.setupBestValue.textContent = formatNumber(
    readBest(rows, cols, selectedSetupDistribution()),
  );

  for (const chip of els.presetChips) {
    const preset = Number(chip.dataset.preset);
    chip.classList.toggle("is-active", rows === preset && cols === preset);
  }

  for (const button of els.stepperButtons) {
    const dimension = button.dataset.dimension;
    const delta = Number(button.dataset.delta);
    const current = dimension === "rows" ? rows : cols;
    const next = current + delta;
    button.disabled = next < 2 || next > 10;
  }
}

function setDimension(dimension, value) {
  const normalized = clampDimension(value);
  const input = dimension === "rows" ? els.rowsInput : els.colsInput;
  input.value = String(normalized);
  updateSetupPreview();
}

function normalizeSetupInputs() {
  const rows = clampDimension(els.rowsInput.value);
  const cols = clampDimension(els.colsInput.value);
  els.rowsInput.value = String(rows);
  els.colsInput.value = String(cols);
  updateSetupPreview();
}

function submitSetup(event) {
  event.preventDefault();
  const rows = clampDimension(els.rowsInput.value);
  const cols = clampDimension(els.colsInput.value);
  const distribution = selectedSetupDistribution();
  els.rowsInput.value = String(rows);
  els.colsInput.value = String(cols);
  if (els.setupDialog.open) els.setupDialog.close();
  beginGame(rows, cols, distribution);
}

/* --------------------------------------------------------------------------
   Game-over dialog
   -------------------------------------------------------------------------- */

function scheduleGameOverDialog() {
  clearTimeout(gameOverTimer);
  if (!state.started || !state.gameOver) return;
  gameOverTimer = window.setTimeout(showGameOverDialog, 420);
}

function showGameOverDialog() {
  if (!state.started || !state.gameOver) return;
  if (document.querySelector("dialog[open]")) return;

  els.finalScore.textContent = formatNumber(state.score);
  els.finalBest.textContent = formatNumber(state.best);
  els.gameOverNote.textContent = state.newRecord
    ? "刷新了该尺寸与分布下的最高分，漂亮。"
    : "最高分已按棋盘尺寸和新方块分布保存在这台设备上。";
  els.gameOverDialog.showModal();
}

/* --------------------------------------------------------------------------
   Events
   -------------------------------------------------------------------------- */

function bindEvents() {
  window.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    if (isTextEntry(event.target)) return;
    if (document.querySelector("dialog[open]")) return;

    const key = event.key.toLowerCase();
    const direction =
      {
        arrowup: "up",
        arrowdown: "down",
        arrowleft: "left",
        arrowright: "right",
        w: "up",
        s: "down",
        a: "left",
        d: "right",
      }[key] ?? null;

    if (!direction) return;
    event.preventDefault();
    void handleMove(direction);
  });

  els.board.addEventListener("pointerdown", (event) => {
    if (!state.started || state.busy || state.gameOver) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    swipeStart = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    };
    try {
      els.board.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is an enhancement; dragging still works without it.
    }
  });

  els.board.addEventListener("pointerup", (event) => {
    if (!swipeStart || event.pointerId !== swipeStart.id) return;
    const dx = event.clientX - swipeStart.x;
    const dy = event.clientY - swipeStart.y;
    swipeStart = null;

    const threshold = 22;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return;

    let direction;
    if (Math.abs(dx) > Math.abs(dy)) {
      direction = dx > 0 ? "right" : "left";
    } else {
      direction = dy > 0 ? "down" : "up";
    }
    void handleMove(direction);
  });

  els.board.addEventListener("pointercancel", () => {
    swipeStart = null;
  });

  els.newGameButton.addEventListener("click", () => {
    if (!state.started || state.busy) return;
    beginGame(state.rows, state.cols);
  });

  els.boardButton.addEventListener("click", () => {
    if (state.busy) return;
    openSetupDialog("settings");
  });

  els.themeToggle.addEventListener("click", () => {
    const next = currentTheme() === "dark" ? "light" : "dark";
    applyTheme(next, { persist: true });
    announce(next === "dark" ? "已切换到夜间模式" : "已切换到日间模式");
  });

  els.helpButton.addEventListener("click", () => {
    if (state.busy) return;
    if (!els.helpDialog.open) els.helpDialog.showModal();
  });

  els.helpClose.addEventListener("click", () => els.helpDialog.close());
  els.helpOkButton.addEventListener("click", () => els.helpDialog.close());

  els.setupClose.addEventListener("click", () => {
    if (setupMode === "settings") els.setupDialog.close();
  });

  els.setupForm.addEventListener("submit", submitSetup);
  els.rowsInput.addEventListener("input", updateSetupPreview);
  els.colsInput.addEventListener("input", updateSetupPreview);
  els.rowsInput.addEventListener("blur", normalizeSetupInputs);
  els.colsInput.addEventListener("blur", normalizeSetupInputs);

  for (const radio of els.spawnRadios) {
    radio.addEventListener("change", updateSetupPreview);
  }

  for (const button of els.stepperButtons) {
    button.addEventListener("click", () => {
      const dimension = button.dataset.dimension;
      const delta = Number(button.dataset.delta);
      const input = dimension === "rows" ? els.rowsInput : els.colsInput;
      setDimension(dimension, clampDimension(input.value) + delta);
    });
  }

  for (const chip of els.presetChips) {
    chip.addEventListener("click", () => {
      const preset = Number(chip.dataset.preset);
      els.rowsInput.value = String(preset);
      els.colsInput.value = String(preset);
      updateSetupPreview();
    });
  }

  els.setupDialog.addEventListener("cancel", (event) => {
    if (setupMode === "initial") event.preventDefault();
  });

  els.setupDialog.addEventListener("click", (event) => {
    if (event.target === els.setupDialog && setupMode === "settings") {
      els.setupDialog.close();
    }
  });

  els.helpDialog.addEventListener("click", (event) => {
    if (event.target === els.helpDialog) els.helpDialog.close();
  });

  els.gameOverClose.addEventListener("click", () => els.gameOverDialog.close());
  els.viewBoardButton.addEventListener("click", () => els.gameOverDialog.close());

  els.gameOverDialog.addEventListener("click", (event) => {
    if (event.target === els.gameOverDialog) els.gameOverDialog.close();
  });

  els.playAgainButton.addEventListener("click", () => {
    beginGame(state.rows, state.cols);
  });

  els.changeBoardButton.addEventListener("click", () => {
    els.gameOverDialog.close();
    openSetupDialog("settings");
  });

  els.installButton.addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    try {
      await deferredInstallPrompt.userChoice;
    } finally {
      deferredInstallPrompt = null;
      els.installButton.hidden = true;
    }
  });

  window.addEventListener("resize", scheduleFit);
  window.addEventListener("orientationchange", scheduleFit);
  window.visualViewport?.addEventListener("resize", scheduleFit);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") persistGame();
  });
  window.addEventListener("beforeunload", persistGame);
}

function scheduleFit() {
  window.cancelAnimationFrame(fitFrame);
  fitFrame = window.requestAnimationFrame(fitBoard);
}

function isTextEntry(target) {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest("input, textarea, select, [contenteditable='true']"),
  );
}

/* --------------------------------------------------------------------------
   PWA
   -------------------------------------------------------------------------- */

function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;

  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // Offline support is an enhancement; gameplay never depends on it.
    });
  });
}

function setupInstallation() {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
  if (standalone) {
    els.installButton.hidden = true;
    return;
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    els.installButton.hidden = false;
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    els.installButton.hidden = true;
    showToast("2048 已安装，可以离线游玩了。");
  });
}

/* Expose a tiny read-only snapshot in development tools; no game mutations. */
Object.defineProperty(window, "__2048", {
  value: {
    get snapshot() {
      return {
        rows: state.rows,
        cols: state.cols,
        board: state.board.map((row) => row.slice()),
        score: state.score,
        best: state.best,
        spawnDistribution: state.spawnDistribution,
        gameOver: state.gameOver,
      };
    },
  },
  configurable: false,
  writable: false,
});
