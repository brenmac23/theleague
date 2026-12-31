import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateRankings, calculateYear, getBasePoints, getGameMultipliers, getRecencyMultiplier, scoreMatch } from './scoring.js';

const aaron = { id: 'a', name: 'Aaron' };
const bren = { id: 'b', name: 'Bren' };
const tessa = { id: 't', name: 'Tessa' };
const game = { duration_minutes: 45, complexity: '2.00', is_coop: false, is_team: false };
const match = (date_played, placements, games = game) => ({
  date_played,
  games,
  match_results: Object.entries(placements).map(([player_id, placement]) => ({ player_id, placement }))
});
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

test('base points reward beating more of a bigger field', () => {
  close(getBasePoints(1, 4), 100);
  close(getBasePoints(1, 2), 50);
  close(getBasePoints(4, 4), Math.pow(0.25, 1.25) * 100);
});

test('game multipliers', () => {
  close(getGameMultipliers(game).weight, 1);
  close(getGameMultipliers({ ...game, duration_minutes: 90 }).time, 2);
  close(getGameMultipliers({ ...game, complexity: '5.00' }).complexity, 1.15);
  close(getGameMultipliers({ ...game, is_team: true }).gameType, 0.75);
  close(getGameMultipliers({ ...game, is_coop: true }).gameType, 0.25);
});

test('recency holds for a year, then falls to a quarter at four years', () => {
  const daysAfter = n => new Date(Date.parse('2020-01-01') + n * 86400000);
  close(getRecencyMultiplier('2020-01-01', daysAfter(365)), 1);
  close(getRecencyMultiplier('2020-01-01', daysAfter(365 * 2.5)), 0.625 + 0.75 * 0.5 / (365 * 3));
  close(getRecencyMultiplier('2020-01-01', daysAfter(365 * 4)), 0.25);
  close(getRecencyMultiplier('2020-01-01', daysAfter(365 * 9)), 0.25);
});

test('a winner earns the full potential of the match', () => {
  const scored = scoreMatch(match('2026-01-01', { a: 1, b: 2 }), { includeRecency: false });
  close(scored.results[0].points, scored.potentialPoints);
  assert.ok(scored.results[1].points < scored.potentialPoints);
});

test('players without games are left out, and 100 is the average', () => {
  const rankings = calculateRankings([aaron, bren, tessa], [match('2026-01-01', { a: 1, b: 1 })]);
  assert.deepEqual(rankings.map(p => [p.name, p.scaledScore]), [['Aaron', 100], ['Bren', 100]]);
});

test('equal rounded scores are ranked by the unrounded score, not by name', () => {
  // Bren beats Aaron in one very short extra game: too little to show once rounded.
  const matches = [];
  for (let i = 0; i < 20; i++) matches.push(match('2025-03-01', i % 2 ? { a: 1, b: 2 } : { a: 2, b: 1 }));
  matches.push(match('2025-03-02', { a: 2, b: 1 }, { ...game, duration_minutes: 5 }));

  const { rankings, champion, runnerUp } = calculateYear([aaron, bren], matches, 2025);
  assert.equal(rankings[0].scaledScore, rankings[1].scaledScore);
  assert.equal(champion.name, 'Bren');
  assert.equal(runnerUp.name, 'Aaron');
});

test('a champion needs five games that year', () => {
  const four = Array.from({ length: 4 }, () => match('2025-06-01', { a: 1, b: 2 }));
  const otherYear = match('2024-12-31', { a: 1, b: 2 });
  assert.equal(calculateYear([aaron, bren], [...four, otherYear], 2025).champion, null);
  assert.equal(calculateYear([aaron, bren], [...four, match('2025-01-01', { a: 1, b: 2 })], 2025).champion.name, 'Aaron');
});
