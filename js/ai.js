// 五子棋规则 AI —— 纯威胁形状检测,无 minimax
// 威胁等级(从低到高)
const T = {
  NONE: 0,
  LIVE_TWO: 1,      // 活二(两端开放的两连)
  SLEEP_THREE: 2,   // 眠三
  LIVE_THREE: 3,    // 活三
  RUSH_FOUR: 4,     // 冲四(有缺口或一端被封的四)
  LIVE_FOUR: 5,     // 活四(两端开放的连四,必胜)
  FIVE: 6           // 成五
};

const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

function isOpen(board, r, c, dr, dc, k) {
  const rr = r + dr * k, cc = c + dc * k;
  return rr >= 0 && cc >= 0 && rr < SIZE && cc < SIZE && board[rr][cc] === EMPTY;
}

// 评估在 (r,c) 落一子后,某个方向(dr,dc)上形成的最高威胁
function evalDir(board, r, c, player, dr, dc) {
  let best = T.NONE;
  for (let w = -4; w <= 0; w++) {
    let x = 0, blocked = false, emptyIdx = -1;
    for (let k = w; k < w + 5; k++) {
      if (k === 0) { x++; continue; }
      const rr = r + dr * k, cc = c + dc * k;
      if (rr < 0 || cc < 0 || rr >= SIZE || cc >= SIZE) { blocked = true; break; }
      const v = board[rr][cc];
      if (v === EMPTY) { emptyIdx = k - w; continue; }
      if (v === player) x++;
      else { blocked = true; break; }
    }
    if (blocked) continue;
    const both = isOpen(board, r, c, dr, dc, w - 1) && isOpen(board, r, c, dr, dc, w + 5);
    let t;
    if (x >= 5) t = T.FIVE;
    else if (x === 4) {
      // 四连必须连续才算活四;有缺口(如 x x _ x x)只是冲四,堵缺口即可解
      const contiguous = emptyIdx === -1 || emptyIdx === 0 || emptyIdx === 4;
      t = contiguous && both ? T.LIVE_FOUR : T.RUSH_FOUR;
    } else if (x === 3) t = both ? T.LIVE_THREE : T.SLEEP_THREE;
    else if (x === 2) t = both ? T.LIVE_TWO : T.NONE;
    else t = T.NONE;
    if (t > best) best = t;
  }
  return best;
}

// 同时评估「自己落子的进攻值」与「对手在此落子的防守值」
function evaluateCell(board, r, c, player) {
  const opp = 3 - player;
  let atk = T.NONE, def = T.NONE;
  const atkDirs = [], defDirs = [];
  for (const [dr, dc] of DIRS) {
    const a = evalDir(board, r, c, player, dr, dc);
    const d = evalDir(board, r, c, opp, dr, dc);
    atkDirs.push(a);
    defDirs.push(d);
    if (a > atk) atk = a;
    if (d > def) def = d;
  }
  const defMulti = defDirs.filter(x => x >= T.LIVE_THREE).length;
  return { atk, def, atkDirs, defDirs, defMulti };
}

// 候选点:已有棋子附近(切比雪夫距离<=2)的空点;空棋盘返回天元
function getCandidates(board) {
  const cands = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] !== EMPTY) continue;
      let near = false;
      for (let dr = -2; dr <= 2 && !near; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const rr = r + dr, cc = c + dc;
          if (rr >= 0 && cc >= 0 && rr < SIZE && cc < SIZE && board[rr][cc] !== EMPTY) {
            near = true;
            break;
          }
        }
      }
      if (near) cands.push({ r, c });
    }
  }
  return cands.length ? cands : [{ r: 7, c: 7 }];
}

function neighborScore(board, r, c, player) {
  const opp = 3 - player;
  let s = 0;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && cc >= 0 && rr < SIZE && cc < SIZE) {
        const v = board[rr][cc];
        if (v === player) s += 3;
        else if (v === opp) s += 2;
      }
    }
  }
  return s;
}

const pickRandom = (list) => list[Math.floor(Math.random() * list.length)];

// 在 keyFn 达到最大值附近(±2%)的候选中随机挑一个,避免棋风单一
function pickBest(list, keyFn) {
  if (!list.length) return null;
  let max = -Infinity;
  for (const e of list) max = Math.max(max, keyFn(e));
  const top = list.filter(e => keyFn(e) >= max * 0.98);
  return pickRandom(top);
}

