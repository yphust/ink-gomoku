import { catalog, sideName, sideTone } from './game-catalog.mjs';

const LETTERS = 'ABCDEFGHIJKLMNO';
const ANIMALS = { rat: '鼠', cat: '猫', dog: '狗', wolf: '狼', leopard: '豹', tiger: '虎', lion: '狮', elephant: '象' };
const XIANGQI = [
  { king: '帅', advisor: '仕', elephant: '相', horse: '马', rook: '车', cannon: '炮', pawn: '兵' },
  { king: '将', advisor: '士', elephant: '象', horse: '马', rook: '车', cannon: '炮', pawn: '卒' },
];
const CHESS_PIECES = [
  { king: '♔', queen: '♕', rook: '♖', bishop: '♗', knight: '♘', pawn: '♙' },
  { king: '♚', queen: '♛', rook: '♜', bishop: '♝', knight: '♞', pawn: '♟' },
];
const CHESS_NAMES = { king: '王', queen: '后', rook: '车', bishop: '象', knight: '马', pawn: '兵' };

function make(tag, className, content) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (content !== undefined) element.textContent = content;
  return element;
}

function token(tone, text) {
  const piece = make('span', 'token tone-' + tone, text);
  piece.setAttribute('aria-hidden', 'true');
  return piece;
}

function coordinate(index, width) {
  return LETTERS[index % width] + (Math.floor(index / width) + 1);
}

function boardButton(kind, value, label, available) {
  const cell = make('button', 'game-cell');
  cell.type = 'button';
  cell.dataset[kind] = value;
  cell.dataset.key = kind + ':' + value;
  cell.setAttribute('aria-label', label);
  cell.setAttribute('aria-disabled', String(!available));
  cell.tabIndex = -1;
  return cell;
}

function restoreGridFocus(grid, key, focusWasOnBoard) {
  const current = key ? Array.from(grid.querySelectorAll('[data-key]')).find(node => node.dataset.key === key) : null;
  const fallback = grid.querySelector('button[aria-disabled="false"]') ?? grid.querySelector('button');
  const next = current ?? fallback;
  if (next) {
    next.tabIndex = 0;
    if (focusWasOnBoard) next.focus({ preventScroll: true });
  }
}

function renderSquareBoard(id, state, model, ui) {
  const [width, height] = catalog[id].size;
  const xiangqi = id === 'xiangqi';
  const chess = id === 'chess';
  const jungle = id === 'jungle';
  const grid = make('div', 'game-grid ' + id + '-grid');
  grid.style.setProperty('--cols', width);
  grid.style.setProperty('--rows', height);
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', catalog[id].title + '棋盘');

  if (xiangqi) {
    const lines = make('div', 'xiangqi-lines');
    lines.setAttribute('aria-hidden', 'true');
    const river = make('div', 'xiangqi-river');
    river.append(make('span', '', '楚河'), make('span', '', '汉界'));
    grid.append(lines, river);
  }

  const targets = new Set();
  const origins = new Set();
  if (ui.canPlay) {
    for (const move of ui.moves) {
      if (move.type === 'place') targets.add(move.cell);
      if (move.type === 'move') {
        origins.add(move.from);
        if (move.from === ui.selection) targets.add(move.to);
      }
    }
  }

  for (const [index, stone] of state.board.entries()) {
    const player = chess || xiangqi || jungle ? stone?.player : stone;
    const hasPiece = player !== null && player !== undefined;
    let name = '';
    if (hasPiece) {
      if (xiangqi) name = XIANGQI[player][stone.kind];
      else if (chess) name = CHESS_PIECES[player][stone.kind];
      else if (jungle) name = ANIMALS[stone.kind];
      else if (id === 'tic-tac-toe') name = player === 0 ? '×' : '○';
    }
    const terrain = jungle ? model.tileAt(index) : null;
    const terrainName = terrain === 'river' ? '河流'
      : terrain?.startsWith('trap') ? '陷阱' : terrain?.startsWith('den') ? '兽穴' : '';
    const target = targets.has(index);
    const selectable = origins.has(index);
    const rank = height - Math.floor(index / width);
    const file = LETTERS[index % width].toLowerCase();
    const square = chess ? file + rank : coordinate(index, width);
    const spokenPiece = chess && stone ? CHESS_NAMES[stone.kind] : name;
    const subtitle = hasPiece ? sideName(id, state, player) + (spokenPiece ? ' ' + spokenPiece : '') : terrainName || '空位';
    const cell = boardButton('cell', index, square + '，' + subtitle + (target ? '，可走' : ''), target || selectable);
    cell.classList.toggle('target', target);
    cell.classList.toggle('selected', index === ui.selection);
    cell.classList.toggle('move-origin', xiangqi && index === ui.last?.from);
    cell.classList.toggle('latest', index === (ui.last?.to ?? ui.last?.cell));
    cell.classList.toggle('winning', state.line?.includes(index) ?? false);

    if (terrain) cell.classList.add('terrain-' + terrain);
    if (chess) {
      const darkSquare = (Math.floor(index / width) + index % width) % 2 === 1;
      cell.classList.add(darkSquare ? 'chess-dark' : 'chess-light');
      if (index % width === 0) cell.append(make('span', 'chess-coordinate chess-rank', String(rank)));
      if (rank === 1) cell.append(make('span', 'chess-coordinate chess-file', file));
    }
    if (hasPiece) cell.append(token(sideTone(id, state, player), name));
    else if (terrainName === '兽穴' || terrainName === '陷阱') {
      cell.append(make('span', 'terrain-marker', terrainName === '兽穴' ? '穴' : '夹'));
    }
    grid.append(cell);
  }
  return grid;
}

