import {
  insertRoom,
  getRoomByCode,
  getRoom,
  insertRoomMember,
  getRoomMembers,
  updateRoom,
  insertGameSession,
} from './db.js';
import { pickRandomWord } from './game-server.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
const MAX_RETRIES = 20;

/**
 * Generates a random 6-character room code using unambiguous characters.
 * @returns {string}
 */
function generateCode() {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

/**
 * Creates a new room with a unique code and adds the creator as the first member.
 * @param {import('better-sqlite3').Database} db
 * @param {{ creatorId: number, language: string, hardMode: boolean }} options
 * @returns {object} The created room row.
 */
export function createRoom(db, { creatorId, language, hardMode }) {
  let room;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const code = generateCode();
    if (!getRoomByCode(db, code)) {
      room = insertRoom(db, { code, creatorId, language, hardMode });
      break;
    }
  }
  if (!room) {
    throw new Error('Failed to generate a unique room code after maximum retries');
  }
  insertRoomMember(db, room.id, creatorId);
  return room;
}

/**
 * Adds a user to an existing waiting room.
 * @param {import('better-sqlite3').Database} db
 * @param {string} code - The room code.
 * @param {number} userId
 * @returns {{ success: boolean, room?: object, error?: string }}
 */
export function joinRoom(db, code, userId) {
  const room = getRoomByCode(db, code);
  if (!room) {
    return { success: false, error: 'room_not_found' };
  }
  if (room.status !== 'waiting') {
    return { success: false, error: 'game_already_started' };
  }
  const members = getRoomMembers(db, room.id);
  if (members.some(m => m.user_id === userId)) {
    return { success: false, error: 'already_member' };
  }
  insertRoomMember(db, room.id, userId);
  return { success: true, room };
}

/**
 * Starts a room: picks a word, sets status to playing, and creates game sessions for all members.
 * @param {import('better-sqlite3').Database} db
 * @param {number} roomId
 * @param {Record<string, { solutions: string[], guesses: string[] }>} wordBanks - Language-specific word banks.
 * @returns {Promise<{ success: boolean, word?: string, members?: object[], error?: string }>}
 */
export async function startRoom(db, roomId, wordBanks) {
  const members = getRoomMembers(db, roomId);
  if (members.length < 2) {
    return { success: false, error: 'not_enough_players' };
  }
  const word = pickRandomWord(wordBanks);
  updateRoom(db, roomId, { status: 'playing', word, startedAt: Date.now() });
  for (const member of members) {
    insertGameSession(db, { roomId, userId: member.user_id });
  }
  return { success: true, word, members };
}

/**
 * Returns the active (playing) room for a user, or null if none.
 * @param {import('better-sqlite3').Database} db
 * @param {number} userId
 * @returns {object|null}
 */
export function getActiveRoomForUser(db, userId) {
  return db.prepare(`
    SELECT r.* FROM rooms r
    JOIN room_members rm ON rm.room_id = r.id
    JOIN game_sessions gs ON gs.room_id = r.id AND gs.user_id = rm.user_id
    WHERE rm.user_id = ?
      AND r.status = 'playing'
      AND gs.status = 'playing'
  `).get(userId) ?? null;
}

/**
 * Returns the room and its members.
 * @param {import('better-sqlite3').Database} db
 * @param {number} roomId
 * @returns {{ room: object, members: object[] }}
 */
export function getRoomWithMembers(db, roomId) {
  const room = getRoom(db, roomId);
  const members = getRoomMembers(db, roomId);
  return { room, members };
}

/**
 * Returns true if the given userId is the creator of the room.
 * @param {import('better-sqlite3').Database} db
 * @param {number} roomId
 * @param {number} userId
 * @returns {boolean}
 */
export function isRoomCreator(db, roomId, userId) {
  const room = getRoom(db, roomId);
  return room?.creator_id === userId;
}
