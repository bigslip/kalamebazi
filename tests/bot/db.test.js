import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDb, upsertUser, getUser, insertRoom, getRoom, getRoomByCode, insertRoomMember, getRoomMembers, insertGameSession, getGameSession, updateGameSession, updateRoom } from '../../bot/db.js';

function makeDb() {
  return createDb(':memory:');
}

test('createDb returns a database instance with schema applied', () => {
  const db = makeDb();
  assert.doesNotThrow(() => db.prepare('SELECT * FROM users').all());
  assert.doesNotThrow(() => db.prepare('SELECT * FROM rooms').all());
  assert.doesNotThrow(() => db.prepare('SELECT * FROM room_members').all());
  assert.doesNotThrow(() => db.prepare('SELECT * FROM game_sessions').all());
});

test('upsertUser creates and retrieves a user', () => {
  const db = makeDb();
  upsertUser(db, { telegramId: 42, username: 'alice', firstName: 'Alice' });
  const user = getUser(db, 42);
  assert.equal(user.telegram_id, 42);
  assert.equal(user.username, 'alice');
  assert.equal(user.first_name, 'Alice');
});

test('upsertUser updates existing user', () => {
  const db = makeDb();
  upsertUser(db, { telegramId: 42, username: 'alice', firstName: 'Alice' });
  upsertUser(db, { telegramId: 42, username: 'alice2', firstName: 'Alice' });
  const user = getUser(db, 42);
  assert.equal(user.username, 'alice2');
});

test('getUser returns null for unknown user', () => {
  const db = makeDb();
  assert.equal(getUser(db, 999), null);
});

test('insertRoom creates room and getRoom retrieves it', () => {
  const db = makeDb();
  upsertUser(db, { telegramId: 1, username: 'a', firstName: 'A' });
  const room = insertRoom(db, { code: 'ABC123', creatorId: 1, language: 'en', hardMode: false });
  assert.equal(room.code, 'ABC123');
  assert.equal(room.status, 'waiting');
  assert.equal(room.language, 'en');
  assert.equal(room.hard_mode, 0);
  const fetched = getRoom(db, room.id);
  assert.equal(fetched.code, 'ABC123');
});

test('getRoomByCode finds room by code', () => {
  const db = makeDb();
  upsertUser(db, { telegramId: 1, username: 'a', firstName: 'A' });
  insertRoom(db, { code: 'XYZ789', creatorId: 1, language: 'fa', hardMode: true });
  const room = getRoomByCode(db, 'XYZ789');
  assert.equal(room.language, 'fa');
  assert.equal(room.hard_mode, 1);
});

test('getRoomByCode returns null for unknown code', () => {
  const db = makeDb();
  assert.equal(getRoomByCode(db, 'NOPE99'), null);
});

test('insertRoomMember and getRoomMembers work correctly', () => {
  const db = makeDb();
  upsertUser(db, { telegramId: 1, username: 'a', firstName: 'A' });
  upsertUser(db, { telegramId: 2, username: 'b', firstName: 'B' });
  const room = insertRoom(db, { code: 'RM1234', creatorId: 1, language: 'en', hardMode: false });
  insertRoomMember(db, room.id, 1);
  insertRoomMember(db, room.id, 2);
  const members = getRoomMembers(db, room.id);
  assert.equal(members.length, 2);
  assert.ok(members.some(m => m.user_id === 1));
  assert.ok(members.some(m => m.user_id === 2));
});

test('insertRoomMember ignores duplicate', () => {
  const db = makeDb();
  upsertUser(db, { telegramId: 1, username: 'a', firstName: 'A' });
  const room = insertRoom(db, { code: 'DUP123', creatorId: 1, language: 'en', hardMode: false });
  insertRoomMember(db, room.id, 1);
  insertRoomMember(db, room.id, 1); // duplicate
  const members = getRoomMembers(db, room.id);
  assert.equal(members.length, 1);
});

test('insertGameSession creates session and getGameSession retrieves it', () => {
  const db = makeDb();
  upsertUser(db, { telegramId: 1, username: 'a', firstName: 'A' });
  const room = insertRoom(db, { code: 'GS1234', creatorId: 1, language: 'en', hardMode: false });
  const session = insertGameSession(db, { roomId: room.id, userId: 1 });
  assert.equal(session.status, 'playing');
  assert.deepEqual(JSON.parse(session.guesses), []);
  const fetched = getGameSession(db, room.id, 1);
  assert.equal(fetched.id, session.id);
});

test('updateGameSession updates status and guesses', () => {
  const db = makeDb();
  upsertUser(db, { telegramId: 1, username: 'a', firstName: 'A' });
  const room = insertRoom(db, { code: 'UP1234', creatorId: 1, language: 'en', hardMode: false });
  const session = insertGameSession(db, { roomId: room.id, userId: 1 });
  const guesses = [{ word: 'crane', result: ['correct','correct','correct','correct','correct'] }];
  updateGameSession(db, session.id, { status: 'won', guesses, finishedAt: Date.now() });
  const fetched = getGameSession(db, room.id, 1);
  assert.equal(fetched.status, 'won');
  assert.deepEqual(JSON.parse(fetched.guesses), guesses);
});

test('updateRoom updates word and status', () => {
  const db = makeDb();
  upsertUser(db, { telegramId: 1, username: 'a', firstName: 'A' });
  const room = insertRoom(db, { code: 'UR1234', creatorId: 1, language: 'en', hardMode: false });
  updateRoom(db, room.id, { status: 'playing', word: 'crane', startedAt: Date.now() });
  const fetched = getRoom(db, room.id);
  assert.equal(fetched.status, 'playing');
  assert.equal(fetched.word, 'crane');
});
