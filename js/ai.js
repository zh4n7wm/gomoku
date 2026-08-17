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

// ---- hard 模式的搜索预算与 beam 宽度(实测后可调) ----
const VCF_DEPTH = 7, VCF_NODES = 1000;          // 连冲杀(VCF)
const VCT_DEPTH = 6, VCT_NODES = 1500;          // 活三连攻(VCT)
const SAFE_DEPTH = 4, SAFE_NODES = 200;         // isSafe 里的对手 VCF 复核
// 全局局面评分中各级威胁点的权重(T.NONE..FIVE)
const THREAT_WEIGHT = [0, 10, 50, 500, 1000, 10000, 1000000];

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

// (r,c) 的半径 radius 邻域内 player 子数(快速预筛用)
function countNear(board, r, c, player, radius) {
  let n = 0;
  for (let dr = -radius; dr <= radius; dr++) {
    for (let dc = -radius; dc <= radius; dc++) {
      if (!dr && !dc) continue;
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && cc >= 0 && rr < SIZE && cc < SIZE && board[rr][cc] === player) n++;
    }
  }
  return n;
}

// 以 center 为中心、半径 radius 内的空点,可按邻域 player 子数预筛
function localCandidates(board, center, radius, player, minNear) {
  const out = [];
  const r0 = Math.max(0, center.r - radius), r1 = Math.min(SIZE - 1, center.r + radius);
  const c0 = Math.max(0, center.c - radius), c1 = Math.min(SIZE - 1, center.c + radius);
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      if (board[r][c] !== EMPTY) continue;
      if (minNear && countNear(board, r, c, player, 2) < minNear) continue;
      out.push({ r, c });
    }
  }
  return out;
}

// 只算 (r,c) 落 player 后四个方向的威胁(比 evaluateCell 便宜一半)
function atkInfo(board, r, c, player) {
  let atk = T.NONE;
  const atkDirs = [];
  for (const [dr, dc] of DIRS) {
    const a = evalDir(board, r, c, player, dr, dc);
    atkDirs.push(a);
    if (a > atk) atk = a;
  }
  return { atk, atkDirs };
}

