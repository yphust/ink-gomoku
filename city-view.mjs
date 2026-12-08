import { sideName, sideTone } from './game-catalog.mjs';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function tilePosition(index) {
  if (index <= 6) return [index, 6];
  if (index <= 12) return [6, 12 - index];
  if (index <= 18) return [18 - index, 0];
  return [0, index - 18];
}

function tileDetails(tile, lot, state) {
  if (tile.type === 'lot') {
    if (!lot) return '售价 ' + tile.price + ' 元 · 基础租金 ' + tile.rent + ' 元';
    const owner = sideName('city', state, lot.owner);
    return owner + '持有 · ' + (lot.level ? '升级 ' + lot.level + ' 次' : '基础地段') + ' · 租金 ' + tile.rent * (lot.level + 1) + ' 元';
  }
  if (tile.type === 'fee') return '到站缴纳 ' + tile.amount + ' 元';
  if (tile.type === 'event') return '到站触发一条城市消息';
  if (tile.type === 'start') return '经过或到达起点，领取 140 元';
  return '到站休息，随后换手';
}

export function renderCity(root, state, model, ui) {
  const grid = element('div', 'city-board');
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', '城市大富翁棋盘，点击地块查看详情');
  const activeTile = ui.travel?.position ?? state.players[state.turn].position;
  const selected = ui.inspectedTile ?? activeTile;

  for (const [index, tile] of model.tiles.entries()) {
    const lot = state.lots[index];
    const [x, y] = tilePosition(index);
    const button = element('button', 'city-tile city-type-' + tile.type);
    button.type = 'button';
    button.dataset.key = 'city:' + index;
    button.dataset.cityCell = index;
    button.style.gridArea = (y + 1) + ' / ' + (x + 1);
    button.setAttribute('aria-pressed', String(index === selected));
    const residents = state.players.flatMap((player, seat) => {
      const position = ui.travel?.seat === seat ? ui.travel.position : player.position;
      return position === index && !player.bankrupt ? [seat] : [];
    });
    const visitors = residents.map(seat => sideName('city', state, seat)).join('、');
    button.setAttribute('aria-label', [tile.name, tileDetails(tile, lot, state), visitors && visitors + '在此'].filter(Boolean).join('，'));
    if (tile.type === 'lot') button.classList.add('city-tier-' + tile.tier);
    if (lot) button.classList.add('city-owned', 'city-tone-' + sideTone('city', state, lot.owner));
    if (index === activeTile) button.classList.add('city-active');
    button.append(element('span', 'city-tile-name', tile.name));

    let value = '';
    if (tile.type === 'lot') value = String(lot ? tile.rent * (lot.level + 1) : tile.price);
    else if (tile.type === 'start') value = '+140';
    else if (tile.type === 'fee') value = '−' + tile.amount;
    else if (tile.type === 'event') value = '消息';
    else value = '休息';
    button.append(element('small', 'city-tile-value', value));

    const pawns = element('span', 'city-pawns');
    pawns.setAttribute('aria-hidden', 'true');
    for (const seat of residents) {
      const pawn = element('span', 'city-pawn city-tone-' + sideTone('city', state, seat));
      pawn.classList.toggle('travelling-token', ui.travel?.seat === seat);
      pawns.append(pawn);
    }
    button.append(pawns);
    grid.append(button);
  }

  const summary = element('div', 'city-summary');
  const streets = element('div', 'city-map-lines');
  streets.setAttribute('aria-hidden', 'true');
  const info = element('div', 'city-tile-info');
  info.append(element('h2', '', model.tiles[selected].name));
  info.append(element('p', '', tileDetails(model.tiles[selected], state.lots[selected], state)));
  summary.append(streets, info);
  grid.append(summary);
  root.replaceChildren(grid);
}
