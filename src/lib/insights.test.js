import test from 'node:test';
import assert from 'node:assert/strict';
import { getFeaturedYear, getHeadToHead, getRivalries, getSpecialists, getYearRecap, getYears } from './insights.js';

const players = [{ id: 'a', name: 'Aaron' }, { id: 'b', name: 'Bren' }, { id: 't', name: 'Tessa' }];
const newGame = (id, extra = {}) => ({ id, name: id, duration_minutes: 45, complexity: '2.00', is_coop: false, is_team: false, ...extra });
const wingspan = newGame('Wingspan');
const heat = newGame('Heat');
const mysterium = newGame('Mysterium', { is_coop: true });

let matchNumber = 0;
const match = (placements, { date = '2025-06-01', game = wingspan } = {}) => ({
  match_number: ++matchNumber,
  date_played: date,
  game_id: game.id,
  games: game,
  match_results: Object.entries(placements).map(([player_id, placement]) => ({ player_id, placement }))
});
const times = (n, placements, options) => Array.from({ length: n }, () => match(placements, options));
const names = items => items.map(i => i.player.name);

test('head to head counts who finished ahead, not only wins, and skips co-op', () => {
  const matches = [
    match({ a: 1, b: 2, t: 3 }),
    match({ a: 3, b: 2, t: 1 }),
    match({ a: 2, b: 3, t: 1 }),
    match({ a: 1, b: 1 }),
    match({ a: 1, t: 2 }),
    match({ a: 1, b: 1 }, { game: mysterium })
  ];
  const record = getHeadToHead('a', 'b', matches);
  assert.deepEqual([record.ahead, record.behind, record.tied, record.met], [2, 1, 1, 4]);
  assert.equal(getHeadToHead('b', 'a', matches).ahead, 1);
});

test('rivalry labels need ten decided meetings', () => {
  const nine = times(9, { a: 1, b: 2 });
  assert.equal(getRivalries('a', players, nine)[0].label, null);
  const ten = [...nine, match({ a: 1, b: 2 })];
  assert.equal(getRivalries('a', players, ten)[0].label, 'favourite');
  assert.equal(getRivalries('b', players, ten)[0].label, 'nemesis');
});

test('a near-level rivalry is even, not a nemesis', () => {
  const matches = [...times(10, { a: 1, b: 2 }), ...times(11, { a: 2, b: 1 })];
  assert.equal(getRivalries('a', players, matches)[0].label, 'even');
});

test('players who only ever tied have no share', () => {
  const [rivalry] = getRivalries('a', players, [match({ a: 1, b: 1 })]);
  assert.equal(rivalry.share, null);
});

test('a specialist has the best win rate among regular players of the game', () => {
  const matches = [
    ...times(4, { a: 1, b: 2 }),
    ...times(3, { a: 2, b: 1 }),
    ...times(2, { b: 2, t: 1 }) // Tessa won both, but two plays isn't enough
  ];
  const [{ holders }] = getSpecialists(players, matches);
  assert.deepEqual(holders.map(h => [h.player.name, h.wins, h.plays]), [['Aaron', 4, 7]]);
});

test('level specialists share the game, and co-op games have none', () => {
  const matches = [...times(2, { a: 1, b: 2 }), ...times(2, { a: 2, b: 1 }), ...times(5, { a: 1, b: 1 }, { game: mysterium })];
  const specialists = getSpecialists(players, matches);
  assert.equal(specialists.length, 1);
  assert.deepEqual(names(specialists[0].holders), ['Aaron', 'Bren']);
});

test('yearly recap counts only that year', () => {
  const matches = [
    ...times(5, { a: 2, b: 1 }, { date: '2024-12-31' }),
    ...times(5, { a: 1, b: 2 }, { date: '2025-01-01' }),
    ...times(2, { a: 1, b: 2 }, { date: '2025-03-01', game: heat }),
    match({ a: 1, b: 1 }, { date: '2025-03-01', game: mysterium })
  ];
  const recap = getYearRecap(players, matches, 2025);
  assert.deepEqual([recap.matchCount, recap.previousMatchCount, recap.dayCount, recap.gameCount, recap.minutes], [8, 5, 2, 3, 360]);
  assert.equal(recap.champion.name, 'Aaron');
  assert.deepEqual(recap.topGames.map(g => [g.game.name, g.count]), [['Wingspan', 5]]);
  assert.deepEqual(recap.newGames.map(g => g.game.name), ['Heat', 'Mysterium']);
  assert.deepEqual(recap.biggestDays, [{ date: '2025-01-01', count: 5 }]);
  assert.deepEqual([names(recap.mostWins), recap.mostWins[0].wins], [['Aaron'], 7]);
  assert.deepEqual([names(recap.bestStreaks), recap.bestStreaks[0].length], [['Aaron'], 7]);
  assert.deepEqual(names(recap.mostImproved), ['Aaron']);
  assert.deepEqual(recap.closestRivalries, []); // Only seven decided meetings
});

test('streaks follow match order on the same day, whatever order the data arrives in', () => {
  const matches = [match({ a: 1, b: 2 }), match({ a: 1, b: 2 }), match({ a: 2, b: 1 }), match({ a: 1, b: 2 })];
  const [streak] = getYearRecap(players, [...matches].reverse(), 2025).bestStreaks;
  assert.deepEqual([streak.player.name, streak.length], ['Aaron', 2]);
});

test('the first recorded year has no new games', () => {
  assert.deepEqual(getYearRecap(players, [match({ a: 1, b: 2 })], 2025).newGames, []);
});

test('a new year is featured once it has ten matches', () => {
  const matches = [...times(9, { a: 1, b: 2 }, { date: '2026-01-02' }), ...times(12, { a: 1, b: 2 })];
  assert.deepEqual(getYears(matches), [2026, 2025]);
  assert.equal(getFeaturedYear(matches), 2025);
  assert.equal(getFeaturedYear([match({ a: 1, b: 2 }, { date: '2026-01-03' }), ...matches]), 2026);
  assert.equal(getFeaturedYear([]), null);
});
