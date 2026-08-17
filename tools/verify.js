// 验证 ai.js:威胁分类、安全判定、VCF/VCT 搜索、开局库与自对弈终止性
const fs = require('fs');
const path = require('path');

const gameSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'game.js'), 'utf8');
const aiSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'ai.js'), 'utf8');
const combined = gameSrc + '\n' + aiSrc;
const mod = new Function(
  combined + '\nreturn { SIZE, EMPTY, BLACK, WHITE, Game, T, evaluateCell, aiMove, aiMoveHard, threatSearch, bookMove, strongestOppThreat, patternEval, negamax, candidateGen };'
)();
const { SIZE, EMPTY, BLACK, WHITE, Game, T, evaluateCell, aiMove, aiMoveHard, threatSearch, bookMove, strongestOppThreat, patternEval, negamax, candidateGen } = mod;

function empty() {
  return Array.from({ length: SIZE }, () => Array(SIZE).fill(EMPTY));
}
function set(b, r, c, v) { b[r][c] = v; }

let pass = 0, fail = 0;
function check(name, actual, expected) {
  if (actual === expected) { pass++; }
  else { fail++; console.log(`  ✗ ${name}: got ${actual}, want ${expected}`); }
}

// 1. 活四 `_XXXX_`:落子补成四连,两端开放
{
  const b = empty();
  set(b, 7, 6, BLACK); set(b, 7, 8, BLACK); set(b, 7, 9, BLACK);
  check('活四 _XXXX_', evaluateCell(b, 7, 7, BLACK).atk, T.LIVE_FOUR);
}
// 2. off-by-one:空位外侧是白子,但四连两端仍开放 → 仍是活四
{
  const b = empty();
  set(b, 7, 4, WHITE); set(b, 7, 6, BLACK); set(b, 7, 8, BLACK); set(b, 7, 9, BLACK);
  check('活四(空位外侧被封)', evaluateCell(b, 7, 7, BLACK).atk, T.LIVE_FOUR);
}
// 3. 跳四 XX_XX:四连有缺口 → 冲四,不是活四
{
  const b = empty();
  set(b, 7, 5, BLACK); set(b, 7, 7, BLACK); set(b, 7, 8, BLACK);
  check('跳四 XX_XX', evaluateCell(b, 7, 4, BLACK).atk, T.RUSH_FOUR);
}
// 4. 全散 X_X_X → 眠三,不是活三
{
  const b = empty();
  set(b, 7, 4, BLACK); set(b, 7, 8, BLACK);
  check('散三 X_X_X', evaluateCell(b, 7, 6, BLACK).atk, T.SLEEP_THREE);
}
// 5. 连续活三 _XXX_ → 活三
{
  const b = empty();
  set(b, 7, 6, BLACK); set(b, 7, 8, BLACK);
  check('活三 _XXX_', evaluateCell(b, 7, 7, BLACK).atk, T.LIVE_THREE);
}
// 6. 跳三 XX_X(单缺口)→ 仍可认作活三(两端开放)
{
  const b = empty();
  set(b, 7, 5, BLACK); set(b, 7, 7, BLACK);
  check('跳三 XX_X', evaluateCell(b, 7, 4, BLACK).atk, T.LIVE_THREE);
}

// 7. 防守回归:黑有活三时,Negamax 必须选择堵点(除非自己有必胜进攻)
{
  // 黑竖活三 (5,7)(6,7)(7,7),端 (4,7)(8,7);白散三子,无直接进攻
  const b = empty();
  set(b, 5, 7, BLACK); set(b, 6, 7, BLACK); set(b, 7, 7, BLACK);
  set(b, 10, 10, WHITE); set(b, 11, 4, WHITE); set(b, 4, 10, WHITE);
  const mv = aiMoveHard(b, WHITE);
  const blocked = mv && ((mv.r === 4 && mv.c === 7) || (mv.r === 8 && mv.c === 7));
  check('黑活三必堵', blocked, true);
}

