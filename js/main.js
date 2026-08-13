const app = {
  game: null,
  difficulty: 'hard',
  human: BLACK,
  ai: WHITE,
  busy: false
};
window.app = app;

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
  app.game = new Game();
  app.busy = false;
  hideOverlay();
  Render.hover = null;
  setStatus(app.game.current === BLACK ? '黑棋先手' : '白棋先手');
  Render.draw(app.game);
  if (app.game.current !== app.human) scheduleAi();
}

function afterMove() {
  if (app.game.winner) return endGame(app.game.winner);
  Render.draw(app.game);
  if (app.game.current !== app.human) {
    setStatus('AI 思考中…');
    app.busy = true;
    setTimeout(() => {
      const mv = aiMove(app.game.board, app.ai, app.difficulty);
      app.game.place(mv.r, mv.c);
      app.busy = false;
      Render.draw(app.game);
      if (app.game.winner) return endGame(app.game.winner);
      setStatus(app.game.current === BLACK ? '黑棋落子' : '白棋落子');
    }, 280);
  } else {
    setStatus(app.game.current === BLACK ? '黑棋落子' : '白棋落子');
  }
}

function scheduleAi() {
  app.busy = true;
  setStatus('AI 思考中…');
  setTimeout(() => {
    const mv = aiMove(app.game.board, app.ai, app.difficulty);
    app.game.place(mv.r, mv.c);
    app.busy = false;
    Render.draw(app.game);
    if (app.game.winner) return endGame(app.game.winner);
    setStatus('白棋落子');
  }, 280);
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
