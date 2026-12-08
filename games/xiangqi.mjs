import { searchBestMove } from './search.mjs';

const WIDTH = 9;
const HEIGHT = 10;
const RED = 0;
const BLACK = 1;
const ORTHOGONAL = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const STEPS = {
  king: ORTHOGONAL,
  advisor: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  elephant: [[-2, -2], [2, -2], [-2, 2], [2, 2]],
  horse: [[-1, -2], [1, -2], [-1, 2], [1, 2], [-2, -1], [-2, 1], [2, -1], [2, 1]],
};
const PAWN_STEPS = [[[0, -1], [-1, 0], [1, 0]], [[0, 1], [-1, 0], [1, 0]]];
const BACK_RANK = ['rook', 'horse', 'elephant', 'advisor', 'king', 'advisor', 'elephant', 'horse', 'rook'];
const MATERIAL = { king: 0, advisor: 120, elephant: 120, horse: 290, rook: 600, cannon: 320, pawn: 70 };

const at = (x, y) => y * WIDTH + x;
const column = cell => cell % WIDTH;
const row = cell => Math.floor(cell / WIDTH);
const inBounds = (x, y) => x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT;
const crossedRiver = (y, player) => player === RED ? y < 5 : y > 4;

function inPalace(x, y, player) {
  return x >= 3 && x <= 5 && (player === RED ? y >= 7 : y <= 2);
}

export function createGame() {
  const board = Array(WIDTH * HEIGHT).fill(null);
  for (const player of [RED, BLACK]) {
    const back = player === RED ? HEIGHT - 1 : 0;
    const forward = player === RED ? -1 : 1;
    for (let x = 0; x < WIDTH; x++) {
      board[at(x, back)] = { player, kind: BACK_RANK[x] };
      if (x % 2 === 0) board[at(x, back + 3 * forward)] = { player, kind: 'pawn' };
    }
    for (const x of [1, 7]) board[at(x, back + 2 * forward)] = { player, kind: 'cannon' };
  }
  return { board, turn: RED, result: null, halfMoves: 0, history: [] };
}

function* destinations(board, from) {
  const { kind, player } = board[from];
  const x = column(from);
  const y = row(from);
  if (kind === 'rook' || kind === 'cannon') {
    for (const [dx, dy] of ORTHOGONAL) {
      let hasScreen = false;
      for (let tx = x + dx, ty = y + dy; inBounds(tx, ty); tx += dx, ty += dy) {
        const to = at(tx, ty);
        const target = board[to];
        if (target) {
          if (kind === 'rook' || hasScreen) {
            if (target.player !== player) yield to;
            break;
          }
          hasScreen = true;
        } else if (!hasScreen) {
          yield to;
        }
      }
    }
    return;
  }

  for (const [dx, dy] of kind === 'pawn' ? PAWN_STEPS[player] : STEPS[kind]) {
    const tx = x + dx;
    const ty = y + dy;
    if (!inBounds(tx, ty)) continue;
    const to = at(tx, ty);
    if (board[to]?.player === player) continue;
    if ((kind === 'king' || kind === 'advisor') && !inPalace(tx, ty, player)) continue;
    if (kind === 'elephant' && (crossedRiver(ty, player) || board[at(x + dx / 2, y + dy / 2)])) continue;
    if (kind === 'horse' && board[at(x + Math.trunc(dx / 2), y + Math.trunc(dy / 2))]) continue;
    if (kind === 'pawn' && dx && !crossedRiver(y, player)) continue;
    yield to;
  }
}

function kingCell(board, player) {
  return board.findIndex(piece => piece?.player === player && piece.kind === 'king');
}

function facingKings(board, first, second) {
  if (column(first) !== column(second)) return false;
  for (let cell = Math.min(first, second) + WIDTH; cell < Math.max(first, second); cell += WIDTH) {
    if (board[cell]) return false;
  }
  return true;
}

function kingAttacked(board, player, king = kingCell(board, player)) {
  if (king < 0) return true;
  const kingX = column(king);
  const kingY = row(king);
  for (let from = 0; from < board.length; from++) {
    const enemy = board[from];
    if (!enemy || enemy.player === player) continue;
    const dx = Math.abs(column(from) - kingX);
    const dy = Math.abs(row(from) - kingY);
    if (enemy.kind === 'king' && facingKings(board, king, from)) return true;
    if (enemy.kind === 'rook' || enemy.kind === 'cannon') {
      if (dx && dy) continue;
    } else if (dx > 2 || dy > 2) continue;
    for (const to of destinations(board, from)) {
      if (to === king) return true;
    }
  }
  return false;
}

