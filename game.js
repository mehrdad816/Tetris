/*
CodePen setup (JS panel):
- Paste this entire script into the JS panel.
- Make sure JS is set to plain ES6 or Babel (no modules needed).
*/

/**
 * TETRIS GAME
 * -----------
 * Single-file, modular vanilla JS implementation.
 * Wrapped in an IIFE to avoid global pollution.
 *
 * Major extension points are marked with "TODO(feature-name)" comments.
 */

(() => {
  "use strict";

  /** -----------------------------
   *  Constants & Configuration
   *  ----------------------------- */

  const COLS = 10;
  const ROWS = 20;
  const CELL_SIZE = 30; // Used as base; canvas is sized 300 x 600 accordingly.

  const LEVEL_LINE_STEP = 10; // Lines per level.
  const GRAVITY_BY_LEVEL = level => {
    // Lower is faster; ms per grid row.
    const base = 1000;
    const step = 80;
    return Math.max(120, base - (level - 1) * step);
  };

  const SCORE_TABLE = {
    1: 100,
    2: 300,
    3: 500,
    4: 800
  };

  const KEY = {
    LEFT: "ArrowLeft",
    RIGHT: "ArrowRight",
    DOWN: "ArrowDown",
    UP: "ArrowUp",
    SPACE: " ",
    X: "x",
    X_UPPER: "X",
    Z: "z",
    Z_UPPER: "Z",
    P: "p",
    P_UPPER: "P",
    ESC: "Escape"
  };

  const COLORS = {
    I: "#00ffff",
    J: "#4169e1",
    L: "#ffb347",
    O: "#ffd700",
    S: "#7fff00",
    T: "#ba55d3",
    Z: "#ff4d6a"
  };

  const PIECES = {
    I: [
      [[0, 0, 0, 0],
       [1, 1, 1, 1],
       [0, 0, 0, 0],
       [0, 0, 0, 0]],
      [[0, 0, 1, 0],
       [0, 0, 1, 0],
       [0, 0, 1, 0],
       [0, 0, 1, 0]]
    ],
    J: [
      [[1, 0, 0],
       [1, 1, 1],
       [0, 0, 0]],
      [[0, 1, 1],
       [0, 1, 0],
       [0, 1, 0]],
      [[0, 0, 0],
       [1, 1, 1],
       [0, 0, 1]],
      [[0, 1, 0],
       [0, 1, 0],
       [1, 1, 0]]
    ],
    L: [
      [[0, 0, 1],
       [1, 1, 1],
       [0, 0, 0]],
      [[0, 1, 0],
       [0, 1, 0],
       [0, 1, 1]],
      [[0, 0, 0],
       [1, 1, 1],
       [1, 0, 0]],
      [[1, 1, 0],
       [0, 1, 0],
       [0, 1, 0]]
    ],
    O: [
      [[1, 1],
       [1, 1]]
    ],
    S: [
      [[0, 1, 1],
       [1, 1, 0],
       [0, 0, 0]],
      [[0, 1, 0],
       [0, 1, 1],
       [0, 0, 1]]
    ],
    T: [
      [[0, 1, 0],
       [1, 1, 1],
       [0, 0, 0]],
      [[0, 1, 0],
       [0, 1, 1],
       [0, 1, 0]],
      [[0, 0, 0],
       [1, 1, 1],
       [0, 1, 0]],
      [[0, 1, 0],
       [1, 1, 0],
       [0, 1, 0]]
    ],
    Z: [
      [[1, 1, 0],
       [0, 1, 1],
       [0, 0, 0]],
      [[0, 0, 1],
       [0, 1, 1],
       [0, 1, 0]]
    ]
  };

  const GAME_STATE = {
    MENU: "menu",
    RUNNING: "running",
    PAUSED: "paused",
    OVER: "over"
  };

  const LOCALSTORAGE_KEY = "tetris_high_score_v1";

  /** -----------------------------
   *  Utility helpers
   *  ----------------------------- */

  const randomChoice = arr => arr[Math.floor(Math.random() * arr.length)];

  const deepCloneMatrix = m => m.map(row => row.slice());

  /** -----------------------------
   *  Audio (WebAudio API)
   *  ----------------------------- */

  class SoundManager {
    constructor() {
      this.audioCtx = null;
      this.enabled = true;
      this.unlockHandler = this._tryInitOnUserGesture.bind(this);
      this._attachUnlockListeners();
    }

    _attachUnlockListeners() {
      ["pointerdown", "keydown", "touchstart"].forEach(ev =>
        window.addEventListener(ev, this.unlockHandler, { once: true })
      );
    }

    _tryInitOnUserGesture() {
      if (!this.audioCtx) {
        try {
          this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        } catch (e) {
          this.enabled = false;
        }
      }
    }

    _playBeep({ freq = 440, duration = 0.06, type = "square", gain = 0.08 } = {}) {
      if (!this.enabled) return;
      if (!this.audioCtx) this._tryInitOnUserGesture();
      if (!this.audioCtx) return;

      const ctx = this.audioCtx;
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc.type = type;
      osc.frequency.value = freq;

      const now = ctx.currentTime;
      gainNode.gain.setValueAtTime(0, now);
      gainNode.gain.linearRampToValueAtTime(gain, now + 0.005);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gainNode).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.03);
    }

    playMove() {
      this._playBeep({ freq: 220, duration: 0.03, type: "square", gain: 0.05 });
    }

    playRotate() {
      this._playBeep({ freq: 520, duration: 0.04, type: "square", gain: 0.07 });
    }

    playLock() {
      this._playBeep({ freq: 260, duration: 0.06, type: "square", gain: 0.1 });
    }

    playLineClear(lines) {
      const base = 680;
      for (let i = 0; i < lines; i++) {
        setTimeout(
          () => this._playBeep({ freq: base + i * 80, duration: 0.09, type: "square", gain: 0.12 }),
          i * 70
        );
      }
    }

    playLevelUp() {
      [780, 980, 1180].forEach((f, i) => {
        setTimeout(
          () => this._playBeep({ freq: f, duration: 0.08, type: "square", gain: 0.13 }),
          i * 80
        );
      });
    }

    playGameOver() {
      [520, 360, 200].forEach((f, i) => {
        setTimeout(
          () => this._playBeep({ freq: f, duration: 0.16, type: "triangle", gain: 0.14 }),
          i * 120
        );
      });
    }
  }

  /** -----------------------------
   *  Core game model
   *  ----------------------------- */

  class Piece {
    constructor(type) {
      this.type = type;
      this.rotations = PIECES[type].map(deepCloneMatrix);
      this.rotationIndex = 0;
      this.matrix = this.rotations[0];
      this.x = 3; // spawn column
      this.y = -2; // spawn above visible board
    }

    get size() {
      return this.matrix.length;
    }

    rotate(dir) {
      const len = this.rotations.length;
      if (dir === 1) {
        this.rotationIndex = (this.rotationIndex + 1) % len;
      } else {
        this.rotationIndex = (this.rotationIndex - 1 + len) % len;
      }
      this.matrix = this.rotations[this.rotationIndex];
    }

    clone() {
      const p = new Piece(this.type);
      p.rotations = this.rotations;
      p.rotationIndex = this.rotationIndex;
      p.matrix = this.matrix;
      p.x = this.x;
      p.y = this.y;
      return p;
    }
  }

  class Game {
    constructor(soundManager) {
      this.sound = soundManager;
      this.reset();
    }

    reset() {
      this.board = this._createEmptyBoard();
      this.current = null;
      this.next = this._randomPiece();
      this.score = 0;
      this.level = 1;
      this.linesCleared = 0;
      this.state = GAME_STATE.MENU;
      this.dropInterval = GRAVITY_BY_LEVEL(this.level);
      this.lastDropTime = 0;
      this.softDropActive = false;
      this.clearingLines = [];
      this.clearAnimTime = 0;
      this.highScore = this._loadHighScore();
    }

    _createEmptyBoard() {
      return Array.from({ length: ROWS }, () =>
        Array.from({ length: COLS }, () => null)
      );
    }

    _randomPiece() {
      const types = Object.keys(PIECES);
      return new Piece(randomChoice(types));
    }

    _loadHighScore() {
      try {
        const v = window.localStorage.getItem(LOCALSTORAGE_KEY);
        return v ? parseInt(v, 10) || 0 : 0;
      } catch (e) {
        return 0;
      }
    }

    _saveHighScore() {
      if (this.score <= this.highScore) return;
      this.highScore = this.score;
      try {
        window.localStorage.setItem(LOCALSTORAGE_KEY, String(this.highScore));
      } catch (e) {
        // ignore
      }
    }

    _updateDropInterval() {
      this.dropInterval = GRAVITY_BY_LEVEL(this.level);
    }

    start() {
      if (this.state === GAME_STATE.RUNNING) return;
      this.reset();
      this.state = GAME_STATE.RUNNING;
      this.spawnPiece();
    }

    spawnPiece() {
      this.current = this.next;
      this.current.x = 3;
      this.current.y = -2;
      this.next = this._randomPiece();

      if (this._collides(this.current.x, this.current.y, this.current.matrix)) {
        this.gameOver();
      }
    }

    gameOver() {
      this.state = GAME_STATE.OVER;
      this._saveHighScore();
      this.sound.playGameOver();
    }

    pauseToggle() {
      if (this.state === GAME_STATE.RUNNING) {
        this.state = GAME_STATE.PAUSED;
      } else if (this.state === GAME_STATE.PAUSED) {
        this.state = GAME_STATE.RUNNING;
      }
    }

    _collides(offsetX, offsetY, matrix) {
      for (let y = 0; y < matrix.length; y++) {
        for (let x = 0; x < matrix[y].length; x++) {
          if (!matrix[y][x]) continue;
          const newX = offsetX + x;
          const newY = offsetY + y;
          if (newX < 0 || newX >= COLS || newY >= ROWS) {
            return true;
          }
          if (newY >= 0 && this.board[newY][newX]) {
            return true;
          }
        }
      }
      return false;
    }

    move(dx, dy) {
      if (this.state !== GAME_STATE.RUNNING || !this.current) return false;
      const newX = this.current.x + dx;
      const newY = this.current.y + dy;
      if (!this._collides(newX, newY, this.current.matrix)) {
        this.current.x = newX;
        this.current.y = newY;
        this.sound.playMove();
        return true;
      }
      return false;
    }

    softDropStart() {
      this.softDropActive = true;
    }

    softDropStop() {
      this.softDropActive = false;
    }

    rotate(dir) {
      if (this.state !== GAME_STATE.RUNNING || !this.current) return;
      const clone = this.current.clone();
      clone.rotate(dir);

      const offsets = [
        { x: 0, y: 0 },
        { x: -1, y: 0 },
        { x: 1, y: 0 },
        { x: -2, y: 0 },
        { x: 2, y: 0 }
      ];

      for (const off of offsets) {
        if (!this._collides(clone.x + off.x, clone.y + off.y, clone.matrix)) {
          this.current = clone;
          this.current.x += off.x;
          this.current.y += off.y;
          this.sound.playRotate();
          return;
        }
      }
    }

    _lockPiece() {
      const m = this.current.matrix;
      for (let y = 0; y < m.length; y++) {
        for (let x = 0; x < m[y].length; x++) {
          if (!m[y][x]) continue;
          const boardX = this.current.x + x;
          const boardY = this.current.y + y;
          if (boardY < 0) {
            // Piece locked above visible area: game over.
            this.gameOver();
            return;
          }
          if (boardY >= 0 && boardY < ROWS && boardX >= 0 && boardX < COLS) {
            this.board[boardY][boardX] = this.current.type;
          }
        }
      }
      this.sound.playLock();
      this._checkForLineClears();
    }

    _checkForLineClears() {
      const fullRows = [];
      for (let y = 0; y < ROWS; y++) {
        if (this.board[y].every(cell => cell !== null)) {
          fullRows.push(y);
        }
      }

      if (fullRows.length === 0) {
        this.spawnPiece();
        return;
      }

      // Mark lines for clearing and animate (flash).
      this.clearingLines = fullRows;
      this.clearAnimTime = performance.now();
      this._addLineClearScore(fullRows.length);

      // After small delay, actually clear.
      setTimeout(() => {
        this._actuallyRemoveLines(fullRows);
        this.spawnPiece();
      }, 150);

      this.sound.playLineClear(fullRows.length);
    }

    _actuallyRemoveLines(rowsToClear) {
      rowsToClear.sort((a, b) => a - b);
      for (const rowIdx of rowsToClear) {
        this.board.splice(rowIdx, 1);
        this.board.unshift(Array.from({ length: COLS }, () => null));
      }
      this.clearingLines = [];

      this.linesCleared += rowsToClear.length;
      const newLevel = Math.floor(this.linesCleared / LEVEL_LINE_STEP) + 1;
      if (newLevel > this.level) {
        this.level = newLevel;
        this._updateDropInterval();
        this.sound.playLevelUp();
      }
    }

    _addLineClearScore(lines) {
      const base = SCORE_TABLE[lines] || 0;
      this.score += base * this.level;
    }

    tick(time) {
      if (this.state !== GAME_STATE.RUNNING) return;

      // If in clear animation, allow rendering to flash; do not drop.
      if (this.clearingLines.length > 0) {
        return;
      }

      const interval = this.softDropActive ? this.dropInterval / 10 : this.dropInterval;

      if (time - this.lastDropTime > interval) {
        this.lastDropTime = time;
        if (!this.current) return;

        // Try to move piece down.
        const moved = this.move(0, 1);
        if (moved && this.softDropActive) {
          this.score += 1; // soft drop: +1 per cell
        }

        if (!moved) {
          // Could not move: lock and spawn.
          this._lockPiece();
        }
      }
    }

    hardDrop() {
      if (this.state !== GAME_STATE.RUNNING || !this.current) return;
      let cellsDropped = 0;
      while (!this._collides(this.current.x, this.current.y + 1, this.current.matrix)) {
        this.current.y += 1;
        cellsDropped++;
      }
      if (cellsDropped > 0) {
        this.score += cellsDropped * 2; // hard drop: +2 per cell
      }
      this._lockPiece();
    }
  }

  /** -----------------------------
   *  Renderer
   *  ----------------------------- */

  class Renderer {
    constructor(game, canvas, nextCanvas) {
      this.game = game;
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.nextCanvas = nextCanvas;
      this.nextCtx = nextCanvas.getContext("2d");
      
      // Fixed next canvas for mobile/tablet
      const nextCanvasFixed = document.getElementById("next-canvas-fixed");
      this.nextCanvasFixed = nextCanvasFixed;
      this.nextCtxFixed = nextCanvasFixed ? nextCanvasFixed.getContext("2d") : null;

      this.bgGradient = null;
      this._initCanvasScaling();
      this._updateGradients();
      window.addEventListener("resize", () => {
        this._initCanvasScaling();
        this._updateGradients();
      });
    }

    _initCanvasScaling() {
      // Canvas already has logical size 300x600; rely on CSS for responsive scaling.
      this.cellSize = CELL_SIZE;
    }

    _updateGradients() {
      this.bgGradient = this.ctx.createLinearGradient(0, 0, 0, this.canvas.height);
      this.bgGradient.addColorStop(0, "#05060b");
      this.bgGradient.addColorStop(1, "#090b15");
    }

    _drawBoardBackground() {
      const { ctx, canvas, bgGradient } = this;
      ctx.fillStyle = bgGradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Subtle grid
      ctx.strokeStyle = "rgba(40, 46, 66, 0.6)";
      ctx.lineWidth = 1;
      for (let x = 0; x <= COLS; x++) {
        const px = x * this.cellSize + 0.5;
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, canvas.height);
        ctx.stroke();
      }
      for (let y = 0; y <= ROWS; y++) {
        const py = y * this.cellSize + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(canvas.width, py);
        ctx.stroke();
      }
    }

    _drawCell(x, y, type, options = {}) {
      const { ctx, cellSize } = this;
      const px = x * cellSize;
      const py = y * cellSize;

      const color = COLORS[type] || "#ffffff";
      const isGhost = options.ghost;
      const isClearing = options.clearing;

      if (isGhost) {
        ctx.fillStyle = this._withAlpha(color, 0.14);
        ctx.fillRect(px + 1, py + 1, cellSize - 2, cellSize - 2);
        return;
      }

      const baseColor = isClearing ? "#ffffff" : color;
      ctx.fillStyle = baseColor;
      ctx.strokeStyle = isClearing ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.55)";
      ctx.lineWidth = 2;

      // Main block
      ctx.fillRect(px + 1, py + 1, cellSize - 2, cellSize - 2);
      ctx.strokeRect(px + 1, py + 1, cellSize - 2, cellSize - 2);

      // Top highlight
      const grad = ctx.createLinearGradient(px, py, px, py + cellSize);
      grad.addColorStop(0, "rgba(255,255,255,0.85)");
      grad.addColorStop(0.4, "rgba(255,255,255,0.25)");
      grad.addColorStop(1, "rgba(255,255,255,0.00)");
      ctx.fillStyle = grad;
      ctx.fillRect(px + 2, py + 2, cellSize - 4, cellSize * 0.35);

      // Inset
      ctx.strokeStyle = "rgba(0,0,0,0.35)";
      ctx.strokeRect(px + 3, py + 3, cellSize - 6, cellSize - 6);
    }

    _withAlpha(hex, alpha) {
      const c = hex.replace("#", "");
      const bigint = parseInt(c, 16);
      const r = (bigint >> 16) & 255;
      const g = (bigint >> 8) & 255;
      const b = bigint & 255;
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    _computeGhostPiece() {
      const { current, board } = this.game;
      if (!current) return null;

      const ghost = current.clone();
      while (true) {
        const collides = this._collidesBoard(ghost.x, ghost.y + 1, ghost.matrix, board);
        if (collides) break;
        ghost.y += 1;
      }
      return ghost;
    }

    _collidesBoard(offsetX, offsetY, matrix, board) {
      for (let y = 0; y < matrix.length; y++) {
        for (let x = 0; x < matrix[y].length; x++) {
          if (!matrix[y][x]) continue;
          const newX = offsetX + x;
          const newY = offsetY + y;
          if (newX < 0 || newX >= COLS || newY >= ROWS) {
            return true;
          }
          if (newY >= 0 && board[newY][newX]) {
            return true;
          }
        }
      }
      return false;
    }

    render(time) {
      this._drawBoardBackground();
      this._drawBoard(time);
      this._drawNext();
    }

    _drawBoard(time) {
      const { ctx } = this;
      const { board, current, clearingLines, clearAnimTime } = this.game;

      const flashing =
        clearingLines.length > 0 && time - clearAnimTime < 140;

      // Draw settled board
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          const cell = board[y][x];
          if (!cell) continue;
          const isClearing = flashing && clearingLines.includes(y);
          this._drawCell(x, y, cell, { clearing: isClearing });
        }
      }

      // Ghost piece
      const ghost = this._computeGhostPiece();
      if (ghost && (!flashing || clearingLines.length === 0)) {
        const m = ghost.matrix;
        for (let y = 0; y < m.length; y++) {
          for (let x = 0; x < m[y].length; x++) {
            if (!m[y][x]) continue;
            const bx = ghost.x + x;
            const by = ghost.y + y;
            if (by < 0 || by >= ROWS || bx < 0 || bx >= COLS) continue;
            if (!board[by][bx]) {
              this._drawCell(bx, by, ghost.type, { ghost: true });
            }
          }
        }
      }

      // Active piece
      if (current && (!flashing || clearingLines.length === 0)) {
        const m = current.matrix;
        for (let y = 0; y < m.length; y++) {
          for (let x = 0; x < m[y].length; x++) {
            if (!m[y][x]) continue;
            const bx = current.x + x;
            const by = current.y + y;
            if (by < 0 || by >= ROWS || bx < 0 || bx >= COLS) continue;
            this._drawCell(bx, by, current.type);
          }
        }
      }
    }

    _drawNext() {
      // Draw to main next canvas (desktop sidebar)
      this._drawNextToCanvas(this.nextCtx, this.nextCanvas);
      
      // Draw to fixed next canvas (mobile/tablet)
      if (this.nextCtxFixed && this.nextCanvasFixed) {
        this._drawNextToCanvas(this.nextCtxFixed, this.nextCanvasFixed);
      }
    }

    _drawNextToCanvas(ctx, canvas) {
      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);

      const next = this.game.next;
      if (!next) return;

      const size = next.matrix.length;
      // Adjust cell size based on canvas dimensions
      const maxCell = Math.min(width, height) / (size + 1);
      const cell = Math.min(20, maxCell);
      const total = size * cell;
      const offsetX = (width - total) / 2;
      const offsetY = (height - total) / 2;

      ctx.fillStyle = "#05060b";
      ctx.fillRect(0, 0, width, height);

      const m = next.matrix;
      for (let y = 0; y < m.length; y++) {
        for (let x = 0; x < m[y].length; x++) {
          if (!m[y][x]) continue;
          const px = offsetX + x * cell;
          const py = offsetY + y * cell;
          const color = COLORS[next.type];
          ctx.fillStyle = color;
          ctx.fillRect(px + 1, py + 1, cell - 2, cell - 2);
          ctx.strokeStyle = "rgba(0,0,0,0.6)";
          ctx.strokeRect(px + 1, py + 1, cell - 2, cell - 2);
        }
      }
    }
  }

  /** -----------------------------
   *  Input manager (keyboard + touch)
   *  ----------------------------- */

  class InputManager {
    constructor(game, renderer, elements) {
      this.game = game;
      this.renderer = renderer;
      this.elements = elements;
      this._bindHandlers();
    }

    _bindHandlers() {
      // Keyboard
      window.addEventListener("keydown", e => this._onKeyDown(e));
      window.addEventListener("keyup", e => this._onKeyUp(e));

      // Main action button
      this.elements.mainButton.addEventListener("click", () => {
        this._onMainButton();
      });

      // Overlay click for mobile pause / resume
      this.elements.overlay.addEventListener("click", () => {
        if (this.game.state === GAME_STATE.MENU || this.game.state === GAME_STATE.OVER) {
          this.game.start();
          this._updateStatusOverlay();
        } else if (this.game.state === GAME_STATE.PAUSED) {
          this.game.pauseToggle();
          this._updateStatusOverlay();
        }
      });

      // Touch (swipes + tap)
      this._setupTouchControls();

      // Mobile/Tablet button controls
      this._setupMobileButtons();
    }

    _onMainButton() {
      if (this.game.state === GAME_STATE.MENU || this.game.state === GAME_STATE.OVER) {
        this.game.start();
      } else if (this.game.state === GAME_STATE.RUNNING) {
        this.game.pauseToggle();
      } else if (this.game.state === GAME_STATE.PAUSED) {
        this.game.pauseToggle();
      }
      this._updateStatusOverlay();
    }

    _onKeyDown(e) {
      const key = e.key;
      if (this.game.state === GAME_STATE.MENU) {
        if (key === KEY.SPACE || key === KEY.UP || key === KEY.X || key === KEY.X_UPPER) {
          this.game.start();
          this._updateStatusOverlay();
          e.preventDefault();
        }
        return;
      }

      if (key === KEY.P || key === KEY.P_UPPER || key === KEY.ESC) {
        this.game.pauseToggle();
        this._updateStatusOverlay();
        e.preventDefault();
        return;
      }

      if (this.game.state !== GAME_STATE.RUNNING) {
        return;
      }

      switch (key) {
        case KEY.LEFT:
          this.game.move(-1, 0);
          e.preventDefault();
          break;
        case KEY.RIGHT:
          this.game.move(1, 0);
          e.preventDefault();
          break;
        case KEY.DOWN:
          this.game.softDropStart();
          e.preventDefault();
          break;
        case KEY.SPACE:
          this.game.hardDrop();
          e.preventDefault();
          break;
        case KEY.UP:
        case KEY.X:
        case KEY.X_UPPER:
          this.game.rotate(1);
          e.preventDefault();
          break;
        case KEY.Z:
        case KEY.Z_UPPER:
          this.game.rotate(-1);
          e.preventDefault();
          break;
      }
    }

    _onKeyUp(e) {
      if (e.key === KEY.DOWN) {
        this.game.softDropStop();
      }
    }

    _setupTouchControls() {
      const canvas = this.elements.canvas;
      let startX = 0;
      let startY = 0;
      let touchStartTime = 0;
      const SWIPE_THRESHOLD = 24; // px
      const TAP_TIME = 220; // ms

      const getTouchPos = ev => {
        const t = ev.touches[0] || ev.changedTouches[0];
        return { x: t.clientX, y: t.clientY };
      };

      canvas.addEventListener("touchstart", ev => {
        if (ev.touches.length > 1) return;
        const pos = getTouchPos(ev);
        startX = pos.x;
        startY = pos.y;
        touchStartTime = performance.now();
      });

      canvas.addEventListener("touchend", ev => {
        if (this.game.state === GAME_STATE.MENU || this.game.state === GAME_STATE.OVER) {
          this.game.start();
          this._updateStatusOverlay();
          return;
        }

        if (this.game.state === GAME_STATE.PAUSED) {
          this.game.pauseToggle();
          this._updateStatusOverlay();
          return;
        }

        if (this.game.state !== GAME_STATE.RUNNING) return;

        const pos = getTouchPos(ev);
        const dx = pos.x - startX;
        const dy = pos.y - startY;
        const dt = performance.now() - touchStartTime;

        const adx = Math.abs(dx);
        const ady = Math.abs(dy);

        if (adx < SWIPE_THRESHOLD && ady < SWIPE_THRESHOLD && dt < TAP_TIME) {
          // Tap -> rotate clockwise
          this.game.rotate(1);
          return;
        }

        if (adx > ady) {
          // Horizontal swipe
          if (dx > SWIPE_THRESHOLD) {
            this.game.move(1, 0);
          } else if (dx < -SWIPE_THRESHOLD) {
            this.game.move(-1, 0);
          }
        } else {
          // Vertical swipe
          if (dy > SWIPE_THRESHOLD) {
            // Swipe down -> hard drop
            this.game.hardDrop();
          } else if (dy < -SWIPE_THRESHOLD) {
            // Swipe up -> rotate
            this.game.rotate(1);
          }
        }
      });
    }

    _setupMobileButtons() {
      const btnLeft = document.getElementById("btn-left");
      const btnRight = document.getElementById("btn-right");
      const btnDown = document.getElementById("btn-down");
      const btnRotate = document.getElementById("btn-rotate");
      const btnHardDrop = document.getElementById("btn-hard-drop");

      if (!btnLeft || !btnRight || !btnDown || !btnRotate || !btnHardDrop) {
        return; // Buttons not found, skip setup
      }

      // Prevent default touch behavior and handle clicks
      [btnLeft, btnRight, btnDown, btnRotate, btnHardDrop].forEach(btn => {
        btn.addEventListener("touchstart", e => {
          e.preventDefault();
          e.stopPropagation();
        });
        btn.addEventListener("touchend", e => {
          e.preventDefault();
          e.stopPropagation();
        });
      });

      // Left button
      btnLeft.addEventListener("click", e => {
        e.preventDefault();
        e.stopPropagation();
        if (this.game.state === GAME_STATE.RUNNING) {
          this.game.move(-1, 0);
        }
      });

      btnLeft.addEventListener("touchstart", e => {
        e.preventDefault();
        e.stopPropagation();
        if (this.game.state === GAME_STATE.RUNNING) {
          this.game.move(-1, 0);
        }
      });

      // Right button
      btnRight.addEventListener("click", e => {
        e.preventDefault();
        e.stopPropagation();
        if (this.game.state === GAME_STATE.RUNNING) {
          this.game.move(1, 0);
        }
      });

      btnRight.addEventListener("touchstart", e => {
        e.preventDefault();
        e.stopPropagation();
        if (this.game.state === GAME_STATE.RUNNING) {
          this.game.move(1, 0);
        }
      });

      // Down button (soft drop)
      let downInterval = null;
      const startSoftDrop = () => {
        if (this.game.state === GAME_STATE.RUNNING) {
          this.game.softDropStart();
        }
      };
      const stopSoftDrop = () => {
        if (this.game.softDropActive) {
          this.game.softDropStop();
        }
        if (downInterval) {
          clearInterval(downInterval);
          downInterval = null;
        }
      };

      btnDown.addEventListener("touchstart", e => {
        e.preventDefault();
        e.stopPropagation();
        startSoftDrop();
        downInterval = setInterval(() => {
          if (this.game.state === GAME_STATE.RUNNING) {
            this.game.move(0, 1);
          }
        }, 50);
      });

      btnDown.addEventListener("touchend", e => {
        e.preventDefault();
        e.stopPropagation();
        stopSoftDrop();
      });

      btnDown.addEventListener("touchcancel", e => {
        e.preventDefault();
        e.stopPropagation();
        stopSoftDrop();
      });

      // Rotate button
      btnRotate.addEventListener("click", e => {
        e.preventDefault();
        e.stopPropagation();
        if (this.game.state === GAME_STATE.RUNNING) {
          this.game.rotate(1);
        }
      });

      btnRotate.addEventListener("touchstart", e => {
        e.preventDefault();
        e.stopPropagation();
        if (this.game.state === GAME_STATE.RUNNING) {
          this.game.rotate(1);
        }
      });

      // Hard drop button
      btnHardDrop.addEventListener("click", e => {
        e.preventDefault();
        e.stopPropagation();
        if (this.game.state === GAME_STATE.RUNNING) {
          this.game.hardDrop();
        }
      });

      btnHardDrop.addEventListener("touchstart", e => {
        e.preventDefault();
        e.stopPropagation();
        if (this.game.state === GAME_STATE.RUNNING) {
          this.game.hardDrop();
        }
      });
    }

    _updateStatusOverlay() {
      const { overlay, statusContent, mainButton } = this.elements;
      const state = this.game.state;

      let title = "";
      let body = "";
      let cta = "";

      if (state === GAME_STATE.MENU) {
        title = "Ready?";
        body = "Press Start or Space/Up to begin.";
        cta = "Use arrow keys & space, or swipe on mobile.";
        mainButton.textContent = "Start";
      } else if (state === GAME_STATE.RUNNING) {
        overlay.classList.remove("visible");
        mainButton.textContent = "Pause";
        return;
      } else if (state === GAME_STATE.PAUSED) {
        title = "Paused";
        body = "Press Resume, P or Esc to continue.";
        cta = "Tap this panel on mobile to resume.";
        mainButton.textContent = "Resume";
      } else if (state === GAME_STATE.OVER) {
        title = "Game Over";
        body = "Press Start or Space/Up to play again.";
        cta = "Try to beat the high score!";
        mainButton.textContent = "Restart";
      }

      statusContent.innerHTML = `
        <h2 class="status-title">${title}</h2>
        <p class="status-body">${body}</p>
        <p class="status-cta">${cta}</p>
      `;
      overlay.classList.add("visible");
    }
  }

  /** -----------------------------
   *  UI / Game loop bootstrap
   *  ----------------------------- */

  function main() {
    const canvas = document.getElementById("game-canvas");
    const nextCanvas = document.getElementById("next-canvas");
    const overlay = document.getElementById("status-overlay");
    const statusContent = document.getElementById("status-content");
    const mainButton = document.getElementById("btn-main-action");

    const scoreEl = document.getElementById("score-value");
    const highScoreEl = document.getElementById("highscore-value");
    const levelEl = document.getElementById("level-value");
    const linesEl = document.getElementById("lines-value");

    const soundManager = new SoundManager();
    const game = new Game(soundManager);
    const renderer = new Renderer(game, canvas, nextCanvas);

    const input = new InputManager(game, renderer, {
      canvas,
      overlay,
      statusContent,
      mainButton
    });

    // Initial overlay
    input._updateStatusOverlay();
    highScoreEl.textContent = game.highScore.toString();

    let lastTime = 0;

    function loop(time) {
      requestAnimationFrame(loop);
      if (!time) return;
      game.tick(time);
      renderer.render(time);

      // Update stats UI
      if (lastTime === 0 || time - lastTime > 1000 / 30) {
        scoreEl.textContent = game.score.toString();
        linesEl.textContent = game.linesCleared.toString();
        levelEl.textContent = game.level.toString();
        highScoreEl.textContent = game.highScore.toString();
        lastTime = time;
      }

      if (game.state === GAME_STATE.OVER) {
        game._saveHighScore();
        input._updateStatusOverlay();
      }
    }

    requestAnimationFrame(loop);

    // Scroll detection for fixed next piece (mobile/tablet)
    const nextFixedWrapper = document.getElementById("next-fixed-wrapper");
    if (nextFixedWrapper) {
      let scrollTimeout = null;
      const handleScroll = () => {
        if (scrollTimeout) {
          clearTimeout(scrollTimeout);
        }
        scrollTimeout = setTimeout(() => {
          const scrollY = window.scrollY || window.pageYOffset;
          const wasScrolled = nextFixedWrapper.classList.contains("scrolled");
          if (scrollY > 100) {
            if (!wasScrolled) {
              nextFixedWrapper.classList.add("scrolled");
              // Trigger re-render after transition for proper sizing
              setTimeout(() => renderer.render(performance.now()), 350);
            }
          } else {
            if (wasScrolled) {
              nextFixedWrapper.classList.remove("scrolled");
              // Trigger re-render after transition for proper sizing
              setTimeout(() => renderer.render(performance.now()), 350);
            }
          }
        }, 10);
      };

      window.addEventListener("scroll", handleScroll, { passive: true });
      handleScroll(); // Initial check
    }

    // TODO(hold-piece): Add "hold" piece mechanic with its own canvas and key binding (e.g., C).
    // TODO(music): Add background music using WebAudio (looped track, volume control).
    // TODO(mobile-controls): Add on-screen touch buttons for precise mobile control.
    // TODO(pause-menu): Add settings in pause overlay (sound toggle, DAS/ARR speed tweaks).
    // TODO(skins): Add multiple visual themes and piece skins, switchable via settings.
  }

  window.addEventListener("load", main);
})();


