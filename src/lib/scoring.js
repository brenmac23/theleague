// The League's scoring system. This is the only place ratings are calculated:
// every screen, including the Audit page, reads its numbers from here.

export const SCORING_CONFIG = {
  PLACEMENT_EXPONENT: 1.25,      // Higher = more reward for winning
  BASELINE_PLAYERS: 4,           // A 4-player game is worth 100 base points
  BASELINE_MINUTES: 45,          // A 45-minute game has a 1.0x time multiplier
  COMPLEXITY_BASE: 0.9,
  COMPLEXITY_FACTOR: 0.05,
  COMPLEXITY_MIN: 0.9,
  COMPLEXITY_MAX: 1.15,
  TEAM_MULTIPLIER: 0.75,
  COOP_MULTIPLIER: 0.25,
  RECENCY_FULL_DAYS: 365,        // Full value for the first year...
  RECENCY_FLOOR_DAYS: 365 * 4,   // ...falling to the floor at four years
  RECENCY_FLOOR: 0.25,
  PARTICIPATION_MULTIPLIER: 1,   // sqrt(games) x this value
  CHAMPION_MIN_GAMES: 5          // Games needed in a year to be its champion
};

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/** How much a game counts, before player count and recency. */
export function getGameMultipliers(game) {
  const c = SCORING_CONFIG;
  const time = game.duration_minutes / c.BASELINE_MINUTES;
  const complexity = Math.max(
    c.COMPLEXITY_MIN,
    Math.min(c.COMPLEXITY_MAX, c.COMPLEXITY_BASE + parseFloat(game.complexity) * c.COMPLEXITY_FACTOR)
  );
  const gameType = game.is_coop ? c.COOP_MULTIPLIER : game.is_team ? c.TEAM_MULTIPLIER : 1.0;
  return { time, complexity, gameType, weight: time * complexity * gameType };
}

export function getRecencyMultiplier(datePlayed, referenceDate = new Date()) {
  const { RECENCY_FULL_DAYS: full, RECENCY_FLOOR_DAYS: end, RECENCY_FLOOR: floor } = SCORING_CONFIG;
  const daysSince = Math.floor((referenceDate - new Date(datePlayed)) / MS_PER_DAY);
  if (daysSince > end) return floor;
  if (daysSince <= full) return 1.0;
  return 1.0 - ((daysSince - full) / (end - full)) * (1.0 - floor);
}

export function getBasePoints(placement, playerCount) {
  const proportionBeaten = (playerCount - placement + 1) / playerCount;
  return Math.pow(proportionBeaten, SCORING_CONFIG.PLACEMENT_EXPONENT)
    * (playerCount / SCORING_CONFIG.BASELINE_PLAYERS) * 100;
}

/**
 * Score one match. `potentialPoints` is what first place was worth.
 * Pass includeRecency: false to ignore the match's age, as annual rankings do.
 */
export function scoreMatch(match, { includeRecency = true, referenceDate = new Date() } = {}) {
  const playerCount = match.match_results.length;
  const multipliers = getGameMultipliers(match.games);
  const recency = includeRecency ? getRecencyMultiplier(match.date_played, referenceDate) : 1.0;
  const total = multipliers.weight * recency;

  return {
    playerCount,
    multipliers: { ...multipliers, recency },
    potentialPoints: getBasePoints(1, playerCount) * total,
    results: match.match_results.map(result => ({
      playerId: result.player_id,
      placement: result.placement,
      points: getBasePoints(result.placement, playerCount) * total
    }))
  };
}

/**
 * Rank players over a set of matches, best first. A scaledScore of 100 is the
 * league average. Scores are rounded for display only: the order comes from the
 * unrounded score, so two players both showing 104 are still ranked correctly.
 * Pass isCounted(match, playerId) to leave some results out of a player's own score
 * without changing what anyone else earned in those matches.
 */
export function calculateRankings(players, matches, { isCounted = () => true, ...options } = {}) {
  const totals = new Map(players.map(p => [p.id, { totalPoints: 0, totalPotential: 0, gamesPlayed: 0 }]));

  matches.forEach(match => {
    const scored = scoreMatch(match, options);
    scored.results.forEach(({ playerId, points }) => {
      const total = totals.get(playerId);
      if (!total || !isCounted(match, playerId)) return;
      total.totalPoints += points;
      total.totalPotential += scored.potentialPoints;
      total.gamesPlayed++;
    });
  });

  const scores = players
    .map(player => ({ ...player, ...totals.get(player.id) }))
    .filter(p => p.gamesPlayed > 0)
    .map(p => {
      const pointsRatio = p.totalPoints / p.totalPotential;
      const participationBonus = Math.sqrt(p.gamesPlayed) * SCORING_CONFIG.PARTICIPATION_MULTIPLIER;
      return { ...p, pointsRatio, participationBonus, rawScore: pointsRatio * 100 + participationBonus };
    });

  const leagueAverage = scores.length > 0
    ? scores.reduce((sum, p) => sum + p.rawScore, 0) / scores.length
    : 1;

  return scores
    .map(p => ({ ...p, leagueAverage, scaledScore: Math.round((p.rawScore / leagueAverage) * 100) }))
    .sort((a, b) => b.rawScore - a.rawScore);
}

/** Final standings for one calendar year, with no recency decay. */
export function calculateYear(players, matches, year) {
  const yearMatches = matches.filter(m => getYear(m) === year);
  const rankings = calculateRankings(players, yearMatches, { includeRecency: false });
  const qualified = rankings.filter(p => p.gamesPlayed >= SCORING_CONFIG.CHAMPION_MIN_GAMES);
  return {
    year,
    rankings,
    champion: qualified[0] || null,
    runnerUp: qualified[1] || null,
    matchCount: yearMatches.length
  };
}

/** Read from the date text itself, so it can't shift with the viewer's time zone. */
export function getYear(match) {
  return Number(match.date_played.slice(0, 4));
}
