const WIN_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const ORDER = [4, 0, 2, 6, 8, 1, 3, 5, 7];

export function createGame() {
  return { board: Array(9).fill(null), turn: 0, result: null, line: [], last: null };
}

export function legalMoves(state) {
  if (state.result) return [];
  return ORDER.filter(cell => state.board[cell] === null).map(cell => ({ type: 'place', cell }));
}

export function applyMove(state, move) {
  if (state.result || move?.type !== 'place' || state.board[move.cell] !== null) return null;
  const board = state.board.slice();
  const last = move.cell;
  board[last] = state.turn;
  const line = WIN_LINES.find(cells => cells.every(index => board[index] === state.turn)) ?? [];
  let result = null;
  if (line.length) result = { winner: state.turn, reason: '横、竖或斜向连成三子。' };
  else if (!board.includes(null)) result = { winner: null, reason: '九格已满。' };
  return { board, line, turn: 1 - state.turn, result, last };
}

const scores = new Map();

function solve(state) {
  if (state.result) return state.result.winner === null ? 0 : -(1 + state.board.filter(cell => cell === null).length);
  const key = state.board.map(cell => cell ?? '-').join('') + state.turn;
  if (scores.has(key)) return scores.get(key);
  let best = -Infinity;
  for (const move of legalMoves(state)) best = Math.max(best, -solve(applyMove(state, move)));
  scores.set(key, best);
  return best;
}

export function chooseMove(state) {
  let best = null;
  let score = -Infinity;
  for (const move of legalMoves(state)) {
    const next = -solve(applyMove(state, move));
    if (next > score) {
      score = next;
      best = move;
    }
  }
  return best;
}