// 全局威胁势评分:统计双方所有候选点「落子可形成的威胁」加权差。
// 威胁点数越多、等级越高,局面越主动;正数 = player 占优。
function evaluateBoard(board, player) {
  const opp = 3 - player;
  let my = 0, op = 0;
  for (const { r, c } of getCandidates(board)) {
    my += THREAT_WEIGHT[atkInfo(board, r, c, player).atk];
    op += THREAT_WEIGHT[atkInfo(board, r, c, opp).atk];
  }
  return my - op;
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

// 我落 M 后,对手能否在 M 邻域(半径2)内直接成五 —— 威胁搜索里的局部检查
function localFiveFor(board, opp, M) {
  for (const { r, c } of localCandidates(board, M, 2, opp, 1)) {
    if (atkInfo(board, r, c, opp).atk === T.FIVE) return true;
  }
  return false;
}

// 方向 (dr,dc) 上、M 落子所成威胁的关键防守点(堵活三/眠三的端与缺口)。
// 只收集「真正能让威胁降级」的点,避免分支膨胀。
function dirBlockers(board, M, player, dr, dc) {
  // 收集 M 所在方向线上 ±4 内的己方子(M 自身记为 0)
  const mine = [0];
  for (let k = -4; k <= 4; k++) {
    if (k === 0) continue;
    const rr = M.r + dr * k, cc = M.c + dc * k;
    if (rr < 0 || cc < 0 || rr >= SIZE || cc >= SIZE) continue;
    if (board[rr][cc] === player) mine.push(k);
  }
  if (mine.length < 3) return []; // 含 M 不足 3 子,构不成活三/冲四级别的威胁
  const mn = Math.min(...mine), mx = Math.max(...mine);
  const pts = [];
  const add = (k) => {
    const rr = M.r + dr * k, cc = M.c + dc * k;
    if (rr >= 0 && cc >= 0 && rr < SIZE && cc < SIZE && board[rr][cc] === EMPTY) {
      pts.push({ r: rr, c: cc });
    }
  };
  add(mn - 1); // 堵左/上端外
  add(mx + 1); // 堵右/下端外
  for (let k = mn + 1; k < mx; k++) { // 段内缺口(跳三 XX_X)
    if (k === 0) continue;
    const rr = M.r + dr * k, cc = M.c + dc * k;
    if (board[rr][cc] === EMPTY) add(k);
  }
  return pts;
}

// 我落 M(形成 >= LIVE_THREE 威胁,info 为其评估)后,对手的全部合理应对(去重)。
// 对手要么堵我的威胁,要么以更强的威胁反击;漏分支会让 VCT 误报,故宁多勿少。
function opponentResponses(sim, M, player, info) {
  const opp = 3 - player;
  const pts = new Map();
  const add = (p) => { if (sim[p.r][p.c] === EMPTY) pts.set(p.r * SIZE + p.c, p); };

  // ① 成五缺口(冲四的强制堵点)
  for (const b of blockPoints(sim, M, player)) add(b);

  // ② 每个 >= LIVE_THREE 方向的关键防守点
  DIRS.forEach(([dr, dc], i) => {
    if (info.atkDirs[i] >= T.LIVE_THREE) {
      for (const p of dirBlockers(sim, M, player, dr, dc)) add(p);
    }
  });

  // ③ 对手反击点:全局候选里 opp 落子威胁 >= LIVE_THREE 的 top 3
  const oppThreats = [];
  for (const { r, c } of getCandidates(sim)) {
    if (countNear(sim, r, c, opp, 2) < 2) continue;
    const a = atkInfo(sim, r, c, opp).atk;
    if (a >= T.LIVE_THREE) oppThreats.push({ r, c, a });
  }
  oppThreats.sort((x, y) => y.a - x.a);
  for (const t of oppThreats.slice(0, 3)) add(t);

  return [...pts.values()];
}

// 威胁空间搜索(VCF: minThreat=RUSH_FOUR;VCT: minThreat=LIVE_THREE):
// 我每步下出 >= minThreat 的威胁,对手被迫应对;递归验证所有应对都挡不住我,
// 找到即返回必胜首手;找不到或超出预算返回 null。
function threatSearch(board, player, minThreat, depth, budget) {
  if (depth <= 0 || budget.nodes <= 0) return null;
  const opp = 3 - player;

  // 候选:全棋盘候选(覆盖所有攻击线),按邻域己方子数预筛减少评估量
  const evals = [];
  for (const { r, c } of getCandidates(board)) {
    if (countNear(board, r, c, player, 2) < 2) continue; // 至少 2 个己方子在附近才有威胁
    const e = evaluateCell(board, r, c, player);
    if (e.atk >= minThreat) evals.push({ r, c, ...e });
  }
  if (!evals.length) return null;

  // 一手成五 / 活四 = 必赢
  for (const e of evals) {
    if (e.atk >= T.LIVE_FOUR) return { r: e.r, c: e.c };
  }

  // 对手已有活四/成五(且我无法一手化解,上面已排除)→ 此路不通
  const oppLethal = strongestOppThreat(board, opp);
  if (oppLethal >= T.LIVE_FOUR) return null;
  const myMin = oppLethal >= T.LIVE_THREE ? T.RUSH_FOUR : minThreat;

  for (const e of evals) {
    if (e.atk < myMin) continue;
    if (budget.nodes-- <= 0) return null;
    const sim = placeStone(board, e.r, e.c, player);

    // 我落子后对手能直接成五(必然经 e 附近)→ 这手无效
    if (localFiveFor(sim, opp, e)) continue;

    // 双冲四:两个以上成五缺口,堵不过来
    const blocks = blockPoints(sim, e, player);
    if (e.atk >= T.RUSH_FOUR && blocks.length >= 2) return { r: e.r, c: e.c };

    // 对手应对:全部挡不住我才算必胜
    const responses = opponentResponses(sim, e, player, e);
    if (!responses.length) return { r: e.r, c: e.c };
    let win = true;
    for (const r of responses) {
      if (budget.nodes-- <= 0) { win = false; break; }
      const sim2 = placeStone(sim, r.r, r.c, opp);
      if (!threatSearch(sim2, player, minThreat, depth - 1, budget)) { win = false; break; }
    }
    if (win) return { r: e.r, c: e.c };
  }
  return null;
}

// 我落 M 后,对手最强的单步威胁(从对手候选点里取最大 atk)
function strongestOppThreat(board, opp) {
  let best = T.NONE;
  for (const { r, c } of getCandidates(board)) {
    const a = evaluateCell(board, r, c, opp).atk;
    if (a > best) best = a;
    if (best >= T.FIVE) break; // 已是最强(成五),提前退出
  }
  return best;
}

// 安全判定:落 M 后对手不能立即/下一步反杀,也不能有连冲杀(VCF)后手。
// 对手能造成 FIVE → 必死;对手有活三/冲四/活四级威胁时,必须自己也做出冲四+
// (用进攻逼对手先应我),否则不安全。
function isSafe(board, M, myAtk, player) {
  const opp = 3 - player;
  const sim = placeStone(board, M.r, M.c, player);
  const oppBest = strongestOppThreat(sim, opp);

  if (oppBest === T.FIVE) return false;      // 对手直接成五,必死
  if (oppBest >= T.LIVE_FOUR) return false;  // 对手活四,下一手成五,已挡不住
  if (oppBest < T.LIVE_THREE) {
    // 我化解了对手即时威胁,但要确认对手没有两步以上的连冲杀(VCF)
    if (threatSearch(sim, opp, T.RUSH_FOUR, SAFE_DEPTH, { nodes: SAFE_NODES })) return false;
    return true;
  }

  // 对手有活三/冲四级威胁:我的落子必须能逼对手先应我
  if (myAtk >= T.LIVE_FOUR) return true;     // 我活四/成五,对手只能堵我
  if (myAtk === T.RUSH_FOUR) {
    const blocks = blockPoints(sim, M, player);
    if (blocks.length >= 2) return true;     // 双冲四,堵不过来,我胜
    if (blocks.length === 1) {
      // 对手被迫堵这一点:不能顺带成五/活四反杀,也不能借堵点展开连冲杀(VCF)
      const b = blocks[0];
      const sim2 = placeStone(sim, b.r, b.c, opp);
      if (evaluateCell(sim, b.r, b.c, opp).atk >= T.LIVE_FOUR) return false;
      if (threatSearch(sim2, opp, T.RUSH_FOUR, SAFE_DEPTH, { nodes: SAFE_NODES })) return false;
      return true;
    }
    return false;
  }
  return false; // 我只有活三/眠三,无法逼迫对手,不安全
}

// 多层前瞻(minimax):我落子 → 对手应对 → 再评估,用全局威胁势评分。
// 正常局面走 3 层找进攻/做棋(defensive=false);对手有威胁时走防守优先排序,
// 挑「堵完仍不被反杀」的点(defensive=true)。返回最优首手或 null。
function lookahead(board, player, defensive) {
  const BEAM = [10, 6, 4]; // 各层候选宽度

  const quick = (bd, e, turn, isOppTurn) => {
    if (isOppTurn) return e.atk * 100 + e.def * 40 + e.defMulti * 30 + neighborScore(bd, e.r, e.c, turn);
    if (defensive) return e.def * 100 + e.atk * 40 + e.defMulti * 30 + neighborScore(bd, e.r, e.c, turn);
    return e.atk * 100 + e.def * 40 + e.defMulti * 30 + neighborScore(bd, e.r, e.c, turn);
  };

  function rec(bd, turn, depth, isOppTurn) {
    const beam = BEAM[depth - 1];
    const evals = getCandidates(bd).map(({ r, c }) => ({ r, c, ...evaluateCell(bd, r, c, turn) }));
    const top = evals.slice().sort((x, y) => quick(bd, y, turn, isOppTurn) - quick(bd, x, turn, isOppTurn)).slice(0, beam);
    if (!top.length) return { move: null, score: isOppTurn ? Infinity : -Infinity };

    let bestMove = null;
    let bestScore = isOppTurn ? Infinity : -Infinity;
    for (const e of top) {
      const sim = placeStone(bd, e.r, e.c, turn);
      let score;
      if (depth === 1) {
        score = evaluateBoard(sim, player);
      } else {
        score = rec(sim, 3 - turn, depth - 1, !isOppTurn).score;
      }
      if (isOppTurn ? score < bestScore : score > bestScore) { bestScore = score; bestMove = e; }
    }
    return { move: bestMove, score: bestScore };
  }

  const res = rec(board, player, 3, false);
  return res.move;
}

// 开局库:前 3 手按标准定式走,保证开局不劣(黑 1 天元;白 2 贴黑 1 斜连;
// 黑 3 依据白 2 直/斜连选花月/浦月式强形)。不匹配局面回退评分。
function bookMove(board, player) {
  const blacks = [], whites = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const v = board[r][c];
      if (v === BLACK) blacks.push({ r, c });
      else if (v === WHITE) whites.push({ r, c });
    }
  }
  const total = blacks.length + whites.length;

  // 黑 1:天元
  if (total === 0 && player === BLACK) return { r: 7, c: 7 };

  // 白 2:紧贴黑 1,斜连优先、再按离中心近(斜指开局,黑方优势略小)
  if (total === 1 && player === WHITE && blacks.length === 1) {
    const b = blacks[0];
    const cands = [];
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const rr = b.r + dr, cc = b.c + dc;
        if (rr >= 0 && cc >= 0 && rr < SIZE && cc < SIZE && board[rr][cc] === EMPTY) {
          cands.push({ r: rr, c: cc });
        }
      }
    }
    if (cands.length) {
      const score = (p) => (Math.abs(p.r - b.r) + Math.abs(p.c - b.c) === 2 ? 10 : 0)
        + (7 - Math.abs(p.r - 7) - Math.abs(p.c - 7));
      return pickBest(cands, score);
    }
  }

  // 黑 3:白 2 直连(花月)走斜邻强形;白 2 斜连(浦月)走直邻强形;
  // 均避开与白 2 共线,靠近棋盘中心。
  if (total === 2 && player === BLACK && blacks.length === 1 && whites.length === 1) {
    const b1 = blacks[0], w2 = whites[0];
    const dr = Math.sign(w2.r - b1.r), dc = Math.sign(w2.c - b1.c);
    const diag = Math.abs(dr) + Math.abs(dc) === 2;
    const cands = [];
    for (let ar = -1; ar <= 1; ar++) {
      for (let ac = -1; ac <= 1; ac++) {
        if (!ar && !ac) continue;
        if (diag) {
          if (Math.abs(ar) + Math.abs(ac) !== 1) continue; // 浦月:直邻
          if (ar === dr || ac === dc) continue;            // 不与白 2 共线
        } else {
          if (Math.abs(ar) + Math.abs(ac) !== 2) continue; // 花月:斜邻
          if (ar === dr && ac === dc) continue;            // 不与白 2 共斜线
        }
        const rr = b1.r + ar, cc = b1.c + ac;
        if (rr >= 0 && cc >= 0 && rr < SIZE && cc < SIZE && board[rr][cc] === EMPTY) {
          cands.push({ r: rr, c: cc });
        }
      }
    }
    if (cands.length) {
      const score = (p) => (7 - Math.abs(p.r - 7) - Math.abs(p.c - 7)) * 10
        + neighborScore(board, p.r, p.c, player);
      return pickBest(cands, score);
    }
  }
  return null;
}

