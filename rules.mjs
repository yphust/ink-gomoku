export const SIZE = 15;
export const BLACK = 1;
export const WHITE = 2;
export const DIRECTIONS = [[1, 0], [0, 1], [1, 1], [1, -1]];

export function opponent(color) {
  return color === BLACK ? WHITE : BLACK;
}

export function inBounds(x, y) {
  return x >= 0 && x < SIZE && y >= 0 && y < SIZE;
}

export function createGame() {
  return {
    board: new Uint8Array(SIZE * SIZE),
    turn: BLACK,
    last: -1,
    count: 0,
    result: null,
    line: [],
  };
}

export function winningLine(board, index) {
  const color = board[index];
  if (!color) return [];
  const x = index % SIZE;
  const y = Math.floor(index / SIZE);
  const winners = new Set();

  for (const [dx, dy] of DIRECTIONS) {
    const line = [index];
    for (const sign of [-1, 1]) {
      let col = x + sign * dx;
      let row = y + sign * dy;
      while (inBounds(col, row) && board[row * SIZE + col] === color) {
        if (sign === -1) line.unshift(row * SIZE + col);
        else line.push(row * SIZE + col);
        col += sign * dx;
        row += sign * dy;
      }
    }
    if (line.length >= 5) for (const cell of line) winners.add(cell);
  }

  return [...winners];
}

export function play(game, index) {
  if (game.result !== null || !Number.isInteger(index) || index < 0 || index >= game.board.length || game.board[index]) {
    return false;
  }

  game.board[index] = game.turn;
  game.last = index;
  game.count++;
  game.line = winningLine(game.board, index);
  if (game.line.length) game.result = game.turn;
  else if (game.count === game.board.length) game.result = 'draw';
  else game.turn = opponent(game.turn);
  return true;
}