function edgeKey(from, to) {
  return from + ':' + to;
}

function renderRace(state, ui) {
  const grid = make('div', 'race-grid');
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', '路标竞速棋盘');
  const open = new Set();
  const targets = new Set();
  for (const move of ui.moves) {
    if (move.type === 'wall') open.add(edgeKey(move.from, move.to));
    if (move.type === 'move') targets.add(move.to);
  }
  const occupied = new Set(state.walls);

  function addEdge(from, to, row, col, horizontal) {
    const key = edgeKey(from, to);
    const used = occupied.has(key);
    const available = ui.canPlay && ui.tool === 'wall' && open.has(key);
    const edge = boardButton('edge', key, coordinate(from, 8) + ' 和 ' + coordinate(to, 8) + (used ? '之间有墙' : '之间放墙'), available);
    edge.className = 'race-edge ' + (horizontal ? 'edge-horizontal' : 'edge-vertical');
    edge.classList.toggle('wall-in-place', used);
    edge.classList.toggle('legal-edge', available);
    if (available) edge.tabIndex = 0;
    edge.style.gridArea = row + ' / ' + col;
    grid.append(edge);
  }

  for (let index = 0; index < 64; index++) {
    const row = Math.floor(index / 8) * 2 + 1;
    const col = index % 8 * 2 + 1;
    const side = state.runners.indexOf(index);
    const marker = state.markers.includes(index);
    const target = ui.canPlay && ui.tool === 'move' && targets.has(index);
    const title = side >= 0 ? sideName('wall-race', state, side) + (state.marked[side] ? '，已取得路标' : '') : marker ? '路标' : '空位';
    const cell = boardButton('cell', index, coordinate(index, 8) + '，' + title + (target ? '，可走' : ''), target);
    cell.classList.add('race-cell');
    cell.classList.toggle('target', target);
    cell.classList.toggle('goal-row', row === 1 || row === 15);
    cell.classList.toggle('latest', index === ui.last?.to && ui.last.type === 'move');
    if (marker) {
      const markerIcon = make('span', 'race-marker');
      markerIcon.setAttribute('aria-hidden', 'true');
      cell.append(markerIcon);
    }
    if (side >= 0) cell.append(token(sideTone('wall-race', state, side), state.marked[side] ? '◆' : ''));
    cell.style.gridArea = row + ' / ' + col;
    grid.append(cell);

    if (col < 15) addEdge(index, index + 1, row, col + 1, false);
    if (row < 15) addEdge(index, index + 8, row + 1, col, true);
  }
  return grid;
}

export function renderBoard(root, id, state, model, ui) {
  const active = document.activeElement;
  const focused = root.contains(active);
  const grid = id === 'wall-race' ? renderRace(state, ui) : renderSquareBoard(id, state, model, ui);
  root.replaceChildren(grid);

  if (id === 'xiangqi' && ui.last?.type === 'move') {
    const [width, height] = catalog.xiangqi.size;
    const { from, to } = ui.last;
    const x = from % width;
    const y = Math.floor(from / width);
    const dx = to % width - x;
    const dy = Math.floor(to / width) - y;
    const distance = Math.hypot(dx, dy);
    const trace = make('span', 'xiangqi-move-trace');
    trace.setAttribute('aria-hidden', 'true');
    // Start just outside the origin ring and stop before the destination piece.
    const start = 0.13 / distance;
    trace.style.left = `${(x + 0.5 + dx * start) * 100 / width}%`;
    trace.style.top = `${(y + 0.5 + dy * start) * 100 / height}%`;
    trace.style.width = `${(distance - 0.57) * 100 / width}%`;
    trace.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
    grid.append(trace);

    const { player, kind } = state.board[to];
    const name = sideName(id, state, player) + XIANGQI[player][kind];
    const caption = make('p', 'xiangqi-last-move');
    caption.append(make('strong', '', '上一步'), make('span', '', `${name}从 ${coordinate(from, width)} 到 ${coordinate(to, width)}`));
    root.append(caption);
  }

  restoreGridFocus(grid, focused ? active.dataset.key : null, focused);
}