export function isInCheck(state, player = state.turn) {
  return kingAttacked(state.board, player);
}

function* movesFor(board, player) {
  const king = kingCell(board, player);
  if (king < 0) return;
  const position = board.slice();
  for (let from = 0; from < position.length; from++) {
    const piece = position[from];
    if (piece?.player !== player) continue;
    for (const to of destinations(position, from)) {
      const target = position[to];
      if (target?.kind === 'king') continue;
      position[to] = piece;
      position[from] = null;
      const safe = !kingAttacked(position, player, from === king ? to : king);
      position[from] = piece;
      position[to] = target;
      if (safe) yield { type: 'move', from, to };
    }
  }
}

export function legalMoves(state) {
  return state.result ? [] : [...movesFor(state.board, state.turn)];
}

function positionKey(board, turn) {
  return turn + board.map(piece => {
    if (!piece) return '.';
    const code = piece.kind[0];
    return piece.player === RED ? code.toUpperCase() : code;
  }).join('');
}

function repetitionResult(history) {
  const key = history.at(-1).key;
  let matches = 0;
  for (let first = history.length - 2; first >= 0; first--) {
    if (history[first].key !== key || ++matches < 2) continue;
    const checking = [true, true];
    // The first occurrence is the starting board of the cycle. Its incoming move is outside the cycle.
    for (let i = first + 1; i < history.length; i++) {
      const { player, checked } = history[i];
      if (!checked) checking[player] = false;
    }
    if (checking[RED] === checking[BLACK]) return { winner: null, reason: '同一局面重复三次。' };
    return checking[RED]
      ? { winner: BLACK, reason: '红方长将判负。' }
      : { winner: RED, reason: '黑方长将判负。' };
  }
  return null;
}

export function applyMove(state, move, trusted = false) {
  if (state.result || move?.type !== 'move') return null;
  const { from, to } = move;
  const { board, turn: player } = state;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0
      || from >= board.length || to >= board.length || from === to) return null;
  const piece = board[from];
  const capture = board[to];
  if (piece?.player !== player || capture?.player === player || capture?.kind === 'king') return null;
  if (!trusted && ![...destinations(board, from)].includes(to)) return null;

  const nextBoard = board.slice();
  nextBoard[from] = null;
  nextBoard[to] = piece;
  if (!trusted && kingAttacked(nextBoard, player)) return null;

  const turn = 1 - player;
  const checked = kingAttacked(nextBoard, turn);
  const halfMoves = capture ? 0 : (state.halfMoves ?? 0) + 1;
  const current = { key: positionKey(nextBoard, turn), player, checked };
  const previous = state.history?.length ? state.history : [{ key: positionKey(board, player) }];
  const history = capture ? [current] : [...previous, current];
  let result = null;
  if (movesFor(nextBoard, turn).next().done) {
    result = { winner: player, reason: checked ? '将死。' : '困毙。' };
  } else {
    result = repetitionResult(history);
    if (!result && halfMoves >= 120) result = { winner: null, reason: '连续 120 个半回合未吃子。' };
  }
  return { board: nextBoard, turn, result, halfMoves, history };
}

function placement(piece, cell) {
  const { kind, player } = piece;
  const y = row(cell);
  const advance = player === RED ? HEIGHT - 1 - y : y;
  const center = 4 - Math.abs(column(cell) - 4);
  switch (kind) {
    case 'king': return 2 * center - 8 * advance;
    case 'pawn': return (crossedRiver(y, player) ? 30 + 7 * center : center) + 5 * Math.min(advance, 7);
    case 'horse': return 7 * center + 3 * Math.min(advance, 7);
    case 'rook': return 4 * center + 4 * advance;
    case 'cannon': return 5 * center + 2 * Math.min(advance, 6);
    default: return 0;
  }
}

function evaluate(state, player) {
  let score = 0;
  for (let cell = 0; cell < state.board.length; cell++) {
    const piece = state.board[cell];
    if (!piece) continue;
    const value = MATERIAL[piece.kind] + placement(piece, cell);
    score += piece.player === player ? value : -value;
  }
  if (isInCheck(state)) score += state.turn === player ? -55 : 55;
  return score;
}

function priority(state, { from, to }) {
  const piece = state.board[from];
  const target = state.board[to];
  const capture = target ? 10 * MATERIAL[target.kind] - MATERIAL[piece.kind] / 10 : 0;
  return capture + placement(piece, to) - placement(piece, from);
}

export function chooseMove(state, budgetMs = 900) {
  return searchBestMove(state, { legalMoves, applyMove, evaluate, order: priority, maxDepth: 7, budgetMs });
}
