import { searchBestMove } from './search.mjs';

const SIZE = 8;
const CELLS = SIZE * SIZE;
const GOALS = [0, CELLS - SIZE];
const EDGES = [];
const EDGE_IDS = new Map();
const NEIGHBORS = Array.from({ length: CELLS }, () => []);

function edgeKey(from, to) {
  return `${Math.min(from, to)}:${Math.max(from, to)}`;
}

for (let from = 0; from < CELLS; from++) {
  for (const to of [from % SIZE < SIZE - 1 ? from + 1 : CELLS, from + SIZE]) {
    if (to >= CELLS) continue;
    const edge = EDGES.length;
    const key = edgeKey(from, to);
    EDGES.push({ from, to, key });
    EDGE_IDS.set(key, edge);
    NEIGHBORS[from].push({ to, edge });
    NEIGHBORS[to].push({ to: from, edge });
  }
}

function positionKey({ turn, runners, fences, walls, markers, marked }) {
  return `${turn}/${runners}/${fences}/${walls}/${markers}/${marked}`;
}

export function createGame() {
  const state = { runners: [59, 4], walls: [], markers: [27, 36], marked: [false, false], fences: [7, 7], turn: 0, result: null };
  return { ...state, repetitions: { [positionKey(state)]: 1 } };
}

function blockedEdges(walls) {
  const blocked = new Uint8Array(EDGES.length);
  for (const key of walls) blocked[EDGE_IDS.get(key)] = 1;
  return blocked;
}

function distancesFrom(from, blocked) {
  const distance = new Int8Array(CELLS).fill(-1);
  const queue = new Uint8Array(CELLS);
  queue[0] = from;
  distance[from] = 0;
  let head = 0;
  let length = 1;
  while (head < length) {
    const current = queue[head++];
    for (const { to, edge } of NEIGHBORS[current]) {
      if (blocked[edge] || distance[to] !== -1) continue;
      distance[to] = distance[current] + 1;
      queue[length++] = to;
    }
  }
  return distance;
}

function goalDistance(distance, player) {
  let shortest = Infinity;
  const goal = GOALS[player];
  for (let i = goal; i < goal + SIZE; i++) {
    if (distance[i] >= 0) shortest = Math.min(shortest, distance[i]);
  }
  return shortest;
}

function routeLengths(state, blocked, requireEachMarker = false) {
  const markers = state.markers.map(marker => distancesFrom(marker, blocked));
  return state.runners.map((runner, player) => {
    if (state.marked[player]) return goalDistance(distancesFrom(runner, blocked), player);
    let shortest = Infinity;
    for (const distance of markers) {
      const approach = distance[runner];
      const finish = goalDistance(distance, player);
      if (approach >= 0 && Number.isFinite(finish)) shortest = Math.min(shortest, approach + finish);
      else if (requireEachMarker) return Infinity;
    }
    return shortest;
  });
}

function pathsAfterWall(state, blocked, edge) {
  blocked[edge] = 1;
  const paths = routeLengths(state, blocked, true);
  blocked[edge] = 0;
  return paths;
}

function stepOptions(state, blocked, player) {
  const from = state.runners[player];
  const other = state.runners[1 - player];
  return NEIGHBORS[from].filter(({ to, edge }) => to !== other && !blocked[edge]);
}

function winsAt(state, player, cell) {
  return state.marked[player] && cell >= GOALS[player] && cell < GOALS[player] + SIZE;
}

function winningStep(state, blocked, player) {
  if (!state.marked[player]) return undefined;
  return stepOptions(state, blocked, player).find(({ to }) => winsAt(state, player, to));
}

function availableMoves(state, blocked, scoreWall) {
  const mover = state.turn;
  const from = state.runners[mover];
  const moves = stepOptions(state, blocked, mover).map(({ to }) => ({ type: 'move', from, to }));
  if (state.fences[mover] > 0) {
    for (const [edge, { from: first, to }] of EDGES.entries()) {
      if (blocked[edge]) continue;
      const paths = pathsAfterWall(state, blocked, edge);
      if (!paths.every(Number.isFinite)) continue;
      const move = { type: 'wall', from: first, to };
      moves.push(move);
      scoreWall?.(move, paths, edge);
    }
  }
  return moves.length ? moves : [{ type: 'pass' }];
}

function canAct(state, blocked, player) {
  return stepOptions(state, blocked, player).length > 0 || (state.fences[player] > 0 &&
    EDGES.some((_, edge) => !blocked[edge] && pathsAfterWall(state, blocked, edge).every(Number.isFinite)));
}

