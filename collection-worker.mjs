import { loadGame } from './game-catalog.mjs';

self.onmessage = async ({ data: { id, state, request, budgetMs } }) => {
  try {
    const game = await loadGame(id);
    self.postMessage({ request, move: game.chooseMove(state, budgetMs) });
  } catch (error) {
    console.error(error);
    self.postMessage({ request, move: null });
  }
};
