import Database from 'better-sqlite3';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  telegram_id INTEGER PRIMARY KEY,
  username    TEXT,
  first_name  TEXT NOT NULL,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS rooms (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT UNIQUE NOT NULL,
  creator_id  INTEGER NOT NULL REFERENCES users(telegram_id),
  language    TEXT NOT NULL DEFAULT 'en',
  hard_mode   INTEGER NOT NULL DEFAULT 0,
  status      TEXT NOT NULL DEFAULT 'waiting',
  word        TEXT,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  started_at  INTEGER,
  finished_at INTEGER
);

CREATE TABLE IF NOT EXISTS room_members (
  room_id   INTEGER NOT NULL REFERENCES rooms(id),
  user_id   INTEGER NOT NULL REFERENCES users(telegram_id),
  joined_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (room_id, user_id)
);

CREATE TABLE IF NOT EXISTS game_sessions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id     INTEGER NOT NULL REFERENCES rooms(id),
  user_id     INTEGER NOT NULL REFERENCES users(telegram_id),
  status      TEXT NOT NULL DEFAULT 'playing',
  guesses     TEXT NOT NULL DEFAULT '[]',
  finished_at INTEGER,
  UNIQUE(room_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_game_sessions_user_id ON game_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_room_members_user_id  ON room_members(user_id);
`;

/**
 * Creates or opens a SQLite database at the given path, applies schema, and returns the db instance.
 * @param {string} path - File path or ':memory:' for in-memory database.
 * @returns {import('better-sqlite3').Database}
 */
export function createDb(path) {
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  return db;
}

/**
 * Inserts or updates a user by telegramId.
 */
export function upsertUser(db, { telegramId, username, firstName }) {
  db.prepare(`
    INSERT INTO users (telegram_id, username, first_name)
    VALUES (?, ?, ?)
    ON CONFLICT(telegram_id) DO UPDATE SET
      username   = excluded.username,
      first_name = excluded.first_name
  `).run(telegramId, username ?? null, firstName);
}

/**
 * Returns a user row by telegramId, or null if not found.
 */
export function getUser(db, telegramId) {
  return db.prepare('SELECT * FROM users WHERE telegram_id = ?').get(telegramId) ?? null;
}

/**
 * Inserts a new room and returns the full row.
 */
export function insertRoom(db, { code, creatorId, language = 'en', hardMode = false }) {
  const info = db.prepare(`
    INSERT INTO rooms (code, creator_id, language, hard_mode)
    VALUES (?, ?, ?, ?)
  `).run(code, creatorId, language, hardMode ? 1 : 0);
  return getRoom(db, info.lastInsertRowid);
}

/**
 * Returns a room row by id, or null if not found.
 */
export function getRoom(db, id) {
  return db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) ?? null;
}

/**
 * Returns a room row by code, or null if not found.
 */
export function getRoomByCode(db, code) {
  return db.prepare('SELECT * FROM rooms WHERE code = ?').get(code) ?? null;
}

/**
 * Partially updates a room. Only provided (non-undefined) fields are updated.
 */
export function updateRoom(db, id, { status, word, startedAt, finishedAt } = {}) {
  const fields = [];
  const values = [];

  if (status !== undefined)    { fields.push('status = ?');      values.push(status); }
  if (word !== undefined)      { fields.push('word = ?');         values.push(word); }
  if (startedAt !== undefined) { fields.push('started_at = ?');   values.push(startedAt); }
  if (finishedAt !== undefined){ fields.push('finished_at = ?');  values.push(finishedAt); }

  if (fields.length === 0) return;

  values.push(id);
  const info = db.prepare(`UPDATE rooms SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  if (info.changes === 0 && fields.length > 0) throw new Error(`Room not found: ${id}`);
}

/**
 * Inserts a room member (INSERT OR IGNORE to handle duplicates).
 */
export function insertRoomMember(db, roomId, userId) {
  db.prepare(`
    INSERT OR IGNORE INTO room_members (room_id, user_id)
    VALUES (?, ?)
  `).run(roomId, userId);
}

/**
 * Returns all member rows for a given room.
 */
export function getRoomMembers(db, roomId) {
  return db.prepare('SELECT * FROM room_members WHERE room_id = ?').all(roomId);
}

/**
 * Inserts a new game session and returns the full row.
 */
export function insertGameSession(db, { roomId, userId }) {
  const info = db.prepare(`
    INSERT INTO game_sessions (room_id, user_id)
    VALUES (?, ?)
  `).run(roomId, userId);
  return getGameSession(db, roomId, userId);
}

/**
 * Returns a game session row by roomId and userId, or null if not found.
 */
export function getGameSession(db, roomId, userId) {
  return db.prepare('SELECT * FROM game_sessions WHERE room_id = ? AND user_id = ?').get(roomId, userId) ?? null;
}

/**
 * Partially updates a game session. guesses array is JSON-stringified before storage.
 */
export function updateGameSession(db, id, { status, guesses, finishedAt } = {}) {
  const fields = [];
  const values = [];

  if (status !== undefined)     { fields.push('status = ?');      values.push(status); }
  if (guesses !== undefined)    { fields.push('guesses = ?');      values.push(JSON.stringify(guesses)); }
  if (finishedAt !== undefined) { fields.push('finished_at = ?'); values.push(finishedAt); }

  if (fields.length === 0) return;

  values.push(id);
  const info = db.prepare(`UPDATE game_sessions SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  if (info.changes === 0 && fields.length > 0) throw new Error(`Game session not found: ${id}`);
}
