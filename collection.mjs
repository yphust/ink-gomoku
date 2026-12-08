import { catalog, loadGame, sideName, sideTone } from './game-catalog.mjs?v=dice-motion';
import { renderBoard } from './board-views.mjs';

const id = new URLSearchParams(location.search).get('game');
const layout = document.querySelector('#game-layout');
const errorNotice = document.querySelector('#game-error');
const title = document.querySelector('#game-title');
const surface = document.querySelector('#surface');
const players = document.querySelector('#game-players');
const actions = document.querySelector('#game-actions');
const seatCount = document.querySelector('#seat-count');
const modeButtons = document.querySelectorAll('[data-mode]');
const statusTitle = document.querySelector('#status-title');
const statusDetail = document.querySelector('#status-detail');

async function start() {
  if (!Object.hasOwn(catalog, id)) {
    errorNotice.textContent = '找不到这款棋，请返回大厅选择。';
    errorNotice.hidden = false;
    return;
  }
  const spec = catalog[id];
  title.textContent = spec.title;
  document.title = spec.title + ' · 棋类大厅';
  try {
    const model = await loadGame(id);
    let customView = null;
    if (id === 'flight') customView = (await import('./flight-view.mjs?v=dice-motion')).renderFlight;
    if (id === 'city') customView = (await import('./city-view.mjs?v=dice-motion')).renderCity;
    initGame(model, spec, customView);
    layout.hidden = false;
  } catch (error) {
    console.error(error);
    errorNotice.textContent = '棋局内容加载失败，请刷新页面再试一次。';
    errorNotice.hidden = false;
  }
}

