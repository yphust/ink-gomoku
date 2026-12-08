import { Chess, SQUARES } from '../vendor/chess-1.4.0.mjs';
import { searchBestMove } from './search.mjs';

const KINDS = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
const MATERIAL = { k: 0, q: 900, r: 500, b: 330, n: 320, p: 100 };
const CELLS = new Map(SQUARES.map((square, cell) => [square, cell]));
const playerOf = color => color === 'w' ? 0 : 1;

function actionOf({ from, to, promotion }) {
  const action = { type: 'move', from: CELLS.get(from), to: CELLS.get(to) };
  if (promotion) action.promotion = promotion;
  return action;
}

function recordPosition(fen, history) {
  const [pieces, turn, castling, enPassant, halfMoves] = fen.split(' ');
  // chess.js includes the en passant square only if the capture is legal.
  const key = `${pieces} ${turn} ${castling} ${enPassant}`;
  return halfMoves === '0' ? [key] : [...history, key];
}

function resultFor(game, history) {
  if (game.isCheckmate()) return { winner: 1 - playerOf(game.turn()), reason: '将死。' };
  if (game.isStalemate()) return { winner: null, reason: '无合法走法，逼和。' };
  if (game.isInsufficientMaterial()) return { winner: null, reason: '子力不足，和棋。' };
  const current = history.at(-1);
  if (history.filter(key => key === current).length >= 3) {
    return { winner: null, reason: '同一局面重复三次，和棋。' };
  }
  if (game.isDrawByFiftyMoves()) return { winner: null, reason: '双方连续 50 回合未吃子或移动兵，和棋。' };
  return null;
}

function snapshot(game, fen, previous) {
  const history = recordPosition(fen, previous);
  const board = game.board().flat().map(piece => piece && ({
    player: playerOf(piece.color), kind: KINDS[piece.type],
  }));
  return { board, fen, history, turn: playerOf(game.turn()), result: resultFor(game, history) };
}

export function createGame({ fen } = {}) {
  const game = new Chess(fen);
  return snapshot(game, game.fen(), []);
}

export function legalMoves(state) {
  if (state.result) return [];
  return new Chess(state.fen).moves({ verbose: true }).map(actionOf);
}

export function applyMove(state, move) {
  if (state.result || move?.type !== 'move') return null;
  if (!Number.isInteger(move.from) || !Number.isInteger(move.to)) return null;
  const from = SQUARES[move.from];
  const to = SQUARES[move.to];
  if (!from || !to) return null;

  const game = new Chess(state.fen);
  const candidate = game.moves({ verbose: true, square: from }).find(option => (
    option.to === to && option.promotion === move.promotion
  ));
  if (!candidate) return null;
  return snapshot(new Chess(candidate.after), candidate.after, state.history);
}

export function isInCheck(state) {
  return new Chess(state.fen).isCheck();
}

function placement(type, cell, color, endgame = false) {
  const rank = Math.floor(cell / 8);
  const file = cell % 8;
  const advance = color === 'w' ? 7 - rank : rank;
  const center = Math.min(file, 7 - file) + Math.min(rank, 7 - rank);
  switch (type) {
    case 'k': return endgame ? 9 * center : 22 * (file <= 2 || file >= 6) - 12 * advance - 5 * center;
    case 'n': return 10 * center;
    case 'b': return 6 * center + 4 * advance;
    case 'r': return 3 * center + 4 * advance;
    case 'p': return 5 * advance + 5 * Math.min(file, 7 - file);
    default: return 2 * center;
  }
}

function evaluate({ game, turn }, player) {
  const board = game.board().flat();
  const nonPawnMaterial = board.reduce((sum, piece) => (
    piece && piece.type !== 'p' ? sum + MATERIAL[piece.type] : sum
  ), 0);
  const endgame = nonPawnMaterial < 1_800;
  let score = game.isCheck() ? (turn === player ? -35 : 35) : 0;
  for (let cell = 0; cell < board.length; cell++) {
    const piece = board[cell];
    if (!piece) continue;
    const { type, color } = piece;
    const value = MATERIAL[type] + placement(type, cell, color, endgame);
    score += playerOf(color) === player ? value : -value;
  }
  return score;
}

function priority(_, { from, to, piece, color, captured, promotion, san }) {
  if (san.endsWith('#')) return 100_000;
  const capture = captured ? 10 * MATERIAL[captured] - MATERIAL[piece] / 10 : 0;
  const upgrade = promotion ? MATERIAL[promotion] - MATERIAL.p : 0;
  const check = san.endsWith('+') ? 75 : 0;
  return capture + upgrade + check + placement(piece, CELLS.get(to), color) - placement(piece, CELLS.get(from), color);
}

function searchPosition(fen, previous) {
  const game = new Chess(fen, { skipValidation: true });
  const history = recordPosition(fen, previous);
  return {
    game, history, turn: playerOf(game.turn()),
    get result() { return resultFor(game, history); },
  };
}

export function chooseMove(state, budgetMs = 900) {
  if (state.result) return null;
  const root = searchPosition(state.fen, state.history.slice(0, -1));
  const move = searchBestMove(root, {
    legalMoves: ({ game }) => game.moves({ verbose: true }),
    applyMove: ({ history }, move) => searchPosition(move.after, history),
    order: priority, evaluate, budgetMs, maxDepth: 7,
  });
  return move ? actionOf(move) : null;
}
