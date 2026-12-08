const GRID = 14;
const COLORS = ['红方', '蓝方', '绿方', '黄方'];
const PLANE = '✈︎';

function make(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function ringPosition(index) {
  if (index < 14) return [index, 0];
  if (index < 27) return [13, index - 13];
  if (index < 40) return [39 - index, 13];
  return [0, 52 - index];
}

function rotate([x, y], color) {
  for (let turn = 0; turn < color; turn++) [x, y] = [GRID - 1 - y, x];
  return [x, y];
}

function place(element, [x, y], span = 1) {
  element.style.gridColumn = (x + 1) + ' / span ' + span;
  element.style.gridRow = (y + 1) + ' / span ' + span;
}

function slot(key, label, occupants, seat, enabled, active, travel) {
  const button = make('button', 'flight-slot');
  button.type = 'button';
  button.dataset.key = key;
  const movable = occupants.find(plane => plane.seat === seat && enabled.has(plane.plane));
  if (movable) button.dataset.plane = movable.plane;
  button.setAttribute('aria-disabled', String(!movable));
  button.setAttribute('aria-label', label + (occupants.length ? '，' + COLORS[occupants[0].color] + occupants.length + ' 架飞机' : '，空位') + (movable ? '，可移动' : ''));
  button.tabIndex = movable ? 0 : -1;

  if (occupants.length) {
    const moving = occupants.find(item => travel?.seat === item.seat && travel.plane === item.plane);
    const plane = make('span', 'aircraft flight-color-' + (moving ?? occupants[0]).color, PLANE);
    plane.classList.toggle('travelling-token', !!moving);
    plane.setAttribute('aria-hidden', 'true');
    button.append(plane);
    if (occupants.length > 1) button.append(make('small', 'plane-stack', String(occupants.length)));
    button.classList.toggle('flight-latest', occupants.some(item => active?.seat === item.seat && active?.plane === item.plane));
  }
  return button;
}

function addRoute(chart, model, color) {
  const start = ringPosition(model.outerIndex(color, 16));
  const finish = ringPosition(model.outerIndex(color, 28));
  const dx = finish[0] - start[0];
  const dy = finish[1] - start[1];
  const line = make('div', 'flight-route flight-color-' + color);
  line.style.left = (start[0] + 0.5) * 100 / GRID + '%';
  line.style.top = (start[1] + 0.5) * 100 / GRID + '%';
  line.style.width = Math.hypot(dx, dy) * 100 / GRID + '%';
  line.style.rotate = Math.atan2(dy, dx) + 'rad';
  line.setAttribute('aria-hidden', 'true');
  chart.append(line);
}

export function renderFlight(root, state, model, ui) {
  const enabled = new Set(ui.canPlay ? ui.moves.filter(move => move.type === 'move').map(move => move.plane) : []);
  const chart = make('div', 'flight-chart');
  chart.setAttribute('role', 'group');
  chart.setAttribute('aria-label', '飞行棋棋盘');
  const occupied = new Map();
  const lastMove = state.last?.type === 'move' ? state.last : null;
  const travel = ui.travel;
  const planesBySeat = travel ? state.planes.map((planes, seat) => seat === travel.seat
    ? planes.map((progress, plane) => plane === travel.plane ? travel.position : progress) : planes) : state.planes;

  for (const [seat, planes] of planesBySeat.entries()) {
    const color = state.colors[seat];
    for (const [plane, progress] of planes.entries()) {
      if (progress < 0) continue;
      const key = progress < 52 ? 'ring:' + model.outerIndex(color, progress) : 'lane:' + color + ':' + progress;
      if (!occupied.has(key)) occupied.set(key, []);
      occupied.get(key).push({ seat, color, plane });
    }
  }

  for (const color of state.colors) addRoute(chart, model, color);

  for (let index = 0; index < 52; index++) {
    const color = index % 4;
    const distance = (index - color * 13 + 52) % 52;
    const type = distance === 0 ? '起飞格' : distance === 16 ? '飞行入口' : distance === 28 ? '飞行落点' : '航线格';
    const key = 'ring:' + index;
    const button = slot(key, COLORS[color] + type + ' ' + (index + 1), occupied.get(key) ?? [], state.turn, enabled, lastMove, travel);
    button.classList.add('flight-ring', 'flight-color-' + color);
    if (distance === 16) button.classList.add('flight-entry');
    if (distance === 28) button.classList.add('flight-exit');
    if (distance === 0) button.classList.add('flight-start');
    place(button, ringPosition(index));
    chart.append(button);
  }

  for (const [seat, color] of state.colors.entries()) {
    for (let progress = 52; progress <= 57; progress++) {
      const key = 'lane:' + color + ':' + progress;
      const button = slot(key, COLORS[color] + (progress === 57 ? '终点' : '进场航道第 ' + (progress - 51) + ' 格'), occupied.get(key) ?? [], state.turn, enabled, lastMove, travel);
      button.classList.add('flight-lane', 'flight-color-' + color);
      if (progress === 57) button.classList.add('flight-finish');
      place(button, rotate([progress - 51, 1], color));
      chart.append(button);
    }

    const airport = make('div', 'airport flight-color-' + color);
    const bounds = [rotate([2, 3], color), rotate([5, 6], color)];
    place(airport, [Math.min(bounds[0][0], bounds[1][0]), Math.min(bounds[0][1], bounds[1][1])], 4);
    airport.append(make('span', 'airport-name', COLORS[color] + '机场'));
    const parking = make('div', 'airport-parking');
    for (const [plane, progress] of planesBySeat[seat].entries()) {
      const parked = progress === -1 ? [{ seat, color, plane }] : [];
      const button = slot('base:' + color + ':' + plane, COLORS[color] + '机位 ' + (plane + 1), parked, state.turn, enabled, lastMove);
      parking.append(button);
    }
    airport.append(parking);
    chart.append(airport);
  }

  root.replaceChildren(chart);
}
