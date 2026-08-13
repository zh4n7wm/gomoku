const Render = {
  canvas: null,
  ctx: null,
  size: 0,
  cell: 0,
  margin: 0,
  hover: null,

  setup() {
    this.canvas = document.getElementById('board');
    this.ctx = this.canvas.getContext('2d');
    this.resize();
    this.canvas.addEventListener('pointermove', (e) => {
      const cell = this.cellAt(e);
      this.hover = cell;
      this.draw(window.app.game);
    });
    this.canvas.addEventListener('pointerleave', () => {
      this.hover = null;
      this.draw(window.app.game);
    });
    window.addEventListener('resize', () => {
      this.resize();
      this.draw(window.app.game);
    });
  },

  resize() {
    // 扣除顶部栏/控件/提示的高度,棋盘在横屏时也能完整放下(不被裁切)
    const el = (sel) => document.querySelector(sel);
    const appEl = el('#app');
    const cs = appEl ? getComputedStyle(appEl) : null;
    const padV = cs ? (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) : 0;
    const gap = cs ? (parseFloat(cs.gap) || 10) : 10;
    const usedH = ['#topbar', '#controls', '#hint'].reduce(
      (s, sel) => s + (el(sel)?.offsetHeight || 0), 0) + padV + gap * 3;
    const availW = window.innerWidth - 24;
    const availH = window.innerHeight - usedH;
    const size = Math.max(200, Math.min(availW, availH, 620));
    const dpr = window.devicePixelRatio || 1;
    this.canvas.style.width = size + 'px';
    this.canvas.style.height = size + 'px';
    this.canvas.width = Math.round(size * dpr);
    this.canvas.height = Math.round(size * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.size = size;
    this.margin = size * 0.05;
    this.cell = (size - 2 * this.margin) / (SIZE - 1);
  },

  // 事件坐标 → 最近的交叉点(距离超过半格则返回 null)
  cellAt(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const c = Math.round((x - this.margin) / this.cell);
    const r = Math.round((y - this.margin) / this.cell);
    const px = this.margin + c * this.cell;
    const py = this.margin + r * this.cell;
    if (r < 0 || c < 0 || r >= SIZE || c >= SIZE) return null;
    if (Math.hypot(x - px, y - py) > this.cell * 0.5) return null;
    return { r, c };
  },

  pt(r, c) {
    return { x: this.margin + c * this.cell, y: this.margin + r * this.cell };
  },

  draw(game) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.size, this.size);
    this.drawBoard();
    if (!game) return;
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (game.board[r][c]) this.drawStone(r, c, game.board[r][c], false);
      }
    }
    if (game.lastMove) this.drawLastMark(game.lastMove.r, game.lastMove.c);
    this.drawHover();
  },

  drawBoard() {
    const ctx = this.ctx;
    // 木质底
    const g = ctx.createLinearGradient(0, 0, this.size, this.size);
    g.addColorStop(0, '#efc58b');
    g.addColorStop(1, '#e0a565');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.size, this.size);
    // 网格
    ctx.strokeStyle = '#8a5a2b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < SIZE; i++) {
      const a = this.margin;
      const b = this.margin + i * this.cell;
      ctx.moveTo(a, b); ctx.lineTo(this.size - a, b);
      ctx.moveTo(b, a); ctx.lineTo(b, this.size - a);
    }
    ctx.stroke();
    // 星位
    ctx.fillStyle = '#7a4a24';
    for (const [r, c] of [[3, 3], [3, 11], [11, 3], [11, 11], [7, 7]]) {
      const { x, y } = this.pt(r, c);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(3, this.cell * 0.09), 0, Math.PI * 2);
      ctx.fill();
    }
  },

  drawStone(r, c, color, ghost) {
    const ctx = this.ctx;
    const { x, y } = this.pt(r, c);
    const rad = this.cell * 0.44;
    const g = ctx.createRadialGradient(x - rad * 0.35, y - rad * 0.4, rad * 0.12, x, y, rad);
    if (color === BLACK) {
      g.addColorStop(0, ghost ? 'rgba(120,120,120,0.55)' : '#6d6d6d');
      g.addColorStop(1, ghost ? 'rgba(10,10,10,0.55)' : '#0b0b0b');
    } else {
      g.addColorStop(0, ghost ? 'rgba(255,255,255,0.6)' : '#ffffff');
      g.addColorStop(1, ghost ? 'rgba(190,190,190,0.6)' : '#c6c6c6');
    }
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = color === BLACK ? '#000' : '#b0b0b0';
    ctx.stroke();
  },

  drawLastMark(r, c) {
    const ctx = this.ctx;
    const { x, y } = this.pt(r, c);
    ctx.beginPath();
    ctx.arc(x, y, Math.max(2.5, this.cell * 0.07), 0, Math.PI * 2);
    ctx.fillStyle = '#e23b3b';
    ctx.fill();
  },

  drawHover() {
    if (!this.hover || !window.app || window.app.busy || !window.app.game) return;
    const { game } = window.app;
    if (game.winner || game.current !== window.app.human) return;
    const { r, c } = this.hover;
    if (r < 0 || c < 0 || r >= SIZE || c >= SIZE) return;
    if (game.board[r][c] !== EMPTY) return;
    this.drawStone(r, c, window.app.human, true);
  }
};
