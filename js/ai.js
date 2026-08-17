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
// ---- Pattern Evaluation 棋型权重(NONE/LIVE_TWO/SLEEP_THREE/LIVE_THREE/RUSH_FOUR/LIVE_FOUR/FIVE) ----
const PAT_WEIGHT = [0, 2000, 1200, 60000, 100000, 1000000, 10000000];
const WIN_SCORE = 100000000;                    // 成五评分(搜索内远超评估分)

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

// ---- Pattern Evaluation:全局面棋型评估(逐线扫描) ----

// 统计一条线上 color 方的棋型贡献(连续段 + 跳棋型)
function linePatterns(line, color) {
  let s = 0;
  const n = line.length;
  // 连续段
  let i = 0;
  while (i < n) {
    if (line[i] !== color) { i++; continue; }
    let j = i;
    while (j < n && line[j] === color) j++;
    const len = j - i;
    const lOpen = i > 0 ? line[i - 1] === EMPTY : false;
    const rOpen = j < n ? line[j] === EMPTY : false;
    if (len >= 5) s += PAT_WEIGHT[6];
    else if (len === 4) s += PAT_WEIGHT[lOpen && rOpen ? 5 : 4];
    else if (len === 3) s += PAT_WEIGHT[lOpen && rOpen ? 3 : 2];
    else if (len === 2) s += PAT_WEIGHT[lOpen && rOpen ? 1 : 0];
    i = j;
  }
  // 跳棋型(5 格窗口,只处理内部有缺口的)
  for (let w = 0; w <= n - 5; w++) {
    const win = line.slice(w, w + 5);
    let cnt = 0;
    let first = -1, last = -1, hasOpp = false;
    for (let k = 0; k < 5; k++) {
      const v = win[k];
      if (v === color) { cnt++; if (first < 0) first = k; last = k; }
      else if (v === 3 - color) { hasOpp = true; break; }
    }
    if (hasOpp || cnt < 3) continue;
    if (cnt === 4 && last - first === 4) {
      // 跳四 X_XXX / XX_XX / XXX_X:两端开放 → 跳活四,否则冲四
      const lOpen = w > 0 && line[w - 1] === EMPTY;
      const rOpen = w + 5 < n && line[w + 5] === EMPTY;
      s += PAT_WEIGHT[lOpen && rOpen ? 5 : 4];
    } else if (cnt === 3 && last - first === 3 && first === 0) {
      // 跳三 XX_X / X_XX,两端开放 → 活三。仅统计模式起点窗口,
      // 避免跨两个 5 窗口的跳三被重复计数(连续活三只计一次)。
      // 跳三比连续活三更难防,评估权重更高(接近冲四)。
      const lIdx = w + first - 1, rIdx = w + last + 1;
      const lOpen = lIdx >= 0 && lIdx < n && line[lIdx] === EMPTY;
      const rOpen = rIdx >= 0 && rIdx < n && line[rIdx] === EMPTY;
      if (lOpen && rOpen) s += PAT_WEIGHT[4]; // 跳活三按冲四档评估(100000)
    }
  }
  return s;
}

// 收集棋盘所有行/列/对角线(长度 >= 5)
function allLines(board) {
  const lines = [];
  for (let r = 0; r < SIZE; r++) lines.push(board[r]);
  for (let c = 0; c < SIZE; c++) {
    const col = [];
    for (let r = 0; r < SIZE; r++) col.push(board[r][c]);
    lines.push(col);
  }
  for (let d = -(SIZE - 1); d <= SIZE - 1; d++) { // 方向 (1,1)
    const diag = [];
    for (let r = 0; r < SIZE; r++) {
      const c = r + d;
      if (c >= 0 && c < SIZE) diag.push(board[r][c]);
    }
    if (diag.length >= 5) lines.push(diag);
  }
  for (let s = 0; s <= 2 * (SIZE - 1); s++) { // 方向 (1,-1)
    const diag = [];
    for (let r = 0; r < SIZE; r++) {
      const c = s - r;
      if (c >= 0 && c < SIZE) diag.push(board[r][c]);
    }
    if (diag.length >= 5) lines.push(diag);
  }
  return lines;
}

// 全局面棋型评分:player 视角,正数 = player 占优
function patternEval(board, player) {
  const opp = 3 - player;
  const lines = allLines(board);
  let my = 0, op = 0;
  for (const line of lines) {
    my += linePatterns(line, player);
    op += linePatterns(line, opp);
  }
  return my - op;
}

