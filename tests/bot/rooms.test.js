import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRoom, joinRoom, startRoom, getActiveRoomForUser, getRoomWithMembers, isRoomCreator } from '../../bot/rooms.js';
import { createDb, upsertUser, getRoom, getGameSession } from '../../bot/db.js';
import { loadWordBanks } from '../../bot/game-server.js';

function setup() {
  const db = createDb(':memory:');
  upsertUser(db, { telegramId: 1, username: 'alice', firstName: 'Alice' });
  upsertUser(db, { telegramId: 2, username: 'bob',   firstName: 'Bob' });
  upsertUser(db, { telegramId: 3, username: 'carol', firstName: 'Carol' });
  return db;
}

test('createRoom generates a room with a unique 6-char code', () => {
  const db = setup();
  const room = createRoom(db, { creatorId: 1, language: 'en', hardMode: false });
  assert.match(room.code, /^[A-Z2-9]{6}$/);
  assert.equal(room.status, 'waiting');
  assert.equal(room.language, 'en');
});

test('createRoom adds creator as first member', () => {
  const db = setup();
  const room = createRoom(db, { creatorId: 1, language: 'en', hardMode: false });
  const { members } = getRoomWithMembers(db, room.id);
  assert.ok(members.some(m => m.user_id === 1));
});

test('joinRoom adds user to existing waiting room', () => {
  const db = setup();
  const room = createRoom(db, { creatorId: 1, language: 'en', hardMode: false });
  const result = joinRoom(db, room.code, 2);
  assert.equal(result.success, true);
  const { members } = getRoomWithMembers(db, room.id);
  assert.equal(members.length, 2);
});

test('joinRoom fails for non-existent room code', () => {
  const db = setup();
  const result = joinRoom(db, 'XXXXXX', 2);
  assert.equal(result.success, false);
  assert.equal(result.error, 'room_not_found');
});

test('joinRoom fails for room that is already playing', () => {
  const db = setup();
  const room = createRoom(db, { creatorId: 1, language: 'en', hardMode: false });
  db.prepare('UPDATE rooms SET status = ? WHERE id = ?').run('playing', room.id);
  const result = joinRoom(db, room.code, 2);
  assert.equal(result.success, false);
  assert.equal(result.error, 'game_already_started');
});

test('joinRoom returns already_member if user is already in room', () => {
  const db = setup();
  const room = createRoom(db, { creatorId: 1, language: 'en', hardMode: false });
  joinRoom(db, room.code, 2);
  const result = joinRoom(db, room.code, 2);
  assert.equal(result.success, false);
  assert.equal(result.error, 'already_member');
});

test('startRoom sets word and creates game sessions for all members', async () => {
  const db = setup();
  const room = createRoom(db, { creatorId: 1, language: 'en', hardMode: false });
  joinRoom(db, room.code, 2);
  const banks = await loadWordBanks('en');
  const result = await startRoom(db, room.id, banks);
  assert.equal(result.success, true);
  const updated = getRoom(db, room.id);
  assert.equal(updated.status, 'playing');
  assert.ok(typeof updated.word === 'string');
  assert.ok(getGameSession(db, room.id, 1));
  assert.ok(getGameSession(db, room.id, 2));
});

test('startRoom fails if not enough members (less than 2)', async () => {
  const db = setup();
  const room = createRoom(db, { creatorId: 1, language: 'en', hardMode: false });
  const banks = await loadWordBanks('en');
  const result = await startRoom(db, room.id, banks);
  assert.equal(result.success, false);
  assert.equal(result.error, 'not_enough_players');
});

test('getActiveRoomForUser returns the playing room for a user', async () => {
  const db = setup();
  const room = createRoom(db, { creatorId: 1, language: 'en', hardMode: false });
  joinRoom(db, room.code, 2);
  const banks = await loadWordBanks('en');
  await startRoom(db, room.id, banks);
  const activeRoom = getActiveRoomForUser(db, 1);
  assert.equal(activeRoom.id, room.id);
});

test('isRoomCreator returns true for room creator only', () => {
  const db = setup();
  const room = createRoom(db, { creatorId: 1, language: 'en', hardMode: false });
  assert.equal(isRoomCreator(db, room.id, 1), true);
  assert.equal(isRoomCreator(db, room.id, 2), false);
});

test('startRoom returns already_started if room is already playing', async () => {
  const db = setup();
  const room = createRoom(db, { creatorId: 1, language: 'en', hardMode: false });
  joinRoom(db, room.code, 2);
  const banks = await loadWordBanks('en');
  await startRoom(db, room.id, banks);
  // Call again — should fail gracefully
  const result = startRoom(db, room.id, banks);
  assert.equal(result.success, false);
  assert.equal(result.error, 'already_started');
});

test('getActiveRoomForUser returns null when no active room', () => {
  const db = setup();
  const result = getActiveRoomForUser(db, 1);
  assert.equal(result, null);
});