// 从候选里随机抽 n 个,挑分数最高者 —— 让 easy 像业余棋手
function pickAmateur(evals, n) {
  const arr = [...evals];
  let best = null, bestScore = -Infinity;
  const rounds = Math.min(n, arr.length);
  for (let i = 0; i < rounds; i++) {
    const idx = Math.floor(Math.random() * arr.length);
    const e = arr.splice(idx, 1)[0];
    const score = e.atk * 10 + e.def * 10 + Math.random() * 5;
    if (score > bestScore) { bestScore = score; best = e; }
  }
  return best || evals[0];
}

function aiMoveHard(board, player) {
  const evals = getCandidates(board).map(({ r, c }) => ({ r, c, ...evaluateCell(board, r, c, player) }));
  const byAtk = (t) => evals.filter(e => e.atk === t);
  const byDef = (t) => evals.filter(e => e.def === t);
  let m;

  // 1. 我能五连 → 直接赢
  if ((m = byAtk(T.FIVE)).length) return pickRandom(m);
  // 2. 对手要五连 → 堵
  if ((m = byDef(T.FIVE)).length) return pickRandom(m);
  // 3. 我能活四 → 做(必胜)
  if ((m = byAtk(T.LIVE_FOUR)).length) return pickRandom(m);
  // 4. 对手活四 → 堵
  if ((m = byDef(T.LIVE_FOUR)).length) return pickRandom(m);
  // 5. 对手冲四 → 必须堵(否则下一手输)
  if ((m = byDef(T.RUSH_FOUR)).length) return pickRandom(m);
  // 6. 一手造两条强线(冲四活三 / 双三)→ 强攻
  const combo = evals.filter(e => e.atkDirs.filter(x => x >= T.LIVE_THREE).length >= 2);
  if (combo.length) return pickRandom(combo);
  // 7. 做单线冲四 / 活三(优先冲四)
  m = evals.filter(e => e.atk === T.RUSH_FOUR || e.atk === T.LIVE_THREE);
  if (m.length) return pickBest(m, e => e.atk);
  // 8. 堵对手活三(尽量一子多堵)
  m = evals.filter(e => e.def === T.LIVE_THREE);
  if (m.length) return pickBest(m, e => e.defMulti * 100 + e.atk);
  // 9. 兜底:攻守加权 + 抱团启发
  return pickBest(evals, e => e.atk * 100 + e.def * 80 + neighborScore(board, e.r, e.c, player));
}

function aiMoveEasy(board, player) {
  const evals = getCandidates(board).map(({ r, c }) => ({ r, c, ...evaluateCell(board, r, c, player) }));
  const byAtk = (t) => evals.filter(e => e.atk === t);
  const byDef = (t) => evals.filter(e => e.def === t);
  // 每步按概率决定是否执行 —— 有概率漏判,是 easy 的主要失误来源
  const maybe = (list, prob) => (list.length && Math.random() < prob) ? pickRandom(list) : null;

  let m;
  // 能赢一定赢
  if ((m = byAtk(T.FIVE)).length) return pickRandom(m);
  // 对手要五连,必须堵(否则毫无棋感)
  if ((m = byDef(T.FIVE)).length) return pickRandom(m);
  // 活四/冲四/活三,只部分概率正确应对
  if ((m = maybe(byAtk(T.LIVE_FOUR), 0.8))) return m;
  if ((m = maybe(byDef(T.LIVE_FOUR), 0.6))) return m;
  if ((m = maybe(byDef(T.RUSH_FOUR), 0.6))) return m;
  m = evals.filter(e => e.atk === T.RUSH_FOUR || e.atk === T.LIVE_THREE);
  if (m.length && Math.random() < 0.5) return pickBest(m, e => e.atk);
  m = evals.filter(e => e.def === T.LIVE_THREE);
  if (m.length && Math.random() < 0.4) return pickBest(m, e => e.defMulti * 100 + e.atk);
  // 兜底:业余随机落子
  return pickAmateur(evals, 3);
}

function aiMove(board, player, difficulty) {
  if (difficulty === 'easy') return aiMoveEasy(board, player);
  return aiMoveHard(board, player);
}