// 落子 (r,c) 后 color 是否成五(就地棋盘用)
function checkWinAt(board, r, c, color) {
  for (const [dr, dc] of DIRS) {
    let count = 1;
    for (const s of [1, -1]) {
      let rr = r + dr * s, cc = c + dc * s;
      while (rr >= 0 && cc >= 0 && rr < SIZE && cc < SIZE && board[rr][cc] === color) {
        count++;
        rr += dr * s;
        cc += dc * s;
      }
    }
    if (count >= 5) return true;
  }
  return false;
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

  // 一手成五必赢;活四在对手无单步成五时必赢(否则对手先杀,活四无效)
  for (const e of evals) {
    if (e.atk >= T.FIVE) return { r: e.r, c: e.c };
  }
  for (const e of evals) {
    if (e.atk === T.LIVE_FOUR) {
      if (strongestOppThreat(placeStone(board, e.r, e.c, player), opp) < T.FIVE) {
        return { r: e.r, c: e.c };
      }
    }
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

// ---- Zobrist 哈希 + 置换表 ----
const ZB = (() => {
  let seed = 0x9E3779B9;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed; };
  const t = [];
  for (let r = 0; r < SIZE; r++) {
    t[r] = [];
    for (let c = 0; c < SIZE; c++) t[r][c] = [0, rnd() | 0, rnd() | 0];
  }
  return t;
})();

const TT_LIMIT = 300000;
const TT = new Map();
const TT_EXACT = 0, TT_LOWER = 1, TT_UPPER = 2;
const SearchTimeout = {};                 // 迭代加深超时信号

// 全棋盘 Zobrist 哈希(搜索根层初始化用)
function boardHash(board) {
  let h = 0;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const v = board[r][c];
      if (v) h ^= ZB[r][c][v];
    }
  }
  return h;
}

// ---- 候选点生成:全棋盘候选按「进攻/防守/双威胁/邻域活性」启发式排序取 top n ----
// 关键点(一子定生死:自己成五/活四,或对方成五/活四的堵点)无条件保留,不受 beam 截断。
function candidateGen(board, player, n) {
  const forced = [], rest = [];
  for (const { r, c } of getCandidates(board)) {
    // 预筛:邻域(半径2)内至少 2 个己方/对方子,否则不可能形成即时威胁
    if (countNear(board, r, c, player, 2) + countNear(board, r, c, 3 - player, 2) < 2) continue;
    const e = evaluateCell(board, r, c, player);
    const item = {
      r, c, atk: e.atk, def: e.def, defMulti: e.defMulti,
      score: e.atk * 100 + e.def * 50 + e.defMulti * 40 + neighborScore(board, r, c, player)
    };
    if (e.atk >= T.LIVE_FOUR || e.def >= T.LIVE_FOUR) forced.push(item);
    else rest.push(item);
  }
  rest.sort((a, b) => b.score - a.score);
  if (forced.length >= n) {             // 关键点过多时按评分截断,避免 beam 膨胀
    forced.sort((a, b) => b.score - a.score);
    return forced.slice(0, n);
  }
  return forced.concat(rest.slice(0, n - forced.length));
}

// ---- Negamax + Alpha-Beta 剪枝 + 置换表 ----
const SEARCH_BEAM = [0, 5, 7, 9, 11, 13]; // depth(1..5) → 候选数
const SEARCH_DEPTH = 5;
const SEARCH_TIME_MS = 400;               // 单步搜索时间预算(ms)

