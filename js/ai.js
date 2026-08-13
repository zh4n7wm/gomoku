// 五子棋规则 AI —— 威胁形状检测 + 威胁空间搜索(VCF),无全局评分/minimax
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
    let blocked = false;
    const stones = [];   // 窗口内 player 格子的窗口索引(含中心落子)
    const empties = [];  // 窗口内空位的窗口索引
    for (let k = w; k < w + 5; k++) {
      const idx = k - w;
      if (k === 0) { stones.push(idx); continue; }
      const rr = r + dr * k, cc = c + dc * k;
      if (rr < 0 || cc < 0 || rr >= SIZE || cc >= SIZE) { blocked = true; break; }
      const v = board[rr][cc];
      if (v === EMPTY) empties.push(idx);
      else if (v === player) stones.push(idx);
      else { blocked = true; break; }
    }
    if (blocked) continue;
    const x = stones.length;
    let t;
    if (x >= 5) {
      t = T.FIVE;
    } else if (x === 4) {
      // 唯一空位在两端且外侧开放 → 活四;空位在中间(跳四)或外侧被封 → 冲四
      const gap = empties[0];
      let live = false;
      if (gap === 0) live = isOpen(board, r, c, dr, dc, w + 5);
      else if (gap === 4) live = isOpen(board, r, c, dr, dc, w - 1);
      t = live ? T.LIVE_FOUR : T.RUSH_FOUR;
    } else if (x === 3) {
      // 活三:三子近似连续(≤1 个内部缺口)且两端开放;
      // 全散(如 X_X_X,内部缺口≥2)降为眠三
      const mn = Math.min(...stones), mx = Math.max(...stones);
      const innerGaps = empties.filter(i => i > mn && i < mx).length;
      if (innerGaps >= 2) {
        t = T.SLEEP_THREE;
      } else {
        const leftOpen = mn === 0 ? isOpen(board, r, c, dr, dc, w - 1)
                                  : empties.includes(mn - 1);
        const rightOpen = mx === 4 ? isOpen(board, r, c, dr, dc, w + 5)
                                   : empties.includes(mx + 1);
        t = (leftOpen && rightOpen) ? T.LIVE_THREE : T.SLEEP_THREE;
      }
    } else if (x === 2) {
      const leftOpen = isOpen(board, r, c, dr, dc, w - 1);
      const rightOpen = isOpen(board, r, c, dr, dc, w + 5);
      t = (leftOpen && rightOpen) ? T.LIVE_TWO : T.NONE;
    } else {
      t = T.NONE;
    }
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

// ---- 威胁空间搜索(VCF:连冲取胜) ----

// 假设 (r,c) 为 player 的空子,检查方向 (dr,dc) 上是否成五
function makesFiveAt(board, r, c, player, dr, dc) {
  let count = 1;
  for (const s of [1, -1]) {
    let rr = r + dr * s, cc = c + dc * s;
    while (rr >= 0 && cc >= 0 && rr < SIZE && cc < SIZE && board[rr][cc] === player) {
      count++;
      rr += dr * s;
      cc += dc * s;
    }
  }
  return count >= 5;
}

// 我落 M 后,对手为阻止我成五必须堵住的点集合(去重)
function blockPoints(board, M, player) {
  const seen = new Set();
  const pts = [];
  for (const [dr, dc] of DIRS) {
    for (let k = -4; k <= 4; k++) {
      if (k === 0) continue;
      const rr = M.r + dr * k, cc = M.c + dc * k;
      if (rr < 0 || cc < 0 || rr >= SIZE || cc >= SIZE) continue;
      if (board[rr][cc] !== EMPTY) continue;
      if (makesFiveAt(board, rr, cc, player, dr, dc)) {
        const key = rr * SIZE + cc;
        if (!seen.has(key)) { seen.add(key); pts.push({ r: rr, c: cc }); }
      }
    }
  }
  return pts;
}

function opponentHasFive(board, opp) {
  for (const { r, c } of getCandidates(board)) {
    if (evaluateCell(board, r, c, opp).atk === T.FIVE) return true;
  }
  return false;
}

// 递归搜连冲杀棋:每次我下出冲四,对手被迫堵;直到成五/活四即胜。
// 返回一个必胜的首手;找不到或超出预算返回 null。
function findVCFWin(board, player, depth, budget) {
  if (depth <= 0 || budget.nodes <= 0) return null;
  const opp = 3 - player;
  const evals = getCandidates(board).map(({ r, c }) => ({ r, c, ...evaluateCell(board, r, c, player) }));

  // 一手成五 / 活四 = 必赢
  for (const e of evals) {
    if (e.atk >= T.LIVE_FOUR) return { r: e.r, c: e.c };
  }

  // 冲四逼迫链
  for (const e of evals) {
    if (e.atk !== T.RUSH_FOUR) continue;
    if (budget.nodes-- <= 0) return null;
    const sim = board.map(row => row.slice());
    sim[e.r][e.c] = player;
    // 对手当下能成五 → 我冲四无效(对手先赢)
    if (opponentHasFive(sim, opp)) continue;
    const blocks = blockPoints(sim, { r: e.r, c: e.c }, player);
    // 双冲四:堵不过来,必赢
    if (blocks.length >= 2) return { r: e.r, c: e.c };
    if (blocks.length === 1) {
      const b = blocks[0];
      const sim2 = sim.map(row => row.slice());
      sim2[b.r][b.c] = opp;
      if (findVCFWin(sim2, player, depth - 1, budget)) return { r: e.r, c: e.c };
    }
  }
  return null;
}

