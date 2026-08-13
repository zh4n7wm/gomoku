const SIZE = 15;
const EMPTY = 0;
const BLACK = 1;
const WHITE = 2;

class Game {
  constructor() {
    this.board = Array.from({ length: SIZE }, () => Array(SIZE).fill(EMPTY));
    this.history = [];
    this.current = BLACK;
    this.winner = null;
    this.lastMove = null;
    this.moveCount = 0;
  }

  inBounds(r, c) {
    return r >= 0 && c >= 0 && r < SIZE && c < SIZE;
  }

  isEmpty(r, c) {
    return this.inBounds(r, c) && this.board[r][c] === EMPTY;
  }

  place(r, c) {
    if (this.winner || !this.isEmpty(r, c)) return false;
    const color = this.current;
    this.board[r][c] = color;
    this.history.push({ r, c, color });
    this.lastMove = { r, c };
    this.moveCount++;
    const win = this.checkWin(r, c);
    if (win) {
      this.winner = color;
    } else if (this.moveCount === SIZE * SIZE) {
      this.winner = 'draw';
    } else {
      this.current = color === BLACK ? WHITE : BLACK;
    }
    return true;
  }

  checkWin(r, c) {
    const color = this.board[r][c];
    if (!color) return null;
    const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (const [dr, dc] of dirs) {
      let count = 1;
      for (const s of [1, -1]) {
        let rr = r + dr * s;
        let cc = c + dc * s;
        while (this.inBounds(rr, cc) && this.board[rr][cc] === color) {
          count++;
          rr += dr * s;
          cc += dc * s;
        }
      }
      if (count >= 5) return color;
    }
    return null;
  }
}
