export const BOT_PREFIX = "bot_";

export const BOT_NAMES = [
  "JARVIS",
  "Samantha",
  "TARS",
  "WALL-E",
  "Baymax",
  "Skynet",
  "HAL-9000",
  "Ava",
  "T-800",
  "David"
];

export function isBotId(id) {
  return String(id || "").startsWith(BOT_PREFIX);
}

export function makeBotId(existingIds = []) {
  for (let i = 1; i <= 12; i++) {
    const id = `${BOT_PREFIX}${i}`;
    if (!existingIds.includes(id)) return id;
  }
  return `${BOT_PREFIX}${Math.random().toString(36).slice(2, 6)}`;
}

export function pickBotName(existingNames = []) {
  const used = new Set(existingNames.map((n) => String(n || "").toLowerCase()));
  for (const name of BOT_NAMES) {
    if (!used.has(name.toLowerCase())) return name;
  }
  return `Bot ${existingNames.length + 1}`;
}