// rootStones:根层棋子数,用于 TT 命中校验(缓解 32 位哈希碰撞);
// nodeCount:跨层累计节点计数,配合 deadline 在超时后中止当前层。
function negamax(board, player, depth, alpha, beta, hash, ply, rootStones, nodeCount, deadline) {
  // 时间预算:每 256 个节点检查一次,超时立即中止(不影响已完成的浅层结果)
  if ((++nodeCount.n & 255) === 0 && Date.now() > deadline) throw SearchTimeout;
  const stones = rootStones + ply;

  // 置换表:命中且深度足够、子数一致则直接用(含 PV move)
  const tt = TT.get(hash);
  if (tt && tt.depth >= depth && tt.stones === stones) {
    if (tt.flag === TT_EXACT) return { score: tt.score, move: tt.move };
    if (tt.flag === TT_LOWER && tt.score >= beta) return { score: tt.score, move: tt.move };
    if (tt.flag === TT_UPPER && tt.score <= alpha) return { score: tt.score, move: tt.move };
  }

  const cands = candidateGen(board, player, SEARCH_BEAM[depth]);
  if (!cands.length) return { score: patternEval(board, player), move: null };
  // PV move 优先:置换表记录的上一轮最优首手先搜,剪枝效率大幅提升
  if (tt && tt.move && tt.stones === stones) {
    const idx = cands.findIndex(c => c.r === tt.move.r && c.c === tt.move.c);
    if (idx > 0) { const [m] = cands.splice(idx, 1); cands.unshift(m); }
  }

  let best = -Infinity, bestMove = cands[0];
  const alpha0 = alpha;
  for (const mv of cands) {
    board[mv.r][mv.c] = player;                       // 就地落子(搜索内不拷贝棋盘)
    const h2 = hash ^ ZB[mv.r][mv.c][player];
    let score;
    if (checkWinAt(board, mv.r, mv.c, player)) {
      score = WIN_SCORE - ply;                        // 成五,越快越好
    } else if (depth <= 1) {
      score = patternEval(board, player);
    } else {
      score = -negamax(board, 3 - player, depth - 1, -beta, -alpha, h2, ply + 1, rootStones, nodeCount, deadline).score;
    }
    board[mv.r][mv.c] = EMPTY;                        // 撤销
    if (score > best) { best = score; bestMove = mv; }
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;                         // Alpha-Beta 剪枝
  }

  const flag = best <= alpha0 ? TT_UPPER : best >= beta ? TT_LOWER : TT_EXACT;
  const old = TT.get(hash);
  if (!old || old.depth <= depth) {                   // 深度优先替换,避免浅层覆盖深层
    if (TT.size > TT_LIMIT) TT.clear();
    TT.set(hash, { depth, score: best, flag, move: bestMove, stones });
  }
  return { score: best, move: bestMove };
}

// 迭代加深:逐层加深;当前层超时则中止并返回上一层完整结果(保证响应时间)。
// 在棋盘副本上搜索:超时中断会留下未撤销的落子,不能污染真实棋盘。
function searchMove(board, player, maxDepth, timeMs) {
  const work = board.map(row => row.slice());
  const deadline = Date.now() + timeMs;
  let rootStones = 0;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) if (work[r][c] !== EMPTY) rootStones++;
  }
  const nodeCount = { n: 0 };
  let bestMove = null;
  for (let d = 1; d <= maxDepth; d++) {
    try {
      const r = negamax(work, player, d, -Infinity, Infinity, boardHash(work), 0, rootStones, nodeCount, deadline);
      bestMove = r.move;
    } catch (e) {
      if (e !== SearchTimeout) throw e;
      break;                                          // 超时:采用上一层(或本层已完成的浅层)结果
    }
  }
  return bestMove;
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

function aiMoveHard(board, player) {
  const opp = 3 - player;

  // 0. 开局库(前 3 手定式)
  const book = bookMove(board, player);
  if (book) return book;

  const cands = getCandidates(board);
  const evals = cands.map(({ r, c }) => ({ r, c, ...evaluateCell(board, r, c, player) }));

  // 1. 直接取胜:成五必走;活四仅在对手无单步成五时走(否则对手先杀,活四无效)
  const wins = evals.filter(e => e.atk >= T.FIVE);
  if (wins.length) return pickBest(wins, e => e.atk * 10 + e.defMulti);
  const live4 = evals.filter(e => e.atk === T.LIVE_FOUR &&
    strongestOppThreat(placeStone(board, e.r, e.c, player), opp) < T.FIVE);
  if (live4.length) return pickBest(live4, e => e.atk * 10 + e.defMulti);

  // 2. 连冲杀(VCF)
  const vcf = threatSearch(board, player, T.RUSH_FOUR, VCF_DEPTH, { nodes: VCF_NODES });
  if (vcf) return vcf;

  // 3. 活三连攻(VCT)
  const underPressure = strongestOppThreat(board, opp) >= T.LIVE_THREE;
  const vct = threatSearch(board, player, T.LIVE_THREE, VCT_DEPTH,
    { nodes: underPressure ? VCT_NODES >> 2 : VCT_NODES });
  if (vct) return vct;

  // 4. Negamax + Alpha-Beta + Zobrist + 迭代加深:主搜索。
  //    深度 5 能看穿「不堵对方活三 → 对方活四 → 对方成五」,自动选防守点。
  const mv = searchMove(board, player, SEARCH_DEPTH, SEARCH_TIME_MS);
  if (mv) return mv;

  // 5. 兜底:启发式评分(搜索极端情况下不可用时)
  const score = (e) => e.atk * 100 + e.def * 50 + e.defMulti * 40 + neighborScore(board, e.r, e.c, player);
  return pickBest(evals, score);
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
