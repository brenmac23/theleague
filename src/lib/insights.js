// Rivalries, game impact and the yearly recap. Ratings come from scoring.js;
// everything here either counts who finished ahead of whom or compares those ratings.
//
// Co-op games are left out of all the winning and losing, because everyone shares
// the same result. They still count as games played.

import { SCORING_CONFIG, calculateRankings, calculateYear, getYear } from './scoring.js';

export const INSIGHT_CONFIG = {
  RIVAL_MIN_MEETINGS: 10,        // Decided meetings before a rivalry earns a label
  RIVAL_EVEN_MARGIN: 0.05,       // Within 5 points of 50% is an even rivalry
  IMPACT_MIN_PLAYS: 2,           // Plays needed before a game is listed
  IMPACT_GAMES_SHOWN: 3,         // Games listed as helping, and as hurting, a rating
  IMPACT_MIN: 0.05,              // Smaller rating changes would show as 0.0
  RECAP_FEATURE_MIN_MATCHES: 10  // Matches before a year is featured on Home
};

const isCompetitive = match => !match.games.is_coop;
const resultOf = (match, playerId) => match.match_results.find(r => r.player_id === playerId);

/** Oldest first. match_number orders games played on the same day. */
const byDate = (a, b) => a.date_played.localeCompare(b.date_played) || a.match_number - b.match_number;

/** Every item that shares the best value, so ties are never settled by list order. */
function allBest(items, valueOf) {
  if (items.length === 0) return [];
  const best = Math.max(...items.map(valueOf));
  return items.filter(item => valueOf(item) === best);
}

function countBy(items, keyOf) {
  const counts = new Map();
  items.forEach(item => counts.set(keyOf(item), (counts.get(keyOf(item)) || 0) + 1));
  return [...counts].map(([key, count]) => ({ key, count }));
}

/** How often each of two players finished ahead when both played. */
export function getHeadToHead(playerId, opponentId, matches) {
  const record = { ahead: 0, behind: 0, tied: 0 };
  matches.filter(isCompetitive).forEach(match => {
    const mine = resultOf(match, playerId);
    const theirs = resultOf(match, opponentId);
    if (!mine || !theirs) return;
    if (mine.placement < theirs.placement) record.ahead++;
    else if (mine.placement > theirs.placement) record.behind++;
    else record.tied++;
  });
  const decided = record.ahead + record.behind;
  return { ...record, decided, met: decided + record.tied, share: decided > 0 ? record.ahead / decided : null };
}

/**
 * One player's record against everyone they've met, most meetings first.
 * label is 'even', 'nemesis' or 'favourite', each given only when it's earned.
 */
export function getRivalries(playerId, players, matches) {
  const c = INSIGHT_CONFIG;
  const rivals = players
    .filter(p => p.id !== playerId)
    .map(opponent => ({ opponent, label: null, ...getHeadToHead(playerId, opponent.id, matches) }))
    .filter(r => r.met > 0)
    .sort((a, b) => b.met - a.met);

  const established = rivals.filter(r => r.decided >= c.RIVAL_MIN_MEETINGS);
  const isEven = r => Math.abs(r.share - 0.5) <= c.RIVAL_EVEN_MARGIN;
  established.filter(isEven).forEach(r => { r.label = 'even'; });
  const uneven = established.filter(r => !isEven(r));
  allBest(uneven.filter(r => r.share < 0.5), r => -r.share).forEach(r => { r.label = 'nemesis'; });
  allBest(uneven.filter(r => r.share > 0.5), r => r.share).forEach(r => { r.label = 'favourite'; });
  return rivals;
}

/** The longest run of wins among each player's own competitive games. */
function getBestStreaks(players, matches) {
  const ordered = matches.filter(isCompetitive).sort(byDate);
  const streaks = players.map(player => {
    let run = 0, length = 0;
    ordered.forEach(match => {
      const result = resultOf(match, player.id);
      if (!result) return;
      run = result.placement === 1 ? run + 1 : 0;
      length = Math.max(length, run);
    });
    return { player, length };
  });
  return allBest(streaks.filter(s => s.length >= 2), s => s.length);
}

/**
 * How much each game moves a player's rating: their rating now, minus what it would
 * be if their results at that game had never counted. Positive means the game lifts
 * them. Biggest lift first. Everyone else keeps their own results. Games played
 * fewer than IMPACT_MIN_PLAYS times aren't listed, but still count in the rating.
 *
 * Co-op games are included, because they count towards the rating. A player's only
 * game is left out, because without it they would have no rating to compare.
 */
