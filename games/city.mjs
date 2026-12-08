const START_BONUS = 140;
const ROUND_LIMIT = 20;
const MAX_BUILD_LEVEL = 2;

export const tiles = Object.freeze([
  { type: 'start', name: '城市广场' },
  { type: 'lot', name: '纸鸢巷', price: 100, rent: 18, tier: 0 },
  { type: 'lot', name: '青瓦街', price: 120, rent: 22, tier: 0 },
  { type: 'event', name: '城事驿站' },
  { type: 'fee', name: '街区养护', amount: 50 },
  { type: 'lot', name: '河埠市集', price: 140, rent: 28, tier: 0 },
  { type: 'lot', name: '竹影工坊', price: 120, rent: 24, tier: 0 },
  { type: 'lot', name: '灯笼里', price: 150, rent: 30, tier: 1 },
  { type: 'park', name: '柳岸公园' },
  { type: 'lot', name: '槐荫书坊', price: 160, rent: 34, tier: 1 },
  { type: 'event', name: '商讯站' },
  { type: 'lot', name: '云桥古街', price: 180, rent: 40, tier: 1 },
  { type: 'lot', name: '松风码头', price: 180, rent: 42, tier: 1 },
  { type: 'lot', name: '石阶茶社', price: 160, rent: 36, tier: 1 },
  { type: 'lot', name: '花港集市', price: 200, rent: 48, tier: 2 },
  { type: 'fee', name: '城桥通行', amount: 70 },
  { type: 'lot', name: '银杏书院', price: 180, rent: 44, tier: 1 },
  { type: 'event', name: '社区公示' },
  { type: 'lot', name: '星河剧场', price: 220, rent: 54, tier: 2 },
  { type: 'lot', name: '月湾花市', price: 200, rent: 48, tier: 2 },
  { type: 'park', name: '白鹭湿地' },
  { type: 'lot', name: '潮汐工坊', price: 220, rent: 58, tier: 2 },
  { type: 'lot', name: '临江艺廊', price: 240, rent: 64, tier: 2 },
  { type: 'lot', name: '云顶街区', price: 240, rent: 68, tier: 2 },
].map(tile => Object.freeze(tile)));

const events = [
  { name: '市集补助', amount: 80 },
  { name: '雨棚修缮', amount: -60 },
  { name: '节庆分红', amount: 110 },
  { name: '街灯换新', amount: -90 },
];

export function createGame({ players = 2 } = {}) {
  if (!Number.isInteger(players) || players < 2 || players > 4) {
    throw new RangeError('请选择 2 至 4 位玩家。');
  }
  return {
    players: Array.from({ length: players }, () => ({ cash: 900, position: 0, bankrupt: false })),
    colors: Array.from({ length: players }, (_, seat) => seat),
    lots: Array(tiles.length).fill(null),
    turn: 0,
    result: null,
    phase: 'roll',
    die: null,
    round: 1,
    notice: '从城市广场出发。',
    eventIndex: 0,
  };
}

function buildCost(tile) {
  return tile.price / 2;
}

function rentFor(tile, lot) {
  return tile.rent * (lot.level + 1);
}

function propertyOffer(state) {
  const { cash, position } = state.players[state.turn];
  const tile = tiles[position];
  const lot = state.lots[position];
  if (tile.type !== 'lot') return null;
  if (!lot && cash >= tile.price) return { type: 'buy', cost: tile.price };
  if (lot?.owner === state.turn && lot.level < MAX_BUILD_LEVEL && cash >= buildCost(tile)) {
    return { type: 'build', cost: buildCost(tile) };
  }
  return null;
}

export function legalMoves(state) {
  if (state.result) return [];
  if (state.phase === 'roll') return [{ type: 'roll' }];
  const offer = propertyOffer(state);
  return offer ? [offer, { type: 'skip' }] : [{ type: 'skip' }];
}

export function movementPath(state, action) {
  if (action.type !== 'roll') return [];
  const start = state.players[state.turn].position;
  return Array.from({ length: action.value }, (_, index) => (start + index + 1) % tiles.length);
}

export function netWorth(state, seat) {
  return state.lots.reduce((worth, lot, index) => {
    if (lot?.owner !== seat) return worth;
    const tile = tiles[index];
    return worth + tile.price + lot.level * buildCost(tile);
  }, state.players[seat].cash);
}

function charge(state, amount, reason, creditor) {
  const player = state.players[state.turn];
  const paid = Math.min(player.cash, amount);
  player.cash -= paid;
  if (creditor !== undefined) {
    state.players[creditor].cash += paid;
    state.notice += `向第 ${creditor + 1} 席支付租金 ${paid}。`;
  } else {
    state.notice += `${reason}支出 ${paid}。`;
  }
  if (paid < amount) {
    player.bankrupt = true;
    state.lots = state.lots.map(lot => lot?.owner === state.turn ? null : lot);
    state.notice += `欠款 ${amount - paid}，已破产。`;
  }
}

