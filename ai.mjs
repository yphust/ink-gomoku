import { DIRECTIONS, SIZE, inBounds, opponent } from './rules.mjs';

const CENTER = Math.floor(SIZE / 2);
const FIVE = 1_000_000;
const FORCED_FOUR = 200_000;
const MATE = 2_000_000;
const TIMEOUT = Symbol('search deadline');

function countBits(mask) {
  let count = 0;
  while (mask) {
    mask &= mask - 1;
    count++;
  }
  return count;
}

function threatScore(board, x, y, color) {
  let fours = 0;
  let openThrees = 0;
  let threes = 0;
  let pairs = 0;

  for (const [dx, dy] of DIRECTIONS) {
    // Bits represent the nine positions centered on this hypothetical move.
    let stones = 1 << 4;
    let empty = 0;
    for (let offset = -4; offset <= 4; offset++) {
      if (offset === 0) continue;
      const col = x + offset * dx;
      const row = y + offset * dy;
      if (!inBounds(col, row)) continue;
      const value = board[row * SIZE + col];
      if (value === color) stones |= 1 << (offset + 4);
      else if (value === 0) empty |= 1 << (offset + 4);
    }

    let winningGaps = 0;
    let bestRun = 0;
    for (let start = 0; start <= 4; start++) {
      const window = 0b11111 << start;
      if ((window & (stones | empty)) !== window) continue;
      const gaps = window & empty;
      if (gaps === 0) return FIVE;
      if ((gaps & (gaps - 1)) === 0) winningGaps |= gaps;
      bestRun = Math.max(bestRun, countBits(window & stones));
    }

    if (winningGaps) {
      fours += countBits(winningGaps);
      continue;
    }

    let openThree = false;
    if (bestRun >= 3) {
      // Adding one stone between two open ends can make a straight open four.
      for (let start = 1; start <= 4; start++) {
        const ends = (1 << (start - 1)) | (1 << (start + 4));
        const middle = 0b1111 << start;
        if ((empty & ends) === ends && countBits(stones & middle) === 3 && (empty & middle)) {
          openThree = true;
          break;
        }
      }
    }
    if (openThree) openThrees++;
    else if (bestRun >= 3) threes++;
    else if (bestRun === 2) pairs++;
  }

  const support = openThrees * 2_700 + threes * 220 + pairs * 40;
  if (fours >= 2) return FORCED_FOUR + support;
  if (fours && openThrees) return 75_000 + support;
  if (openThrees >= 2) return 25_000 + support;
  return fours * 8_000 + support;
}

function rankMoves(board, color) {
  const nearby = new Uint8Array(board.length);
  for (let index = 0; index < board.length; index++) {
    if (!board[index]) continue;
    const col = index % SIZE;
    const row = Math.floor(index / SIZE);
    for (let y = Math.max(0, row - 2); y <= Math.min(SIZE - 1, row + 2); y++) {
      for (let x = Math.max(0, col - 2); x <= Math.min(SIZE - 1, col + 2); x++) nearby[y * SIZE + x] = 1;
    }
  }

  const moves = [];
  const blocks = [];
  const enemy = opponent(color);
  for (let index = 0; index < board.length; index++) {
    if (board[index] || !nearby[index]) continue;
    const x = index % SIZE;
    const y = Math.floor(index / SIZE);
    const attack = threatScore(board, x, y, color);
    const defense = threatScore(board, x, y, enemy);
    const centrality = SIZE - Math.abs(x - CENTER) - Math.abs(y - CENTER);
    const move = { index, attack, defense, order: attack + defense * 0.96 + centrality };
    moves.push(move);
    if (defense === FIVE) blocks.push(move);
  }
  moves.sort((a, b) => b.order - a.order);
  return {
    moves,
    win: moves.find(move => move.attack === FIVE),
    blocks,
    forcedWin: moves.find(move => move.attack >= FORCED_FOUR),
  };
}

function evaluate(moves) {
  let attack = 0;
  let defense = 0;
  for (const move of moves) {
    attack = Math.max(attack, move.attack);
    defense = Math.max(defense, move.defense);
  }
  return attack * 1.08 - defense;
}

function candidates(moves, limit) {
  return moves.filter((move, index) => index < limit || move.attack >= FORCED_FOUR || move.defense >= FORCED_FOUR);
}

function search(board, color, depth, alpha, beta, ply, extensions, deadline) {
  if (performance.now() >= deadline) throw TIMEOUT;
  const { moves, win, blocks, forcedWin } = rankMoves(board, color);
  if (win) return MATE - ply;
  if (blocks.length > 1) return -MATE + ply + 1;
  if (!blocks.length && forcedWin) return MATE - ply - 2;
  if (!moves.length) return 0;
  if (depth === 0 && (!blocks.length || extensions === 0)) return evaluate(moves);

  const choices = blocks.length ? blocks : candidates(moves, ply === 1 ? 10 : 7);
  const nextDepth = Math.max(0, depth - 1);
  const nextExtensions = depth > 0 ? extensions : extensions - 1;
  let best = -Infinity;
  for (const { index } of choices) {
    board[index] = color;
    const score = -search(board, opponent(color), nextDepth, -beta, -alpha, ply + 1, nextExtensions, deadline);
    board[index] = 0;
    best = Math.max(best, score);
    alpha = Math.max(alpha, score);
    if (alpha >= beta) break;
  }
  return best;
}

export function chooseMove(position, color, budgetMs = 600) {
  const deadline = performance.now() + budgetMs;
  const board = position.slice();
  if (!board.some(Boolean)) return CENTER * SIZE + CENTER;

  const { moves, win, blocks, forcedWin } = rankMoves(board, color);
  if (win) return win.index;
  if (blocks.length) return blocks.reduce((best, move) => move.order > best.order ? move : best).index;
  if (forcedWin) return forcedWin.index;
  if (!moves.length) return null;

  const choices = candidates(moves, 14);
  let best = choices[0].index;

  try {
    for (let depth = 1; depth <= 6; depth++) {
      let bestScore = -Infinity;
      let bestAtDepth = best;
      choices.sort((a, b) => Number(b.index === best) - Number(a.index === best) || b.order - a.order);
      for (const { index } of choices) {
        if (performance.now() >= deadline) return best;
        board[index] = color;
        const score = -search(board, opponent(color), depth - 1, -Infinity, -bestScore, 1, 4, deadline);
        board[index] = 0;
        if (score > bestScore) {
          bestScore = score;
          bestAtDepth = index;
        }
      }
      best = bestAtDepth;
      if (Math.abs(bestScore) >= MATE - 20) break;
    }
  } catch (error) {
    if (error !== TIMEOUT) throw error;
  }
  return best;
}