export function getGameImpacts(playerId, players, matches, referenceDate = new Date()) {
  const ratingOf = isCounted => {
    const me = calculateRankings(players, matches, { referenceDate, isCounted }).find(p => p.id === playerId);
    return me ? (me.rawScore / me.leagueAverage) * 100 : null;
  };
  const rating = ratingOf(() => true);

  const byGame = new Map();
  matches.forEach(match => {
    const result = resultOf(match, playerId);
    if (!result) return;
    if (!byGame.has(match.game_id)) byGame.set(match.game_id, { game: match.games, plays: 0, wins: 0 });
    const record = byGame.get(match.game_id);
    record.plays++;
    if (result.placement === 1) record.wins++;
  });

  return [...byGame].flatMap(([gameId, record]) => {
    if (record.plays < INSIGHT_CONFIG.IMPACT_MIN_PLAYS) return [];
    const without = ratingOf((match, id) => id !== playerId || match.game_id !== gameId);
    return without === null ? [] : [{ ...record, impact: rating - without }];
  }).sort((a, b) => b.impact - a.impact);
}

/** Years with at least one match, newest first. */
export function getYears(matches) {
  return [...new Set(matches.map(getYear))].sort((a, b) => b - a);
}

/** The newest year with enough matches to be worth featuring, or null. */
export function getFeaturedYear(matches) {
  return getYears(matches)
    .find(year => matches.filter(m => getYear(m) === year).length >= INSIGHT_CONFIG.RECAP_FEATURE_MIN_MATCHES) ?? null;
}

/** Everything the Year in Review page shows for one calendar year. */
export function getYearRecap(players, matches, year) {
  const yearMatches = matches.filter(m => getYear(m) === year);
  const earlier = matches.filter(m => getYear(m) < year);
  const previousMatches = matches.filter(m => getYear(m) === year - 1);
  const season = calculateYear(players, matches, year);
  const previous = calculateYear(players, matches, year - 1);
  const gameOf = id => yearMatches.find(m => m.game_id === id).games;

  const playedBefore = new Set(earlier.map(m => m.game_id));
  const gameCounts = countBy(yearMatches, m => m.game_id);
  const dayCounts = countBy(yearMatches, m => m.date_played);

  const wins = players.map(player => ({
    player,
    wins: yearMatches.filter(m => isCompetitive(m) && resultOf(m, player.id)?.placement === 1).length
  }));

  // Rating change for players who played enough in both years
  const qualified = s => s.rankings.filter(p => p.gamesPlayed >= SCORING_CONFIG.CHAMPION_MIN_GAMES);
  const changes = qualified(season).flatMap(now => {
    const before = qualified(previous).find(p => p.id === now.id);
    return before ? [{ player: now, from: before.scaledScore, to: now.scaledScore, change: now.scaledScore - before.scaledScore }] : [];
  });

  const pairs = players.flatMap((a, i) => players.slice(i + 1).map(b => {
    const record = getHeadToHead(a.id, b.id, yearMatches);
    // Whoever is ahead goes first
    return record.behind > record.ahead
      ? { leader: b, other: a, high: record.behind, low: record.ahead, decided: record.decided }
      : { leader: a, other: b, high: record.ahead, low: record.behind, decided: record.decided };
  })).filter(p => p.decided >= INSIGHT_CONFIG.RIVAL_MIN_MEETINGS);
  const gap = p => (p.high - p.low) / p.decided;

  return {
    ...season,
    dayCount: dayCounts.length,
    gameCount: gameCounts.length,
    minutes: yearMatches.reduce((sum, m) => sum + m.games.duration_minutes, 0),
    previousMatchCount: previousMatches.length,
    topGames: allBest(gameCounts, g => g.count).map(g => ({ game: gameOf(g.key), count: g.count })),
    // In the first recorded year every game would be new, which says nothing
    newGames: earlier.length === 0 ? [] : gameCounts.filter(g => !playedBefore.has(g.key))
      .map(g => ({ game: gameOf(g.key), count: g.count }))
      .sort((a, b) => b.count - a.count || a.game.name.localeCompare(b.game.name)),
    biggestDays: allBest(dayCounts.filter(d => d.count >= 2), d => d.count).map(d => ({ date: d.key, count: d.count })).sort((a, b) => a.date.localeCompare(b.date)),
    mostWins: allBest(wins.filter(w => w.wins > 0), w => w.wins),
    bestStreaks: getBestStreaks(players, yearMatches),
    mostImproved: allBest(changes.filter(c => c.change > 0), c => c.change),
    closestRivalries: allBest(allBest(pairs, p => -gap(p)), p => p.decided),
    biggestMismatches: allBest(allBest(pairs.filter(p => gap(p) > 0), gap), p => p.decided)
  };
}