// 我落 M 后,对手最强的单步威胁(从对手候选点里取最大 atk)
function strongestOppThreat(board, opp) {
  let best = T.NONE;
  for (const { r, c } of getCandidates(board)) {
    const a = evaluateCell(board, r, c, opp).atk;
    if (a > best) best = a;
    if (best >= T.LIVE_FOUR) break; // 已够致命,提前退出
  }
  return best;
}

// 安全判定:落 M 后对手不能立即/下一步反杀。
// 对手能造成 FIVE → 必死;对手有活三/冲四/活四级威胁时,必须自己也做出冲四+
// (用进攻逼对手先应我),否则不安全。
function isSafe(board, M, myAtk, player) {
  const opp = 3 - player;
  const sim = placeStone(board, M.r, M.c, player);
  const oppBest = strongestOppThreat(sim, opp);

  if (oppBest === T.FIVE) return false;      // 对手直接成五,必死
  if (oppBest >= T.LIVE_FOUR) return false;  // 对手活四,下一手成五,已挡不住
  if (oppBest < T.LIVE_THREE) return true;   // 对手无即时威胁,安全

  // 对手有活三/冲四级威胁:我的落子必须能逼对手先应我
  if (myAtk >= T.LIVE_FOUR) return true;     // 我活四/成五,对手只能堵我
  if (myAtk === T.RUSH_FOUR) {
    const blocks = blockPoints(sim, M, player);
    if (blocks.length >= 2) return true;     // 双冲四,堵不过来,我胜
    if (blocks.length === 1) {
      // 对手被迫堵这一点,但不能顺带成五/活四反杀
      const b = blocks[0];
      return evaluateCell(sim, b.r, b.c, opp).atk < T.LIVE_FOUR;
    }
    return false;
  }
  return false; // 我只有活三/眠三,无法逼迫对手,不安全
}

// 主动进攻度分组 + 惯性评分
const comboDirs = (e) => e.atkDirs.filter(x => x >= T.LIVE_THREE).length;

function aiMoveHard(board, player) {
  const opp = 3 - player;
  const cands = getCandidates(board);
  const evals = cands.map(({ r, c }) => ({ r, c, ...evaluateCell(board, r, c, player) }));

  // 1. 直接取胜:成五 / 活四
  const wins = evals.filter(e => e.atk >= T.LIVE_FOUR);
  if (wins.length) return pickBest(wins, e => e.atk * 10 + e.defMulti);

  // 2. 连冲杀棋(VCF)
  const forcing = findVCFWin(board, player, 8, { nodes: 4000 });
  if (forcing) return forcing;

  const g2 = evals.filter(e => comboDirs(e) >= 2);      // 一手双威胁(冲四活三/双三)
  const g1 = evals.filter(e => e.atk === T.RUSH_FOUR);  // 一手冲四
  const g3 = evals.filter(e => e.atk === T.LIVE_THREE); // 一手活三
  const g4 = evals.filter(e => e.def >= T.LIVE_THREE);  // 堵对手活三/冲四

  const score = (e) => e.atk * 100 + e.def * 40 + e.defMulti * 30 + neighborScore(board, e.r, e.c, player);

  // 3. 对手当前无即时威胁(≤眠三):所有候选都安全,按主动性直接挑
  if (strongestOppThreat(board, opp) <= T.SLEEP_THREE) {
    const pool = (g2.length && g2) || (g1.length && g1) || (g3.length && g3) || evals;
    return pickBest(pool, score);
  }

  // 4. 对手有活三/冲四/活四/成五:必须逐手做安全检查,只走安全的
  for (const group of [g2, g1, g3, g4]) {
    if (!group.length) continue;
    const safe = group.filter(e => isSafe(board, e, e.atk, player));
    if (safe.length) return pickBest(safe, score);
  }

  // 5. 全部不安全:全候选里找安全的(通常是堵点);再没有就是被逼到绝路
  const fallback = evals.filter(e => isSafe(board, e, e.atk, player));
  if (fallback.length) return pickBest(fallback, score);

  // 6. 绝路:damage control,让对手威胁最小、自损最小
  const scored = evals.map(e => ({ ...e, oppBest: strongestOppThreat(placeStone(board, e.r, e.c, player), opp) }));
  const min = Math.min(...scored.map(e => e.oppBest));
  return pickBest(scored.filter(e => e.oppBest === min), e => e.atk * 100 + neighborScore(board, e.r, e.c, player));
}

function placeStone(board, r, c, player) {
  const sim = board.map(row => row.slice());
  sim[r][c] = player;
  return sim;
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