// 主动进攻度分组 + 惯性评分
const comboDirs = (e) => e.atkDirs.filter(x => x >= T.LIVE_THREE).length;

function aiMoveHard(board, player) {
  const opp = 3 - player;

  // 0. 开局库(前 3 手定式)
  const book = bookMove(board, player);
  if (book) return book;

  const cands = getCandidates(board);
  const evals = cands.map(({ r, c }) => ({ r, c, ...evaluateCell(board, r, c, player) }));

  // 1. 直接取胜:成五 / 活四
  const wins = evals.filter(e => e.atk >= T.LIVE_FOUR);
  if (wins.length) return pickBest(wins, e => e.atk * 10 + e.defMulti);

  // 2. 连冲杀(VCF)
  const vcf = threatSearch(board, player, T.RUSH_FOUR, VCF_DEPTH, { nodes: VCF_NODES });
  if (vcf) return vcf;

  // 3. 对手即时威胁
  const underPressure = strongestOppThreat(board, opp) >= T.LIVE_THREE;

  // 4. 活三连攻(VCT)——对手有威胁时缩减预算(对攻机会少)
  const vct = threatSearch(board, player, T.LIVE_THREE, VCT_DEPTH,
    { nodes: underPressure ? VCT_NODES >> 2 : VCT_NODES });
  if (vct) return vct;

  const g2 = evals.filter(e => comboDirs(e) >= 2);      // 一手双威胁(冲四活三/双三)
  const g1 = evals.filter(e => e.atk === T.RUSH_FOUR);  // 一手冲四
  const g3 = evals.filter(e => e.atk === T.LIVE_THREE); // 一手活三
  const g4 = evals.filter(e => e.def >= T.LIVE_THREE);  // 堵对手活三/冲四

  const score = (e) => e.atk * 100 + e.def * 40 + e.defMulti * 30 + neighborScore(board, e.r, e.c, player);

  // 5. 对手当前无即时威胁(≤眠三):多层前瞻选全局最优,再按主动性兜底
  if (!underPressure) {
    const mv = lookahead(board, player);
    if (mv) return mv;
    const pool = (g2.length && g2) || (g1.length && g1) || (g3.length && g3) || evals;
    return pickBest(pool, score);
  }

  // 6. 对手有活三/冲四/活四/成五:先试防守型前瞻(能看到「堵完仍被反杀」),
  //    再逐组做强化安全检查,只走安全的(isSafe 内含对手 VCF 复核)
  {
    const la = lookahead(board, player, true);
    if (la && isSafe(board, la, evaluateCell(board, la.r, la.c, player).atk, player)) return la;
  }
  for (const group of [g2, g1, g3, g4]) {
    if (!group.length) continue;
    const ranked = group.slice().sort((x, y) => score(y) - score(x)).slice(0, 6);
    const safe = ranked.filter(e => isSafe(board, e, e.atk, player));
    if (safe.length) return pickBest(safe, score);
  }

  // 7. 全部不安全:全候选里找安全的(通常是堵点);再没有就是被逼到绝路
  const rankedAll = evals.slice().sort((x, y) => score(y) - score(x)).slice(0, 6);
  const fallback = rankedAll.filter(e => isSafe(board, e, e.atk, player));
  if (fallback.length) return pickBest(fallback, score);

  // 8. 绝路:damage control,让对手威胁最小、自损最小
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