export function legalMoves(state) {
  return state.result ? [] : availableMoves(state, blockedEdges(state.walls));
}

function advanceRunner(state, to) {
  const mover = state.turn;
  const runners = state.runners.slice();
  runners[mover] = to;
  if (!state.marked[mover] && state.markers.includes(to)) {
    const marked = state.marked.slice();
    marked[mover] = true;
    return { ...state, runners, marked, markers: state.markers.filter(marker => marker !== to) };
  }
  return { ...state, runners };
}

export function applyMove(state, move, trusted = false) {
  if (state.result || !move) return null;
  const mover = state.turn;
  const blocked = blockedEdges(state.walls);
  let next;
  if (move.type === 'move') {
    if (!trusted && (move.from !== state.runners[mover] || !stepOptions(state, blocked, mover).some(({ to }) => to === move.to))) return null;
    next = advanceRunner(state, move.to);
    if (winsAt(next, mover, move.to)) next.result = { winner: mover, reason: '取得标记并抵达终点' };
  } else if (move.type === 'wall') {
    if (!Number.isInteger(move.from) || !Number.isInteger(move.to)) return null;
    const edge = EDGE_IDS.get(edgeKey(move.from, move.to));
    if (edge === undefined) return null;
    if (!trusted && (blocked[edge] || state.fences[mover] <= 0 || !pathsAfterWall(state, blocked, edge).every(Number.isFinite))) return null;
    const fences = state.fences.slice();
    fences[mover]--;
    blocked[edge] = 1;
    const walls = [...state.walls, EDGES[edge].key].sort();
    next = { ...state, fences, walls };
  } else if (move.type === 'pass') {
    if (!trusted && canAct(state, blocked, mover)) return null;
    next = { ...state };
  } else {
    return null;
  }

  next.turn = 1 - mover;
  if (next.result) return next;
  if (!canAct(next, blocked, next.turn) && !canAct(next, blocked, mover)) {
    next.result = { winner: null, reason: '双方都无行动可选' };
    return next;
  }
  const key = positionKey(next);
  const count = (state.repetitions?.[key] ?? 0) + 1;
  next.repetitions = { ...state.repetitions, [key]: count };
  if (count === 3) next.result = { winner: null, reason: '同一局面出现三次' };
  return next;
}

function raceScore(state, paths, player) {
  const other = 1 - player;
  const ownPath = Number.isFinite(paths[player]) ? paths[player] : CELLS * 2;
  const opposingPath = Number.isFinite(paths[other]) ? paths[other] : CELLS * 2;
  return 8 * (opposingPath - ownPath) + 4 * (state.fences[player] - state.fences[other]) +
    3 * (Number(state.marked[player]) - Number(state.marked[other]));
}

function evaluate(state, player) {
  const blocked = blockedEdges(state.walls);
  const threat = winningStep(state, blocked, state.turn) ? 250 * (state.turn === player ? 1 : -1) : 0;
  return threat + raceScore(state, routeLengths(state, blocked), player);
}

export function chooseMove(state, budgetMs = 600) {
  if (state.result) return null;
  const started = performance.now();
  const win = winningStep(state, blockedEdges(state.walls), state.turn);
  if (win) return { type: 'move', from: state.runners[state.turn], to: win.to };

  const scores = new WeakMap();
  function orderedMoves(position) {
    if (position.result) return [];
    const mover = position.turn;
    const other = 1 - mover;
    const blocked = blockedEdges(position.walls);
    const threat = winningStep(position, blocked, other);
    const moves = availableMoves(position, blocked, (wall, paths, edge) => {
      const exposed = threat && threat.edge !== edge;
      scores.set(wall, raceScore(position, paths, mover) - (exposed ? 1_000 : 0) - 4);
    });
    for (const move of moves) {
      if (move.type !== 'move') continue;
      const after = advanceRunner(position, move.to);
      const exposed = winningStep(after, blocked, other);
      const score = winsAt(after, mover, move.to) ? 10_000 : raceScore(after, routeLengths(after, blocked), mover) - (exposed ? 1_000 : 0);
      scores.set(move, score);
    }
    return moves;
  }

  return searchBestMove(state, {
    legalMoves: orderedMoves, applyMove, evaluate, order: (_, move) => scores.get(move) ?? 0,
    maxDepth: 5, branchLimit: 10, budgetMs: Math.max(0, budgetMs - (performance.now() - started)),
  });
}
