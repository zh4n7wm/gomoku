const app = {
  game: null,
  difficulty: 'hard',
  human: BLACK,
  ai: WHITE,
  busy: false
};
window.app = app;

let aiTimer = null; // AI 落子定时器句柄,新一局时取消,避免旧定时器污染新棋盘

const $ = (sel) => document.querySelector(sel);

function setStatus(text) {
  $('#status').textContent = text;
}

function showOverlay(title, sub) {
  $('#overlayTitle').textContent = title;
  $('#overlaySub').textContent = sub;
  $('#overlay').classList.remove('hidden');
}

function hideOverlay() {
  $('#overlay').classList.add('hidden');
}

function newGame() {
  clearTimeout(aiTimer);
  aiTimer = null;
  app.game = new Game();
  app.busy = false;
  hideOverlay();
  Render.hover = null;
  setStatus(app.game.current === BLACK ? '黑棋先手' : '白棋先手');
  Render.draw(app.game);
  if (app.game.current !== app.human) scheduleAi();
}

// AI 走一步并结算
function doAiMove() {
  const mv = aiMove(app.game.board, app.ai, app.difficulty);
  if (!mv) { app.busy = false; return; } // 防御性兜底:理论上 aiMove 恒有解
  if (!app.game.place(mv.r, mv.c)) { app.busy = false; return; } // 兜底:非法落子则放弃本手
  app.busy = false;
  Render.draw(app.game);
  if (app.game.winner) return endGame(app.game.winner);
  setStatus(app.game.current === BLACK ? '黑棋落子' : '白棋落子');
}

function scheduleAi() {
  app.busy = true;
  setStatus('AI 思考中…');
  aiTimer = setTimeout(() => {
    aiTimer = null;
    doAiMove();
  }, 280);
}

function afterMove() {
  if (app.game.winner) return endGame(app.game.winner);
  Render.draw(app.game);
  if (app.game.current !== app.human) scheduleAi();
  else setStatus(app.game.current === BLACK ? '黑棋落子' : '白棋落子');
}

function onTap(r, c) {
  if (app.busy || !app.game || app.game.winner) return;
  if (app.game.current !== app.human) return;
  if (!app.game.place(r, c)) return;
  afterMove();
}

function endGame(winner) {
  const human = app.human;
  let title, sub;
  const moves = app.game.moveCount;
  if (winner === 'draw') {
    title = '🤝 平局';
    sub = `下满 ${SIZE * SIZE} 个点,势均力敌`;
  } else if (winner === human) {
    title = '🎉 你赢了!';
    sub = `共 ${moves} 手,棋高一着`;
  } else {
    title = '😔 AI 赢了';
    sub = `共 ${moves} 手,下次再战`;
  }
  setStatus(title);
  showOverlay(title, sub);
}

// ---- 控件事件 ----
$('#board').addEventListener('pointerdown', (e) => {
  const cell = Render.cellAt(e);
  if (cell) onTap(cell.r, cell.c);
});

$('#newGame').addEventListener('click', newGame);
$('#again').addEventListener('click', newGame);

document.querySelectorAll('#difficulty .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#difficulty .seg-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    app.difficulty = btn.dataset.diff;
  });
});

document.querySelectorAll('#colorPick .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#colorPick .seg-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    app.human = btn.dataset.color === 'black' ? BLACK : WHITE;
    app.ai = app.human === BLACK ? WHITE : BLACK;
    newGame();
  });
});

// ---- 启动 ----
Render.setup();
newGame();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
