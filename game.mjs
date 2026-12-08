import { BLACK, SIZE, WHITE, createGame, play } from './rules.mjs';

const board = document.querySelector('#board');
const columns = document.querySelector('#columns');
const rows = document.querySelector('#rows');
const modes = document.querySelectorAll('[data-mode]');
const moveCount = document.querySelector('#move-count');
const statusTitle = document.querySelector('#status-title');
const statusDetail = document.querySelector('#status-detail');
const blackPlayer = document.querySelector('#black-player');
const whitePlayer = document.querySelector('#white-player');
const blackName = document.querySelector('#black-name');
const whiteName = document.querySelector('#white-name');
const letters = 'ABCDEFGHIJKLMNO';
const center = Math.floor(SIZE / 2);
const centerIndex = center * SIZE + center;
const stars = new Set([3 * SIZE + 3, 3 * SIZE + 11, centerIndex, 11 * SIZE + 3, 11 * SIZE + 11]);
const cells = [];

let mode = 'ai';
let game = createGame();
let focusIndex = centerIndex;
let pendingWorker = null;
let engineFailed = false;

for (let y = 0; y < SIZE; y++) {
  const row = document.createElement('div');
  row.className = 'board-row';
  row.setAttribute('role', 'row');
  const number = document.createElement('span');
  number.textContent = y + 1;
  rows.append(number);

  for (let x = 0; x < SIZE; x++) {
    if (y === 0) {
      const letter = document.createElement('span');
      letter.textContent = letters[x];
      columns.append(letter);
    }

    const index = y * SIZE + x;
    const cell = document.createElement('button');
    const piece = document.createElement('span');
    cell.type = 'button';
    cell.className = stars.has(index) ? 'cell star' : 'cell';
    cell.dataset.index = index;
    cell.setAttribute('role', 'gridcell');
    piece.className = 'piece';
    piece.setAttribute('aria-hidden', 'true');
    cell.append(piece);
    row.append(cell);
    cells.push({ cell, piece, coordinate: `${letters[x]}${y + 1}` });
  }
  board.append(row);
}

function setStatus(title, detail) {
  if (statusTitle.textContent !== title) statusTitle.textContent = title;
  if (statusDetail.textContent !== detail) statusDetail.textContent = detail;
}

function render() {
  const humanCanPlay = game.result === null && (mode === 'local' || game.turn === BLACK);
  const winners = new Set(game.line);
  board.dataset.turn = game.turn === BLACK ? 'black' : 'white';
  for (let index = 0; index < cells.length; index++) {
    const { cell, piece, coordinate } = cells[index];
    const stone = game.board[index];
    piece.classList.toggle('black', stone === BLACK);
    piece.classList.toggle('white', stone === WHITE);
    piece.classList.toggle('last', index === game.last);
    piece.classList.toggle('winner', winners.has(index));
    const label = stone === BLACK ? '黑棋' : stone === WHITE ? '白棋' : '空位';
    const latest = index === game.last ? '，最近落子' : '';
    cell.setAttribute('aria-label', `${coordinate}，${label}${latest}`);
    cell.setAttribute('aria-disabled', String(!humanCanPlay || stone !== 0));
    cell.tabIndex = index === focusIndex ? 0 : -1;
  }

  for (const button of modes) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  moveCount.textContent = `${game.count} 手`;
  blackName.textContent = mode === 'ai' ? '你' : '玩家一';
  whiteName.textContent = mode === 'ai' ? '电脑' : '玩家二';
  blackPlayer.classList.toggle('active', game.result === BLACK || (game.result === null && game.turn === BLACK));
  whitePlayer.classList.toggle('active', game.result === WHITE || (game.result === null && game.turn === WHITE));

  if (game.result === 'draw') setStatus('本局平局', '棋盘已满。');
  else if (game.result === BLACK) setStatus(mode === 'ai' ? '你赢了' : '黑棋获胜', '黑棋连成五子。');
  else if (game.result === WHITE) setStatus(mode === 'ai' ? '电脑获胜' : '白棋获胜', '白棋连成五子。');
  else if (engineFailed) setStatus('电脑暂时无法落子', '请重新开局，或切换到同屏双人。');
  else if (mode === 'ai' && game.turn === WHITE) setStatus('电脑思考中…', '轮到白棋落子。');
  else if (mode === 'ai') setStatus('轮到你了', '点击棋盘上的交叉点落子。');
  else setStatus(game.turn === BLACK ? '轮到黑棋' : '轮到白棋', '点击棋盘上的交叉点落子。');
}

function stopWorker() {
  pendingWorker?.terminate();
  pendingWorker = null;
}

function requestComputerMove() {
  try {
    const worker = new Worker(new URL('./ai-worker.mjs', import.meta.url), { type: 'module' });
    pendingWorker = worker;
    worker.onmessage = ({ data: index }) => {
      if (pendingWorker !== worker) return;
      stopWorker();
      engineFailed = !play(game, index);
      render();
    };
    worker.onerror = () => {
      if (pendingWorker !== worker) return;
      stopWorker();
      engineFailed = true;
      render();
    };
    worker.postMessage({ board: game.board, color: WHITE });
  } catch {
    stopWorker();
    engineFailed = true;
  }
}

function setFocus(index, focus = false) {
  cells[focusIndex].cell.tabIndex = -1;
  focusIndex = index;
  cells[focusIndex].cell.tabIndex = 0;
  if (focus) cells[focusIndex].cell.focus({ preventScroll: true });
}

function restart() {
  stopWorker();
  game = createGame();
  engineFailed = false;
  setFocus(centerIndex, board.contains(document.activeElement));
  render();
}

board.addEventListener('click', event => {
  const cell = event.target.closest('.cell');
  if (!cell || (mode === 'ai' && game.turn === WHITE)) return;
  const index = Number(cell.dataset.index);
  setFocus(index);
  if (!play(game, index)) return;
  if (mode === 'ai' && game.turn === WHITE && game.result === null) requestComputerMove();
  render();
});

board.addEventListener('keydown', event => {
  const cell = event.target.closest('.cell');
  if (!cell) return;
  const index = Number(cell.dataset.index);
  let next = index;
  switch (event.key) {
    case 'ArrowLeft': if (index % SIZE !== 0) next--; break;
    case 'ArrowRight': if (index % SIZE !== SIZE - 1) next++; break;
    case 'ArrowUp': if (index >= SIZE) next -= SIZE; break;
    case 'ArrowDown': if (index < SIZE * (SIZE - 1)) next += SIZE; break;
    default: return;
  }
  event.preventDefault();
  setFocus(next, true);
});

for (const button of modes) {
  button.addEventListener('click', () => {
    if (button.dataset.mode === mode) return;
    mode = button.dataset.mode;
    restart();
  });
}

document.querySelector('#restart').addEventListener('click', restart);
window.addEventListener('pagehide', stopWorker);
window.addEventListener('pageshow', event => {
  if (event.persisted) restart();
});
render();