// 7b. 防守回归:黑活三 + 白可活四(必胜)→ 允许不堵(活四先成五)
{
  const b = empty();
  set(b, 5, 7, BLACK); set(b, 6, 7, BLACK); set(b, 7, 7, BLACK); // 黑活三
  set(b, 9, 9, WHITE); set(b, 10, 9, WHITE); set(b, 11, 9, WHITE); // 白三连,落 (12,9) 成四连活四?(11,9) 白,(12,9) 空,(8,9) 空
  const mv = aiMoveHard(b, WHITE);
  // 白落 (12,9) 或 (8,9) 成活四 → 必胜(黑活三威胁白先成五),允许
  const win4 = mv && evaluateCell(b, mv.r, mv.c, WHITE).atk >= T.LIVE_FOUR;
  check('白活四必胜可抢攻', win4, true);
}

// 7c. patternEval 基本棋型:活四 > 冲四 > 活三 > 眠三 > 活二
{
  const mk = (stones) => {
    const b = empty();
    for (const [r, c] of stones) set(b, r, c, BLACK);
    return b;
  };
  const sLive4 = patternEval(mk([[7, 5], [7, 6], [7, 7], [7, 8]]), BLACK);   // 活四 _XXXX_
  const sRush4 = patternEval(mk([[7, 5], [7, 6], [7, 7], [7, 8], [7, 9]]), BLACK); // 五连?用冲四:四连一端封
  const bRush = empty(); set(bRush, 7, 5, BLACK); set(bRush, 7, 6, BLACK); set(bRush, 7, 7, BLACK); set(bRush, 7, 8, BLACK); set(bRush, 7, 9, WHITE);
  const sRush = patternEval(bRush, BLACK);
  const bLive3 = mk([[7, 5], [7, 6], [7, 7]]);
  const sLive3 = patternEval(bLive3, BLACK);
  const bSleep3 = empty(); set(bSleep3, 7, 5, BLACK); set(bSleep3, 7, 6, BLACK); set(bSleep3, 7, 7, BLACK); set(bSleep3, 7, 8, WHITE);
  const sSleep3 = patternEval(bSleep3, BLACK);
  const bLive2 = mk([[7, 5], [7, 6]]);
  const sLive2 = patternEval(bLive2, BLACK);
  check('活四 > 冲四', sLive4 > sRush, true);
  check('冲四 > 活三', sRush > sLive3, true);
  check('活三 > 眠三', sLive3 > sSleep3, true);
  check('活二与眠三有区分度', sLive2 !== sSleep3, true);
  check('对称:黑视角正、白视角负', patternEval(bLive3, WHITE) < 0, true);
  // 跳三 XX_X(子 (7,4)(7,6)(7,7),缺口 (7,5),两端开放)不重复计数,但权重高于连续活三:
  // 修复后 = 跳活三(冲四档 100000)+ 内部活二(2000);重复计数时是 2× 连续活三(120000)
  const bJump3 = empty();
  set(bJump3, 7, 4, BLACK); set(bJump3, 7, 6, BLACK); set(bJump3, 7, 7, BLACK);
  const sJump = patternEval(bJump3, BLACK);
  check('跳三不重复计数且权重大于连续三', sJump > sLive3 && sJump < sLive3 * 2, true);
}

// 8. 自对弈终止:hard vs hard 有限步内分胜负/平局,且 aiMove 恒非空
{
  const g = new Game();
  let guard = 0;
  while (!g.winner && guard++ < SIZE * SIZE) {
    const mv = aiMove(g.board, g.current, 'hard');
    if (!mv) { fail++; console.log('  ✗ aiMove 返回 null'); break; }
    if (!g.place(mv.r, mv.c)) { fail++; console.log('  ✗ 非法落子', mv); break; }
  }
  if (g.winner) pass++;
  else { fail++; console.log('  ✗ 自对弈未正常终止', { guard, winner: g.winner }); }
}

