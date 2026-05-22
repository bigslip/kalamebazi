import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderBoard, renderResult, renderRoomStatus } from '../../bot/render.js';

test('renderBoard shows emoji squares for each guess result', () => {
  const guesses = [
    { word: 'slate', result: ['absent', 'present', 'absent', 'correct', 'absent'] },
  ];
  const text = renderBoard(guesses, 6);
  assert.ok(text.includes('⬜🟨⬜🟩⬜'));
  assert.ok(text.includes('SLATE'));
});

test('renderBoard shows all correct as green row', () => {
  const guesses = [
    { word: 'crane', result: ['correct','correct','correct','correct','correct'] },
  ];
  const text = renderBoard(guesses, 6);
  assert.ok(text.includes('🟩🟩🟩🟩🟩'));
});

test('renderBoard shows remaining guesses indicator', () => {
  const guesses = [
    { word: 'slate', result: ['absent', 'absent', 'absent', 'absent', 'absent'] },
  ];
  const text = renderBoard(guesses, 6);
  assert.ok(text.includes('5 remaining'));
});

test('renderBoard shows no remaining indicator when maxGuesses reached', () => {
  const guesses = Array(6).fill({ word: 'slate', result: ['absent','absent','absent','absent','absent'] });
  const text = renderBoard(guesses, 6);
  assert.ok(!text.includes('remaining'));
});

test('renderResult shows win message with guess count', () => {
  const guesses = [
    { word: 'crane', result: ['correct','correct','correct','correct','correct'] },
  ];
  const text = renderResult({ status: 'won', guesses, firstName: 'Alice', word: 'crane' });
  assert.ok(text.includes('Alice'));
  assert.ok(text.includes('1'));
  assert.ok(/win|solved|🎉/i.test(text));
});

test('renderResult shows loss message with the word', () => {
  const guesses = Array(6).fill({ word: 'slate', result: ['absent','absent','absent','absent','absent'] });
  const text = renderResult({ status: 'lost', guesses, firstName: 'Bob', word: 'crane' });
  assert.ok(text.includes('CRANE'));
  assert.ok(/lost|better luck/i.test(text));
});

test('renderRoomStatus lists members and their progress', () => {
  const members = [
    { firstName: 'Alice', status: 'won', guessCount: 3 },
    { firstName: 'Bob',   status: 'playing', guessCount: 2 },
    { firstName: 'Carol', status: 'lost',   guessCount: 6 },
  ];
  const text = renderRoomStatus(members);
  assert.ok(text.includes('Alice'));
  assert.ok(text.includes('Bob'));
  assert.ok(text.includes('Carol'));
  assert.ok(/🥇|1st|won/i.test(text));
});

test('renderRoomStatus sorts winners before playing before losers', () => {
  const members = [
    { firstName: 'Carol', status: 'lost',    guessCount: 6 },
    { firstName: 'Bob',   status: 'playing', guessCount: 2 },
    { firstName: 'Alice', status: 'won',     guessCount: 3 },
  ];
  const text = renderRoomStatus(members);
  const alicePos = text.indexOf('Alice');
  const bobPos = text.indexOf('Bob');
  const carolPos = text.indexOf('Carol');
  assert.ok(alicePos < bobPos);
  assert.ok(bobPos < carolPos);
});

test('renderBoard with no guesses shows all remaining', () => {
  const text = renderBoard([], 6);
  assert.ok(text.includes('6 remaining'));
});

test('renderRoomStatus shows singular "guess" for guessCount of 1', () => {
  const members = [
    { firstName: 'Alice', status: 'won', guessCount: 1 },
  ];
  const text = renderRoomStatus(members);
  assert.ok(text.includes('1 guess'));
  assert.ok(!text.includes('1 guesses'));
});

test('renderResult lost includes emoji board', () => {
  const guesses = [{ word: 'slate', result: ['absent','absent','absent','absent','absent'] }];
  const text = renderResult({ status: 'lost', guesses, firstName: 'Bob', word: 'crane' });
  assert.ok(text.includes('⬜'));
});
