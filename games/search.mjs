const MATE = 1_000_000;
const DEADLINE = Symbol('search deadline');

export function searchBestMove(state, {
  legalMoves, applyMove, evaluate, order, maxDepth = 5, branchLimit = Infinity, budgetMs = 600,
}) {
  const deadline = performance.now() + budgetMs;
  const perspective = state.turn;

  function rank(position) {
    const moves = legalMoves(position);
    if (!order) return moves.slice(0, branchLimit);
    return moves.map(move => ({ move, score: order(position, move) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, branchLimit)
      .map(entry => entry.move);
  }

  function search(position, depth, alpha, beta, ply) {
    if (performance.now() >= deadline) throw DEADLINE;
    if (position.result) {
      const { winner } = position.result;
      return winner === null ? 0 : winner === perspective ? MATE - ply : ply - MATE;
    }
    if (depth === 0) return evaluate(position, perspective);

    const maximizing = position.turn === perspective;
    let best = maximizing ? -Infinity : Infinity;
    for (const move of rank(position)) {
      const child = applyMove(position, move, true);
      const value = search(child, depth - 1, alpha, beta, ply + 1);
      if (maximizing) {
        best = Math.max(best, value);
        alpha = Math.max(alpha, best);
      } else {
        best = Math.min(best, value);
        beta = Math.min(beta, best);
      }
      if (alpha >= beta) break;
    }
    return Number.isFinite(best) ? best : evaluate(position, perspective);
  }

  const choices = rank(state);
  if (choices.length <= 1) return choices[0] ?? null;
  let best = choices[0];

  try {
    for (let depth = 1; depth <= maxDepth; depth++) {
      let score = -Infinity;
      let bestAtDepth = best;
      for (const move of [best, ...choices.filter(choice => choice !== best)]) {
        const value = search(applyMove(state, move, true), depth - 1, score, Infinity, 1);
        if (value > score) {
          score = value;
          bestAtDepth = move;
        }
      }
      best = bestAtDepth;
      if (Math.abs(score) >= MATE - depth) break;
    }
  } catch (error) {
    if (error !== DEADLINE) throw error;
  }
  return best;
}
