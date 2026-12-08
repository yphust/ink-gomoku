const BASE = -1;
const OUTER_SIZE = 52;
const FINISH = 57;
const FLIGHT_ENTRANCE = 16;
const FLIGHT_LENGTH = 12;
const JUMP_LENGTH = 4;

export function createGame({ players = 2 } = {}) {
  const colors = players === 2 ? [0, 2] : [0, 1, 2, 3].slice(0, players);
  return {
    colors,
    planes: colors.map(() => Array(4).fill(BASE)),
    turn: 0,
    phase: 'roll',
    die: null,
    result: null,
    last: null,
  };
}

export function outerIndex(color, progress) {
  if (progress < 0 || progress >= OUTER_SIZE) return null;
  return (color * 13 + progress) % OUTER_SIZE;
}

function canMove(progress, die) {
  return progress === BASE ? die === 6 : progress < FINISH;
}

function reflectedProgress(progress) {
  return progress > FINISH ? 2 * FINISH - progress : progress;
}

export function legalMoves(state) {
  if (state.result) return [];
  if (state.phase === 'roll') return [{ type: 'roll' }];
  return state.planes[state.turn].flatMap((progress, plane) => (
    canMove(progress, state.die) ? [{ type: 'move', plane }] : []
  ));
}

function landings(from, die) {
  if (from === BASE) return [0];
  const landing = reflectedProgress(from + die);
  const path = [landing];
  if (landing === FLIGHT_ENTRANCE) {
    path.push(landing + FLIGHT_LENGTH);
  } else if (landing % JUMP_LENGTH === 0 && landing + JUMP_LENGTH < OUTER_SIZE) {
    const jump = landing + JUMP_LENGTH;
    path.push(jump);
    if (jump === FLIGHT_ENTRANCE) path.push(jump + FLIGHT_LENGTH);
  }
  return path;
}

export function movementPath(state, action, next) {
  if (action.type !== 'move') return [];
  const { from, path } = next.last;
  if (from === BASE) return path;
  const steps = Array.from({ length: state.die }, (_, index) => reflectedProgress(from + index + 1));
  return [...steps, ...path.slice(1)];
}

function nextTurn(state) {
  return (state.turn + 1) % state.planes.length;
}

export function applyMove(state, action, trusted = false) {
  if (state.result) return null;
  const seat = state.turn;
  if (state.phase === 'roll') {
    if (action?.type !== 'roll' || !Number.isInteger(action.value) || action.value < 1 || action.value > 6) {
      return null;
    }
    const die = action.value;
    const passed = state.planes[seat].every((progress) => !canMove(progress, die));
    return {
      ...state,
      die,
      turn: passed && die !== 6 ? nextTurn(state) : seat,
      phase: passed ? 'roll' : 'move',
      last: { type: 'roll', seat, value: die, passed },
    };
  }

  if (action?.type !== 'move' || (!trusted && !Number.isInteger(action.plane))) return null;
  const { plane } = action;
  const from = state.planes[seat][plane];
  if (!canMove(from, state.die)) return null;

  const path = landings(from, state.die);
  const cells = new Set(path.filter((progress) => progress < OUTER_SIZE)
    .map((progress) => outerIndex(state.colors[seat], progress)));
  const planes = state.planes.map((row) => [...row]);
  const captures = [];
  for (const [opponent, row] of planes.entries()) {
    if (opponent === seat) continue;
    for (const [enemyPlane, progress] of row.entries()) {
      if (!cells.has(outerIndex(state.colors[opponent], progress))) continue;
      row[enemyPlane] = BASE;
      captures.push({ seat: opponent, plane: enemyPlane });
    }
  }
  planes[seat][plane] = path.at(-1);

  const won = planes[seat].every((progress) => progress === FINISH);
  return {
    ...state,
    planes,
    turn: won || state.die === 6 ? seat : nextTurn(state),
    phase: 'roll',
    result: won ? { winner: seat, reason: '四架飞机全部到达终点' } : null,
    last: { type: 'move', seat, plane, from, path, captures },
  };
}

function countThreats(state, seat, progress) {
  const target = outerIndex(state.colors[seat], progress);
  if (target === null) return 0;
  let threats = 0;
  for (const [opponent, row] of state.planes.entries()) {
    if (opponent === seat) continue;
    const color = state.colors[opponent];
    for (let die = 1; die <= 6; die++) {
      if (row.some((from) => canMove(from, die) && landings(from, die).some((step) => outerIndex(color, step) === target))) {
        threats++;
      }
    }
  }
  return threats;
}

export function chooseMove(state, budgetMs = 600) {
  const moves = legalMoves(state);
  if (moves.length <= 1) return moves[0] ?? null;

  const deadline = performance.now() + budgetMs;
  let best = moves[0];
  let safest = best;
  let bestScore = -Infinity;
  let safestScore = -Infinity;
  for (const action of moves) {
    const next = applyMove(state, action, true);
    if (next.result) return action;
    const { from, path, captures } = next.last;
    const to = path.at(-1);
    let score = to - from + captures.length * 28;
    if (to === FINISH) score += 100;
    if (from === BASE) score += 10;
    if (score > bestScore) {
      best = action;
      bestScore = score;
    }
    if (performance.now() < deadline) {
      const tacticalScore = score - countThreats(next, state.turn, to) * 3;
      if (tacticalScore > safestScore) {
        safest = action;
        safestScore = tacticalScore;
      }
    }
  }
  return performance.now() < deadline ? safest : best;
}
