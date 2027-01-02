import * as mafia from "./games/mafia.js";
import * as rajarani from "./games/rajarani.js";
import * as npat from "./games/npat.js";
import * as charades from "./games/charades.js";
import * as drawguess from "./games/drawguess.js";
import * as spywords from "./games/spywords.js";
import * as unoflip from "./games/unoflip.js";
import * as bluff from "./games/bluff.js";
import * as ludo from "./games/ludo.js";
import * as citadels from "./games/citadels.js";
import * as roadrash from "./games/roadrash.js";
import * as cricket from "./games/cricket.js";
import * as manager from "./games/manager.js";
import * as vouching from "./games/vouching.js";
import * as wordle from "./games/wordle.js";
import * as memory from "./games/memory.js";

export const GAMES = [
  mafia,
  rajarani,
  npat,
  charades,
  drawguess,
  spywords,
  unoflip,
  bluff,
  ludo,
  citadels,
  roadrash,
  cricket,
  manager,
  vouching,
  wordle,
  memory
];

export const MULTIPLAYER_GAMES = GAMES.filter((g) => !g.meta.solo);

export const GAME_MAP = Object.fromEntries(GAMES.map((g) => [g.meta.id, g]));

export const DEFAULT_GAME_ID = "mafia";

export function getGame(id) {
  return GAME_MAP[id] || GAME_MAP[DEFAULT_GAME_ID];
}

export function getDefaultOptions(id) {
  const game = getGame(id);
  return { ...(game.meta.defaultOptions || {}) };
}