// 9. 计时:中盘 hard 一步耗时
{
  const g = new Game();
  for (let i = 0; i < 8; i++) { const mv = aiMoveHard(g.board, g.current); g.place(mv.r, mv.c); }
  const t = Date.now();
  const mv = aiMoveHard(g.board, g.current);
  const ms = Date.now() - t;
  console.log(`  中盘 hard 单步 ${ms}ms, 落子 (${mv.r},${mv.c})`);
}

// 10. VCF:双冲四,黑落 (7,3) 后行/列各成冲四(堵点 (7,2) 与 (3,3))→ 必胜
{
  const b = empty();
  set(b, 7, 4, BLACK); set(b, 7, 5, BLACK); set(b, 7, 6, BLACK); set(b, 7, 7, WHITE);
  set(b, 4, 3, BLACK); set(b, 5, 3, BLACK); set(b, 6, 3, BLACK); set(b, 8, 3, WHITE); set(b, 2, 3, WHITE);
  const r = threatSearch(b, BLACK, T.RUSH_FOUR, 7, { nodes: 1000 });
  check('VCF 双冲四', r && r.r === 7 && r.c === 3, true);
  const m = aiMoveHard(b, BLACK);
  check('aiMoveHard 发现双冲四', m && m.r === 7 && m.c === 3, true);
}

// 11. VCT:黑落 (7,6) 形成双活三,威胁搜索能找到一个威胁起点
{
  const b = empty();
  set(b, 7, 4, BLACK); set(b, 7, 5, BLACK);
  set(b, 5, 6, BLACK); set(b, 6, 6, BLACK);
  const r = threatSearch(b, BLACK, T.LIVE_THREE, 6, { nodes: 1500 });
  check('VCT 找到威胁起点', !!r && evaluateCell(b, r.r, r.c, BLACK).atk >= T.LIVE_THREE, true);
  check('(7,6) 双活三', evaluateCell(b, 7, 6, BLACK).atkDirs.filter(x => x >= T.LIVE_THREE).length, 2);
}

// 12. 开局库:黑1 天元;白2 紧贴;白2 坐标更小(斜连)时黑3 仍正确识别为浦月
{
  check('黑1 天元', JSON.stringify(bookMove(empty(), BLACK)), '{"r":7,"c":7}');
  const b1 = empty(); set(b1, 7, 7, BLACK);
  const w2 = bookMove(b1, WHITE);
  check('白2 紧贴黑1', !!w2 && Math.abs(w2.r - 7) <= 1 && Math.abs(w2.c - 7) <= 1, true);
  const b2 = empty(); set(b2, 6, 6, WHITE); set(b2, 7, 7, BLACK); // 白2 坐标更小:黑白顺序不可按坐标推断
  const b3 = bookMove(b2, BLACK);
  check('浦月黑3 直邻', !!b3 && Math.abs(b3.r - 7) + Math.abs(b3.c - 7) === 1, true);
  const b4 = empty(); set(b4, 7, 7, BLACK); set(b4, 8, 7, WHITE); // 白2 直连 → 花月
  const b5 = bookMove(b4, BLACK);
  check('花月黑3 斜邻', !!b5 && Math.abs(b5.r - 7) + Math.abs(b5.c - 7) === 2, true);
}

// 13. strongestOppThreat 不因找到活四提前退出:对手有成五潜力时必须返回 FIVE
{
  const b = empty();
  // 黑:行 7 四连 (7,4)-(7,7),两端 (7,3)(7,8) 空 → 两个成五点
  set(b, 7, 4, BLACK); set(b, 7, 5, BLACK); set(b, 7, 6, BLACK); set(b, 7, 7, BLACK);
  check('strongestOppThreat 检测 FIVE', strongestOppThreat(b, BLACK), T.FIVE);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