function initGame(model, spec, customView) {
  const flight = id === 'flight';
  const city = id === 'city';
  const diceGame = flight || city;
  const diceOverlay = diceGame ? document.querySelector('#dice-overlay') : null;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const chess = id === 'chess';
  const xiangqi = id === 'xiangqi';
  const victoryDialog = xiangqi ? document.querySelector('#xiangqi-victory') : null;
  const wallRace = id === 'wall-race';
  document.querySelector('#seat-choice').hidden = !diceGame;
  if (diceGame) document.querySelector('[data-mode="local"]').textContent = '同屏对战';
  document.querySelector('#game-rules').textContent = spec.rules;

  let state;
  let moves = [];
  let mode = 'ai';
  let count = 0;
  let selection = null;
  let promotionMoves = [];
  let inspectedTile = null;
  let last = null;
  const undoStack = [];
  let tool = 'move';
  let worker = null;
  let workerJob = 0;
  let requestId = 0;
  let timer = null;
  let travel = null;
  let engineFailed = false;

  function computerTurn() {
    return mode === 'ai' && state.turn > 0;
  }

  function forcedPass() {
    return wallRace && moves.length === 1 && moves[0].type === 'pass';
  }

  function humanTurn() {
    return !state.result && !computerTurn() && !forcedPass() && !travel && diceOverlay?.hidden !== false;
  }

  function playerName(player) {
    const side = sideName(id, state, player);
    if (mode === 'local') return side;
    if (player === 0) return '你';
    return diceGame ? '电脑 · ' + side : '电脑';
  }

  function renderPlayers() {
    const entries = [];
    const total = diceGame ? state.colors.length : 2;
    for (let player = 0; player < total; player++) {
      const row = document.createElement('div');
      const piece = document.createElement('span');
      const labels = document.createElement('div');
      const name = document.createElement('strong');
      const detail = document.createElement('span');
      const dot = document.createElement('span');
      let assets = null;
      row.className = 'player';
      row.classList.toggle('active', state.result ? state.result.winner === player : state.turn === player);
      piece.className = 'token player-token tone-' + sideTone(id, state, player);
      piece.setAttribute('aria-hidden', 'true');
      name.textContent = playerName(player);

      if (flight) detail.textContent = state.planes[player].filter(progress => progress === 57).length + ' / 4 到达';
      else if (city) {
        const { bankrupt, cash } = state.players[player];
        row.classList.add('city-player');
        row.classList.toggle('bankrupt-player', bankrupt);
        detail.textContent = bankrupt ? '已破产' : '现金 ' + cash + ' 元';
        if (!bankrupt) {
          assets = document.createElement('span');
          assets.textContent = '资产 ' + model.netWorth(state, player) + ' 元';
        }
      }
      else if (wallRace) detail.textContent = state.fences[player] + ' 段墙 · ' + (state.marked[player] ? '已取路标' : '待取路标');
      else if (id === 'reversi') detail.textContent = state.counts[player] + ' 枚';
      else if (mode === 'ai') detail.textContent = sideName(id, state, player);

      labels.className = 'player-label';
      labels.append(name);
      if (detail.textContent) labels.append(detail);
      if (assets) labels.append(assets);
      dot.className = 'turn-dot';
      dot.setAttribute('aria-hidden', 'true');
      row.append(piece, labels, dot);
      entries.push(row);
    }
    players.replaceChildren(...entries);
  }

  function renderStatus() {
    let headline = mode === 'ai' && state.turn === 0 ? '轮到你了' : '轮到' + playerName(state.turn);
    let detail = '选择可落子的格子。';
    if (chess || id === 'xiangqi' || id === 'jungle') detail = '选中自己的棋子，再点目标位置。';
    if ((chess || id === 'xiangqi') && model.isInCheck(state)) detail = '将军！请选择能解除将军的走法。';
    if (promotionMoves.length) detail = '选择这枚兵要升变成的棋子。';
    if (id === 'reversi' && state.passed !== null) detail = sideName(id, state, state.passed) + '无合法落点，自动跳过。';
    if (wallRace) detail = tool === 'wall' ? '选择棋盘上发亮的格边放墙。' : '点亮起的相邻格走棋，或选择放墙。';
    if (flight) {
      detail = state.phase === 'roll' ? '掷骰决定这一步。' : '掷出 ' + state.die + ' 点，选择一架飞机。';
      if (state.phase === 'roll' && last?.type === 'roll' && state.last?.passed) {
        detail = '上一席没有飞机可走，已换手。';
      }
    }
    if (city) detail = state.notice || '掷骰开始一轮。';
    if (forcedPass()) detail = '无棋步或挡墙可用，自动跳过。';
    if (computerTurn()) headline = playerName(state.turn) + '思考中…';
    if (travel) {
      headline = playerName(travel.seat) + '行进中…';
      detail = travel.bonus ? '正在跳格或飞越。' : '正在按点数逐格前进。';
    }
    if (engineFailed) {
      headline = '电脑暂时无法走棋';
      detail = '可以重新开局，或切换为同屏对战。';
    }
    if (state.result) {
      headline = state.result.winner === null ? '本局平局'
        : mode === 'ai' && state.result.winner === 0 ? '你赢了' : playerName(state.result.winner) + '获胜';
      detail = state.result.reason;
    }
    if (statusTitle.textContent !== headline) statusTitle.textContent = headline;
    if (statusDetail.textContent !== detail) statusDetail.textContent = detail;
  }

  function controlButton(text, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'sub-action';
    button.textContent = text;
    button.dataset.action = action;
    return button;
  }

  function renderControls() {
    const previous = actions.contains(document.activeElement) ? document.activeElement.dataset.action : null;
    const available = humanTurn();
    actions.replaceChildren();
    if (diceGame) {
      const rolling = diceOverlay?.hidden === false;
      const value = travel?.die ?? state.die;
      const button = controlButton(rolling ? '掷骰中…' : '掷骰子', 'roll');
      const die = document.createElement('span');
      button.id = 'roll-die';
      button.disabled = !available || state.phase !== 'roll';
      die.className = 'die-face';
      die.textContent = value === null || rolling ? '—' : '⚀⚁⚂⚃⚄⚅'[value - 1];
      die.setAttribute('aria-label', rolling ? '掷骰中' : value === null ? '尚未掷骰' : value + ' 点');
      actions.append(die, button);
      if (city && state.phase === 'decision') {
        actions.replaceChildren();
        for (const move of moves) {
          const label = move.type === 'buy' ? '买入 ' + move.cost + ' 元'
            : move.type === 'build' ? '升级 ' + move.cost + ' 元' : '跳过';
          const option = controlButton(label, move.type);
          option.disabled = !available;
          actions.append(option);
        }
      }
    } else if (xiangqi) {
      const undoButton = controlButton('悔棋', 'undo');
      undoButton.title = mode === 'ai' ? '退回到你上次落子前' : '撤销上一手';
      undoButton.disabled = undoStack.length === 0;
      actions.append(undoButton);
    } else if (promotionMoves.length) {
      const names = { q: '后', r: '车', b: '象', n: '马' };
      for (const move of promotionMoves) {
        const button = controlButton('升变为' + names[move.promotion], 'promotion-' + move.promotion);
        actions.append(button);
      }
    } else if (wallRace) {
      for (const [type, text] of [['move', '走棋'], ['wall', '放墙']]) {
        const button = controlButton(text, type);
        button.dataset.tool = type;
        button.disabled = !available || !moves.some(move => move.type === type);
        button.setAttribute('aria-pressed', String(tool === type));
        actions.append(button);
      }
    }
    if (previous) {
      const next = Array.from(actions.children).find(button => button.dataset.action === previous && !button.disabled);
      next?.focus({ preventScroll: true });
    }
  }

  function render() {
    for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    document.querySelector('#move-count').textContent = city ? '第 ' + state.round + ' / 20 轮' : count + ' 手';
    renderPlayers();
    renderStatus();
    renderControls();
    const ui = { canPlay: humanTurn(), moves, selection, last, tool, inspectedTile, travel };
    if (customView) {
      const key = surface.contains(document.activeElement) ? document.activeElement.dataset.key : null;
      customView(surface, state, model, ui);
      if (key) Array.from(surface.querySelectorAll('[data-key]')).find(button => button.dataset.key === key)?.focus({ preventScroll: true });
    } else {
      renderBoard(surface, id, state, model, ui);
    }
  }

  function stopPending() {
    clearTimeout(timer);
    timer = null;
    travel = null;
    if (diceOverlay) {
      diceOverlay.hidden = true;
      diceOverlay.classList.remove('rolling');
    }
    worker?.terminate();
    worker = null;
    workerJob = 0;
  }

  function failComputer() {
    stopPending();
    engineFailed = true;
    render();
  }

  function beginRoll() {
    const move = { type: 'roll', value: Math.floor(Math.random() * 6) + 1 };
    if (!diceOverlay) {
      commit(move);
      return;
    }
    const spinTime = reducedMotion.matches ? 0 : 650;
    diceOverlay.dataset.result = move.value;
    diceOverlay.style.setProperty('--dice-spin-time', spinTime + 'ms');
    diceOverlay.classList.toggle('rolling', spinTime > 0);
    diceOverlay.hidden = false;
    renderControls();

    timer = setTimeout(() => {
      diceOverlay.classList.remove('rolling');
      timer = setTimeout(() => {
        timer = null;
        diceOverlay.hidden = true;
        commit(move);
      }, 350);
    }, spinTime);
  }

  function schedule() {
    if (state.result || engineFailed || timer !== null || workerJob) return;
    const pass = forcedPass();
    const computer = computerTurn();
    if (!pass && !computer) return;
    if (pass || (diceGame && state.phase === 'roll')) {
      timer = setTimeout(() => {
        timer = null;
        if (pass) commit(moves[0]);
        else beginRoll();
      }, 250);
      return;
    }
    try {
      if (!worker) {
        worker = new Worker(new URL('./collection-worker.mjs', import.meta.url), { type: 'module' });
        const activeWorker = worker;
        worker.onmessage = ({ data }) => {
          if (worker !== activeWorker || !workerJob || data.request !== workerJob) return;
          workerJob = 0;
          if (!commit(data.move)) failComputer();
        };
        worker.onerror = () => {
          if (worker === activeWorker) failComputer();
        };
      }
      workerJob = ++requestId;
      worker.postMessage({ request: workerJob, id, state, budgetMs: spec.budgetMs ?? 600 });
    } catch {
      failComputer();
    }
  }

  function commit(move) {
    if (!move) return false;
    const next = model.applyMove(state, move);
    if (!next) return false;
    const path = diceGame && !reducedMotion.matches ? model.movementPath(state, move, next) : [];
    if (!path.length) {
      finishMove(move, next);
      return true;
    }

    const seat = state.turn;
    let step = 0;
    function advance() {
      const position = path[step];
      const previous = step === 0 ? next.last?.from : path[step - 1];
      const bonus = flight && position - previous > 1;
      travel = { seat, plane: move.plane, position, bonus, die: move.value ?? state.die };
      render();
      timer = setTimeout(() => {
        step++;
        if (step < path.length) advance();
        else {
          timer = null;
          travel = null;
          finishMove(move, next);
        }
      }, bonus ? 230 : 140);
    }
    advance();
    return true;
  }

  function finishMove(move, next) {
    if (xiangqi) undoStack.push({ state, count, last });
    state = next;
    moves = model.legalMoves(state);
    if (move.type !== 'roll' && move.type !== 'pass') count++;
    last = move;
    selection = null;
    promotionMoves = [];
    inspectedTile = null;
    tool = wallRace && !moves.some(candidate => candidate.type === 'move') && moves.some(candidate => candidate.type === 'wall') ? 'wall' : 'move';
    render();
    if (victoryDialog && state.result && state.result.winner !== null) {
      const winner = sideName(id, state, state.result.winner);
      victoryDialog.querySelector('#victory-title').textContent = `恭喜${winner}获胜！`;
      victoryDialog.querySelector('#victory-reason').textContent = state.result.reason;
      victoryDialog.showModal();
    }
    schedule();
  }

  function restart() {
    stopPending();
    if (victoryDialog?.open) victoryDialog.close();
    undoStack.length = 0;
    state = model.createGame({ players: Number(seatCount.value) });
    moves = model.legalMoves(state);
    count = 0;
    selection = null;
    promotionMoves = [];
    inspectedTile = null;
    last = null;
    tool = 'move';
    engineFailed = false;
    render();
    schedule();
  }

  function undo() {
    if (!undoStack.length) return;
    stopPending();
    let snapshot = undoStack.pop();
    if (mode === 'ai' && snapshot.state.turn === 1) snapshot = undoStack.pop();
    ({ state, count, last } = snapshot);
    moves = model.legalMoves(state);
    selection = null;
    engineFailed = false;
    render();
  }

  surface.addEventListener('click', event => {
    const button = event.target.closest('button[data-key]');
    if (city && button?.dataset.cityCell !== undefined) {
      inspectedTile = Number(button.dataset.cityCell);
      render();
      return;
    }
    if (!button || !humanTurn() || button.getAttribute('aria-disabled') === 'true') return;
    const { cell, plane, edge } = button.dataset;
    if (plane !== undefined) {
      commit(moves.find(move => move.type === 'move' && move.plane === Number(plane)));
      return;
    }
    if (edge) {
      const [from, to] = edge.split(':').map(Number);
      if (tool === 'wall') commit(moves.find(move => move.type === 'wall' && move.from === from && move.to === to));
      return;
    }
    const index = Number(cell);
    const targets = moves.filter(move => (move.type === 'place' && move.cell === index)
      || (move.type === 'move' && move.to === index && (wallRace ? tool === 'move' : move.from === selection)));
    if (chess && targets.length > 1) {
      promotionMoves = targets;
      render();
      actions.querySelector('button')?.focus({ preventScroll: true });
      return;
    }
    if (targets.length && commit(targets[0])) return;
    if (moves.some(move => move.type === 'move' && move.from === index)) {
      selection = selection === index ? null : index;
      promotionMoves = [];
      render();
    }
  });

  surface.addEventListener('keydown', event => {
    const width = spec.size?.[0];
    const height = spec.size?.[1];
    const current = event.target.closest('button[data-cell]');
    if (!width || !current) return;
    const index = Number(current.dataset.cell);
    const offsets = {
      ArrowRight: index % width < width - 1 ? 1 : 0,
      ArrowLeft: index % width > 0 ? -1 : 0,
      ArrowDown: index < (height - 1) * width ? width : 0,
      ArrowUp: index >= width ? -width : 0,
    };
    if (!Object.hasOwn(offsets, event.key)) return;
    event.preventDefault();
    const next = surface.querySelector('[data-cell="' + (index + offsets[event.key]) + '"]');
    current.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  });

  actions.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (!button || button.disabled) return;
    if (xiangqi && button.dataset.action === 'undo') {
      undo();
      return;
    }
    if (!humanTurn()) return;
    if (button.dataset.action === 'roll' && state.phase === 'roll') beginRoll();
    else if (city) commit(moves.find(move => move.type === button.dataset.action));
    else if (button.dataset.action.startsWith('promotion-')) {
      commit(promotionMoves.find(move => 'promotion-' + move.promotion === button.dataset.action));
    }
    else if (wallRace && moves.some(move => move.type === button.dataset.action)) {
      tool = button.dataset.action;
      render();
    }
  });

  for (const button of modeButtons) {
    button.addEventListener('click', () => {
      if (mode === button.dataset.mode) return;
      mode = button.dataset.mode;
      restart();
    });
  }
  seatCount.addEventListener('change', restart);
  document.querySelector('#restart').addEventListener('click', restart);
  victoryDialog?.querySelector('#victory-restart').addEventListener('click', restart);
  window.addEventListener('pagehide', stopPending);
  window.addEventListener('pageshow', event => {
    if (event.persisted) restart();
  });
  restart();
}

start();
