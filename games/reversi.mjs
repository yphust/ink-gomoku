import { searchBestMove } from './search.mjs';

const SIZE = 8;
const DIRECTIONS = [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]];
const WEIGHTS = [
  150, -35, 15, 10, 10, 15, -35, 150,
  -35, -65, -5, -4, -4, -5, -65, -35,
  15, -5, 8, 2, 2, 8, -5, 15,
  10, -4, 2, 1, 1, 2, -4, 10,
  10, -4, 2, 1, 1, 2, -4, 10,
  15, -5, 8, 2, 2, 8, -5, 15,
  -35, -65, -5, -4, -4, -5, -65, -35,
  150, -35, 15, 10, 10, 15, -35, 150,
];

export function createGame() {
  const board = Array(64).fill(null);
  board[27] = board[36] = 1;
  board[28] = board[35] = 0;
  return { board, turn: 0, result: null, counts: [2, 2], passed: null, last: null };
}

function flipsAt(board, cell, player) {
  if (board[cell] !== null) return [];
  const x = cell % SIZE;
  const y = Math.floor(cell / SIZE);
  const captured = [];
  for (const [dx, dy] of DIRECTIONS) {
    const line = [];
    for (let col = x + dx, row = y + dy; col >= 0 && col < SIZE && row >= 0 && row < SIZE; col += dx, row += dy) {
      const index = row * SIZE + col;
      if (board[index] === null) break;
      if (board[index] === player) {
        captured.push(...line);
        break;
      }
      line.push(index);
    }
  }
  return captured;
}

function targets(board, player) {
  const moves = [];
  for (let cell = 0; cell < board.length; cell++) {
    const capture = flipsAt(board, cell, player);
    if (capture.length) moves.push({ type: 'place', cell, capture });
  }
  return moves;
}

export function legalMoves(state) {
  return state.result ? [] : targets(state.board, state.turn);
}

export function applyMove(state, move, trusted = false) {
  if (state.result || move?.type !== 'place') return null;
  const capture = trusted && move.capture ? move.capture : flipsAt(state.board, move.cell, state.turn);
  if (!capture.length) return null;
  const board = state.board.slice();
  const last = move.cell;
  board[last] = state.turn;
  for (const cell of capture) board[cell] = state.turn;
  const counts = [0, 0];
  for (const disc of board) if (disc !== null) counts[disc]++;

  const enemy = 1 - state.turn;
  if (targets(board, enemy).length) return { board, turn: enemy, counts, result: null, passed: null, last };
  if (targets(board, state.turn).length) return { board, turn: state.turn, counts, result: null, passed: enemy, last };
  const winner = counts[0] === counts[1] ? null : Number(counts[1] > counts[0]);
  return { board, turn: enemy, counts, result: { winner, reason: `黑棋 ${counts[0]} 枚，白棋 ${counts[1]} 枚。` }, passed: null, last };
}

function evaluate(state, player) {
  const enemy = 1 - player;
  let position = 0;
  for (let cell = 0; cell < state.board.length; cell++) {
    const disc = state.board[cell];
    if (disc !== null) position += disc === player ? WEIGHTS[cell] : -WEIGHTS[cell];
  }
  const mobility = targets(state.board, player).length - targets(state.board, enemy).length;
  const balance = state.counts[player] - state.counts[enemy];
  const endgame = state.counts[0] + state.counts[1] >= 52;
  return position + 14 * mobility + (endgame ? 12 : 1) * balance;
}

export function chooseMove(state, budgetMs = 600) {
  const move = searchBestMove(state, {
    legalMoves, applyMove, evaluate, budgetMs,
    order: (_, candidate) => WEIGHTS[candidate.cell],
    maxDepth: state.counts[0] + state.counts[1] >= 54 ? 10 : 6,
  });
  return move ? { type: move.type, cell: move.cell } : null;
}
