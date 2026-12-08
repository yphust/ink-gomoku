import { chooseMove } from './ai.mjs';

self.onmessage = ({ data: { board, color } }) => {
  self.postMessage(chooseMove(board, color));
};
