import { searchBestMove } from './search.mjs';

const WIDTH = 7;
const HEIGHT = 9;
const CELLS = WIDTH * HEIGHT;
const DEN = [59, 3];
const TRAPS = [[52, 58, 60], [2, 4, 10]];
const DIRECTIONS = [[0, -1], [-1, 0], [1, 0], [0, 1]];
const RANK = { rat: 1, cat: 2, dog: 3, wolf: 4, leopard: 5, tiger: 6, lion: 7, elephant: 8 };
const VALUE = { rat: 42, cat: 24, dog: 31, wolf: 36, leopard: 44, tiger: 66, lion: 73, elephant: 76 };
const TILES = Array.from({ length: CELLS }, (_, index) => {
  if (index === DEN[0]) return 'den-0';
  if (index === DEN[1]) return 'den-1';
  if (TRAPS[0].includes(index)) return 'trap-0';
  if (TRAPS[1].includes(index)) return 'trap-1';
  const row = Math.floor(index / WIDTH);
  if (row >= 3 && row <= 5 && [1, 2, 4, 5].includes(index % WIDTH)) return 'river';
  return 'land';
});

export function tileAt(index) {
  return TILES[index];
}

function positionKey(board, turn) {
  return `${turn}${board.map(piece => piece ? (piece.player * 8 + RANK[piece.kind]).toString(36) : '.').join('')}`;
}

export function createGame() {
  const board = Array(CELLS).fill(null);
  const opening = [[0, 'lion'], [6, 'tiger'], [8, 'dog'], [12, 'cat'], [14, 'rat'], [16, 'leopard'], [18, 'wolf'], [20, 'elephant']];
  for (const [index, kind] of opening) {
    board[index] = { player: 1, kind };
    board[CELLS - 1 - index] = { player: 0, kind };
  }
  return { board, turn: 0, result: null, repetitions: { [positionKey(board, 0)]: 1 } };
}

function step(index, dx, dy) {
  const x = index % WIDTH + dx;
  const y = Math.floor(index / WIDTH) + dy;
  return x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT ? y * WIDTH + x : -1;
}

function canCapture(board, from, to) {
  const attacker = board[from];
  const defender = board[to];
  if (!defender) return true;
  if (defender.player === attacker.player) return false;
  if ((tileAt(from) === 'river') !== (tileAt(to) === 'river')) return false;
  if (TRAPS[attacker.player].includes(to)) return true;
  if (attacker.kind === 'rat' && defender.kind === 'elephant') return true;
  if (attacker.kind === 'elephant' && defender.kind === 'rat') return false;
  return RANK[attacker.kind] >= RANK[defender.kind];
}

function* destinations(board, from) {
  const { kind, player } = board[from];
  for (const [dx, dy] of DIRECTIONS) {
    let to = step(from, dx, dy);
    if (kind !== 'rat' && tileAt(to) === 'river') {
      if (kind !== 'lion' && kind !== 'tiger') continue;
      while (tileAt(to) === 'river' && !board[to]) to = step(to, dx, dy);
      if (tileAt(to) === 'river') continue;
    }
    if (to !== -1 && to !== DEN[player] && canCapture(board, from, to)) yield to;
  }
}

export function legalMoves(state) {
  const moves = [];
  if (state.result) return moves;
  for (const [from, piece] of state.board.entries()) {
    if (piece?.player !== state.turn) continue;
    for (const to of destinations(state.board, from)) moves.push({ type: 'move', from, to });
  }
  return moves;
}

export function applyMove(state, move, trusted = false) {
  if (state.result || move?.type !== 'move') return null;
  const { from, to } = move;
  const mover = state.turn;
  if (state.board[from]?.player !== mover) return null;
  if (!trusted && (!Number.isInteger(from) || !Array.from(destinations(state.board, from)).includes(to))) return null;

  const board = state.board.slice();
  board[to] = board[from];
  board[from] = null;
  const turn = 1 - mover;
  const next = { ...state, board, turn };
  if (to === DEN[turn]) {
    next.result = { winner: mover, reason: '攻入对方兽穴' };
  } else if (!board.some(piece => piece?.player === turn)) {
    next.result = { winner: mover, reason: '吃光对方棋子' };
  } else if (!board.some((piece, index) => piece?.player === turn && !destinations(board, index).next().done)) {
    next.result = { winner: mover, reason: '对方无棋可走' };
  } else {
    const key = positionKey(board, turn);
    const count = (state.repetitions?.[key] ?? 0) + 1;
    next.repetitions = { ...state.repetitions, [key]: count };
    if (count === 3) next.result = { winner: null, reason: '同一局面出现三次' };
  }
  return next;
}

function distance(from, to) {
  return Math.abs(from % WIDTH - to % WIDTH) + Math.abs(Math.floor(from / WIDTH) - Math.floor(to / WIDTH));
}

function evaluate(state, perspective) {
  let score = 0;
  for (const [index, piece] of state.board.entries()) {
    if (!piece) continue;
    const other = 1 - piece.player;
    const toDen = distance(index, DEN[other]);
    const trapped = TRAPS[other].includes(index);
    const value = VALUE[piece.kind] + (11 - toDen) * 2 + (toDen === 1 ? 28 : 0) - (trapped ? 16 : 0);
    score += piece.player === perspective ? value : -value;
  }
  return score;
}

function order(state, { from, to }) {
  const other = 1 - state.turn;
  if (to === DEN[other]) return 10_000;
  const target = state.board[to];
  const gain = target ? VALUE[target.kind] : 0;
  const stopsDen = target && TRAPS[state.turn].includes(to) ? 100 : 0;
  return gain + stopsDen + 3 * (distance(from, DEN[other]) - distance(to, DEN[other]));
}

export function chooseMove(state, budgetMs = 600) {
  return searchBestMove(state, { legalMoves, applyMove, evaluate, order, maxDepth: 7, branchLimit: 24, budgetMs });
}