function finishTurn(state) {
  state.phase = 'roll';
  const seats = state.players.flatMap((player, seat) => player.bankrupt ? [] : [seat]);
  if (seats.length === 1) {
    state.result = { winner: seats[0], reason: '其余玩家均已破产。' };
    return state;
  }
  const next = seats.find(seat => seat > state.turn);
  if (next !== undefined) {
    state.turn = next;
    return state;
  }
  if (state.round < ROUND_LIMIT) {
    state.round++;
    state.turn = seats[0];
    return state;
  }
  const ranking = seats.map(seat => ({ seat, worth: netWorth(state, seat) }))
    .sort((left, right) => right.worth - left.worth);
  const tied = ranking[0].worth === ranking[1].worth;
  state.result = tied
    ? { winner: null, reason: '20 轮结束，最高净资产并列。' }
    : { winner: ranking[0].seat, reason: '20 轮结束，净资产最高。' };
  return state;
}

function land(state, die) {
  const player = state.players[state.turn];
  const destination = player.position + die;
  player.position = destination % tiles.length;
  state.die = die;
  const tile = tiles[player.position];
  const lot = state.lots[player.position];
  state.notice = `抵达${tile.name}。`;

  if (destination >= tiles.length) {
    player.cash += START_BONUS;
    state.notice += `领取起点补给 ${START_BONUS}。`;
  }
  if (lot && lot.owner !== state.turn) {
    charge(state, rentFor(tile, lot), '租金', lot.owner);
  } else if (tile.type === 'fee') {
    charge(state, tile.amount, '通行和养护', undefined);
  } else if (tile.type === 'event') {
    const event = events[state.eventIndex];
    state.eventIndex = (state.eventIndex + 1) % events.length;
    if (event.amount < 0) {
      charge(state, -event.amount, event.name, undefined);
    } else {
      player.cash += event.amount;
      state.notice += `${event.name}入账 ${event.amount}。`;
    }
  }

  if (!propertyOffer(state)) return finishTurn(state);
  state.phase = 'decision';
  return state;
}

export function applyMove(state, action, _trusted = false) {
  if (state.result || !action) return null;
  if (state.phase === 'roll') {
    if (action.type !== 'roll' || !Number.isInteger(action.value) || action.value < 1 || action.value > 6) return null;
  } else if (!legalMoves(state).some(move => move.type === action.type && move.cost === action.cost)) {
    return null;
  }

  const next = {
    ...state,
    players: state.players.map(player => ({ ...player })),
    colors: [...state.colors],
    lots: state.lots.map(lot => lot && { ...lot }),
  };
  if (action.type === 'roll') return land(next, action.value);

  const player = next.players[next.turn];
  if (action.type === 'buy') {
    player.cash -= action.cost;
    next.lots[player.position] = { owner: next.turn, level: 0 };
    next.notice += `以 ${action.cost} 购入地块。`;
  } else if (action.type === 'build') {
    player.cash -= action.cost;
    const lot = next.lots[player.position];
    lot.level++;
    next.notice += `花费 ${action.cost}，建至 ${lot.level} 级。`;
  } else {
    next.notice += '跳过本次交易。';
  }
  return finishTurn(next);
}

function cashReserve(state, position) {
  let upcomingPayment = 0;
  for (let die = 1; die <= 6; die++) {
    const destination = position + die;
    const index = destination % tiles.length;
    const tile = tiles[index];
    const lot = state.lots[index];
    let payment = tile.amount ?? 0;
    if (lot && lot.owner !== state.turn) payment = rentFor(tile, lot);
    if (destination >= tiles.length) payment -= START_BONUS;
    upcomingPayment = Math.max(upcomingPayment, payment);
  }
  return 60 + upcomingPayment;
}

export function chooseMove(state, _budgetMs = 600) {
  const moves = legalMoves(state);
  if (moves.length < 2) return moves[0] ?? null;

  const [offer, skip] = moves;
  const { cash, position } = state.players[state.turn];
  if (cash - offer.cost < cashReserve(state, position)) return skip;

  let expectedVisits = 0;
  for (const [seat, rival] of state.players.entries()) {
    if (seat === state.turn || rival.bankrupt) continue;
    const turnsLeft = ROUND_LIMIT - state.round + Number(seat > state.turn);
    if (turnsLeft <= 0) continue;
    const distance = (position - rival.position + tiles.length) % tiles.length;
    if (distance >= 1 && distance <= 6) expectedVisits += 1 / 6;
    // Approximate later landings by spreading each roll across the track.
    expectedVisits += (turnsLeft - 1) / tiles.length;
  }
  // Land and construction retain their purchase value, but tie up cash.
  const expectedIncome = expectedVisits * tiles[position].rent;
  return expectedIncome >= offer.cost * 0.12 ? offer : skip;
}
