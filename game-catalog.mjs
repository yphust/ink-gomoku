export const catalog = {
  chess: {
    title: '国际象棋', size: [8, 8], sides: ['白方', '黑方'], budgetMs: 950,
    rules: '白方先手。支持王车易位、吃过路兵和兵的四种升变。将死获胜，逼和、子力不足、三次重复或连续 50 回合无兵移动且无吃子判和。',
  },
  city: {
    title: '城市大富翁', sides: ['红方', '蓝方', '绿方', '黄方'],
    rules: '掷骰绕城，买地收租，停在自家地产时可升级。到达或经过起点领取 140 元，付不起费用即破产。最后一位未破产者获胜，或在第 20 轮后按总资产判定。',
  },
  reversi: {
    title: '黑白棋', size: [8, 8], sides: ['黑棋', '白棋'],
    rules: '黑棋先手。夹住的对手棋子会被翻色。单方无棋可走时跳过，双方均无合法落点时比较棋子数量。',
  },
  'tic-tac-toe': {
    title: '井字棋', size: [3, 3], sides: ['X 方', 'O 方'],
    rules: 'X 先手。横、竖或斜方向连成三个相同符号即胜，满盘没有三连则为平局。',
  },
  jungle: {
    title: '斗兽棋', size: [7, 9], sides: ['红方', '蓝方'],
    rules: '进入对方兽穴、吃光对手或使对手无合法着法即胜。鼠可下水并在陆上吃象，狮虎可跳过没有老鼠的河。对手的陷阱会削弱棋子。同一局面重复三次判和。',
  },
  xiangqi: {
    title: '中国象棋', size: [9, 10], sides: ['红方', '黑方'],
    rules: '红方先手。将死或困毙判负，单方长将判负，其他三次重复判和。连续 60 回合无吃子判和。',
    budgetMs: 900,
  },
  'wall-race': {
    title: '步步为营', size: [8, 8], sides: ['红方', '蓝方'],
    rules: '每人有七段墙，每回合走一格或封住一条格边。先取得一个路标，再到对岸获胜。放墙后仍须保留双方通往路标或终点的路线。三次重复判和。',
  },
  flight: {
    title: '飞行棋', sides: ['红方', '蓝方', '绿方', '黄方'],
    rules: '掷六点起飞或前进，并再掷一次。落在本色格可跳格，落在飞行点可飞越。碰到对手时将其撞回机场。越过终点会反弹，先让四架飞机全部到达终点者胜。',
  },
};

export function loadGame(id) {
  if (!Object.hasOwn(catalog, id)) throw new Error('Unknown game');
  const version = id === 'flight' || id === 'city' ? '?v=dice-motion' : '';
  return import(new URL('./games/' + id + '.mjs' + version, import.meta.url));
}

export function sideName(id, state, player) {
  return catalog[id].sides[state.colors?.[player] ?? player];
}

export function sideTone(id, state, player) {
  if (state.colors) return ['red', 'blue', 'green', 'gold'][state.colors[player]];
  return {
    chess: ['ivory', 'ink'],
    reversi: ['ink', 'ivory'],
    'tic-tac-toe': ['clay', 'pine'],
    xiangqi: ['red', 'ink'],
    jungle: ['red', 'blue'],
    'wall-race': ['red', 'blue'],
  }[id][player];
}
