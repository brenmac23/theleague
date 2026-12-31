import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Trophy, Users, Gamepad2, Plus, ChevronLeft, ChevronRight, History, CalendarDays, X, Search, Loader2, Calculator, AlertTriangle, Pencil, Trash2, LogOut } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { SCORING_CONFIG, calculateRankings, calculateYear, getGameMultipliers, getRecencyMultiplier, getBasePoints, getYear } from './lib/scoring';
import { INSIGHT_CONFIG, getRivalries, getSpecialists, getYears, getFeaturedYear, getYearRecap } from './lib/insights';
import { supabase, fetchPlayers, fetchGames, fetchMatches, createGame, saveMatch, deleteMatch, signIn, signOut, isScorekeeper } from './lib/supabase';

function generateMatchSummary(match) {
  const { games, match_results } = match;
  const sorted = [...match_results].sort((a, b) => a.placement - b.placement);
  const winners = sorted.filter(r => r.placement === 1);
  const others = sorted.filter(r => r.placement > 1);
  
  if (games.is_coop) {
    const won = winners.length > 0;
    const names = sorted.map(r => r.players.name);
    const nameList = names.length > 2 ? `${names.slice(0, -1).join(', ')}, and ${names.slice(-1)}` : names.join(' and ');
    return won ? `${nameList} conquered ${games.name}!` : `${games.name} defeated ${nameList}.`;
  }
  
  const winnerNames = winners.map(r => r.players.name);
  const otherNames = others.map(r => r.players.name);
  const winnerList = winnerNames.length > 1 ? winnerNames.join(' & ') : winnerNames[0];
  
  if (otherNames.length === 0) return `${winnerList} played ${games.name}.`;
  if (otherNames.length === 1) return `${winnerList} defeats ${otherNames[0]} in ${games.name}.`;
  const otherList = otherNames.length > 2 ? `${otherNames.slice(0, -1).join(', ')}, and ${otherNames.slice(-1)}` : otherNames.join(' and ');
  return `${winnerList} wins ${games.name} against ${otherList}.`;
}

function plural(count, one, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}

function joinNames(names) {
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
}

// Colour tokens. The values live in styles.css.
const COLORS = {
  gold: 'var(--gold)',
  silver: 'var(--silver)',
  bronze: 'var(--bronze)',
  accent: 'var(--accent)',
  accentLight: 'var(--accent-soft)',
  bg: 'var(--bg)',
  card: 'var(--card)',
  cardHover: 'var(--fill)',
  border: 'var(--separator)',
  text: 'var(--text)',
  textMuted: 'var(--text-secondary)',
  success: 'var(--green)',
  successLight: 'var(--green-soft)',
  warning: 'var(--orange)',
  warningLight: 'var(--orange-soft)',
  error: 'var(--red)',
  errorLight: 'var(--red-soft)'
};

// Chart lines, in fixed order so a player keeps their colour
const SERIES_COLORS = [1, 2, 3, 4, 5, 6, 7, 8].map(n => `var(--series-${n})`);

function Avatar({ name, url, size = 40 }) {
  const initials = name.split(' ').map(n => n[0]).join('').toUpperCase();
  const colors = ['#4B4ACF', '#8E3CC0', '#C2255C', '#B25000', '#1E7B34', '#0B7285'];
  const colorIndex = [...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % colors.length;
  
  if (url) {
    return <img className="avatar" src={url} alt="" style={{ width: size, height: size }} />;
  }
  
  return (
    <div className="avatar" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.4, backgroundColor: colors[colorIndex] }}>
      {initials}
    </div>
  );
}

function RankBadge({ rank }) {
  return <div className={`rank rank-${rank}`}>{rank}</div>;
}

// A titled group: the heading sits above the card, as in iOS grouped lists
function Section({ title, note, small, children }) {
  return (
    <section>
      <div className="section-head">
        <h2 className={`section-title${small ? ' small' : ''}`}>{title}</h2>
        {note && <p className="section-note">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Card({ children, className = '', ...rest }) {
  return <div className={`card ${className}`} {...rest}>{children}</div>;
}

// A list row. Rows that open something are real buttons, so they work from the keyboard.
function Row({ onClick, className = '', children, ...rest }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={`row ${className}`} onClick={onClick} {...(onClick ? { type: 'button' } : {})} {...rest}>
      {children}
    </Tag>
  );
}

function GameTags({ game }) {
  return (
    <>
      {game.is_coop && <> <span className="tag tag-green">Co-op</span></>}
      {game.is_team && <> <span className="tag tag-orange">Team</span></>}
    </>
  );
}

function Button({ children, variant = 'primary', type = 'button', className = '', ...rest }) {
  return <button type={type} className={`btn btn-${variant} ${className}`} {...rest}>{children}</button>;
}

function Modal({ isOpen, onClose, title, children }) {
  const ref = useRef(null);
  
  // The native dialog keeps focus inside, closes on Esc and restores focus afterwards
  useEffect(() => {
    if (isOpen && ref.current && !ref.current.open) ref.current.showModal();
  }, [isOpen]);
  
  if (!isOpen) return null;
  return (
    <dialog ref={ref} className="sheet" tabIndex={-1} autoFocus aria-label={title} onCancel={e => { if (e.target === ref.current) { e.preventDefault(); onClose(); } }}>
      <div className="sheet-head">
        <h2>{title}</h2>
        <button type="button" className="btn-icon" onClick={onClose} aria-label="Close"><X size={18} strokeWidth={2.5} /></button>
      </div>
      <div className="sheet-body">{children}</div>
    </dialog>
  );
}

function Leaderboard({ players, matches, onPlayerClick }) {
  const rankings = useMemo(() => calculateRankings(players, matches), [players, matches]);
  
  return (
    <Section title="Overall Rankings" note="All games from all years, with recent games counting more. 100 is the league average.">
      <Card>
        {rankings.map((player, idx) => (
          <Row key={player.id} onClick={() => onPlayerClick && onPlayerClick(player)} style={{ '--inset': '114px' }}>
            <RankBadge rank={idx + 1} />
            <Avatar name={player.name} url={player.avatar_url} size={44} />
            <div className="row-main">
              <div className="row-title">{player.name}</div>
              <div className="row-sub">{player.gamesPlayed} {player.gamesPlayed === 1 ? 'game' : 'games'} played</div>
            </div>
            <div className={`row-value ${player.scaledScore >= 100 ? 'above' : ''}`}>{player.scaledScore}</div>
            <ChevronRight size={18} className="chevron" />
          </Row>
        ))}
      </Card>
    </Section>
  );
}

function RecentGames({ matches }) {
  const recent = matches.slice(0, 5);
  return (
    <Section title="Recent Games">
      <Card>
        {recent.map(match => (
          <Row key={match.id}>
            <div className="row-main">
              <div className="footnote">{new Date(match.date_played).toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · {match.games.name}</div>
              <p>{generateMatchSummary(match)}</p>
            </div>
          </Row>
        ))}
      </Card>
    </Section>
  );
}

function formatMonth(monthKey) {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString('en-NZ', { month: 'short', year: '2-digit' });
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tip">
      <strong>{formatMonth(label)}</strong>
      <div className="legend">
        {[...payload].sort((a, b) => b.value - a.value).map(item => (
          <span key={item.dataKey}><i style={{ background: item.color }} />{item.dataKey}<b>{item.value}</b></span>
        ))}
      </div>
    </div>
  );
}

function RatingHistoryChart({ players, matches }) {
  const chartData = useMemo(() => {
    if (matches.length === 0) return [];
    
    const sortedMatches = [...matches].sort((a, b) => new Date(a.date_played) - new Date(b.date_played));
    
    // Get all unique months from the data
    const months = [...new Set(sortedMatches.map(m => m.date_played.substring(0, 7)))].sort();
    
    // For each month, calculate what the standings would have been at that point
    return months.map(monthKey => {
      // Reference date is end of this month
      const [year, month] = monthKey.split('-').map(Number);
      const referenceDate = new Date(year, month, 0); // Last day of month
      
      // Get all matches up to and including this month
      const matchesToDate = sortedMatches.filter(m => m.date_played.substring(0, 7) <= monthKey);
      
      const rankings = calculateRankings(players, matchesToDate, { referenceDate });
      
      const entry = { month: monthKey };
      players.forEach(p => {
        const playerData = rankings.find(r => r.id === p.id);
        // Only display score once player has 10+ games (let rating stabilize)
        entry[p.name] = (playerData && playerData.gamesPlayed >= 10) ? playerData.scaledScore : null;
      });
      
      return entry;
    })
    // Filter out months where no players have reached 10 games yet
    .filter(entry => players.some(p => entry[p.name] !== null));
  }, [players, matches]);
  
  // Gridlines every 10 points, covering at least 80 to 120
  const axisTicks = useMemo(() => {
    const ratings = chartData.flatMap(entry => players.map(p => entry[p.name])).filter(v => v !== null && v !== undefined);
    const low = Math.floor(Math.min(80, ...ratings) / 10) * 10;
    const high = Math.ceil(Math.max(120, ...ratings) / 10) * 10;
    return Array.from({ length: (high - low) / 10 + 1 }, (_, i) => low + i * 10);
  }, [chartData, players]);
  
  return (
    <Section title="Rating History" note="Players appear once they have played 10 games.">
      <Card className="card-body">
        <div className="chart">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
              <CartesianGrid vertical={false} stroke={COLORS.border} />
              <XAxis dataKey="month" tickFormatter={formatMonth} stroke={COLORS.border} tick={{ fill: COLORS.textMuted }} tickLine={false} fontSize={12} minTickGap={28} />
              <YAxis axisLine={false} tickLine={false} tick={{ fill: COLORS.textMuted }} fontSize={12} domain={[axisTicks[0], axisTicks[axisTicks.length - 1]]} ticks={axisTicks} />
              <Tooltip content={<ChartTooltip />} cursor={{ stroke: COLORS.textMuted, strokeWidth: 1 }} />
              {players.map((player, idx) => (
                <Line key={player.id} type="monotone" dataKey={player.name} stroke={SERIES_COLORS[idx % SERIES_COLORS.length]} strokeWidth={2} strokeLinecap="round" dot={false} activeDot={{ r: 5, stroke: COLORS.card, strokeWidth: 2 }} connectNulls isAnimationActive={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="legend">
          {players.map((player, idx) => chartData.some(entry => entry[player.name] !== null) && (
            <span key={player.id}><i style={{ background: SERIES_COLORS[idx % SERIES_COLORS.length] }} />{player.name}</span>
          ))}
        </div>
      </Card>
    </Section>
  );
}

const RIVALRY_TAGS = {
  even: { text: 'Evenly matched', color: 'orange' },
  nemesis: { text: 'Nemesis', color: 'red' },
  favourite: { text: 'Favourite opponent', color: 'green' }
};

function Rivalries({ player, players, matches }) {
  const rivalries = useMemo(() => getRivalries(player.id, players, matches), [player.id, players, matches]);
  if (rivalries.length === 0) return null;
  
  return (
    <Section small title="Rivalries" note={`How often ${player.name} finished ahead of each player, then behind. Co-op games don't count.`}>
      <Card>
        {rivalries.map(({ opponent, ahead, behind, tied, share, label }) => (
          <Row key={opponent.id} style={{ '--inset': '68px' }}>
            <Avatar name={opponent.name} url={opponent.avatar_url} size={40} />
            <div className="row-main">
              <div className="row-title">{opponent.name}{label && <> <span className={`tag tag-${RIVALRY_TAGS[label].color}`}>{RIVALRY_TAGS[label].text}</span></>}</div>
              <div className="row-sub">{[share !== null && `Ahead ${Math.round(share * 100)}%`, tied > 0 && plural(tied, 'tie')].filter(Boolean).join(' · ')}</div>
            </div>
            <div className="row-value" aria-label={`Ahead ${ahead}, behind ${behind}`}>{ahead}–{behind}</div>
          </Row>
        ))}
      </Card>
    </Section>
  );
}

function PlayerSpecialties({ player, players, matches }) {
  const specialties = useMemo(
    () => getSpecialists(players, matches).flatMap(({ game, holders }) => {
      const mine = holders.find(h => h.player.id === player.id);
      return mine ? [{ game, ...mine, sharedWith: holders.filter(h => h !== mine).map(h => h.player.name) }] : [];
    }),
    [player.id, players, matches]
  );
  if (specialties.length === 0) return null;
  
  return (
    <Section small title="Specialist In" note={`Games where ${player.name} has the league's best win rate, with at least ${INSIGHT_CONFIG.SPECIALIST_MIN_PLAYS} plays.`}>
      <Card>
        {specialties.map(({ game, plays, wins, sharedWith }) => (
          <Row key={game.id}>
            <div className="row-main">
              <div className="row-title">{game.name}</div>
              {sharedWith.length > 0 && <div className="row-sub">Shared with {joinNames(sharedWith)}</div>}
            </div>
            <span className="num" style={{ fontWeight: 600 }}>Won {wins} of {plays}</span>
          </Row>
        ))}
      </Card>
    </Section>
  );
}

function PlayerProfile({ player, players, matches }) {
  const playerMatches = matches.filter(m => m.match_results.some(r => r.player_id === player.id));
  
  const stats = useMemo(() => {
    let wins = 0, totalPlacement = 0;
    const gamePerformance = {};
    
    // Sort oldest first for streak calculation; match_number orders games played on the same day
    const sortedMatches = [...playerMatches].sort((a, b) => new Date(a.date_played) - new Date(b.date_played) || a.match_number - b.match_number);
    
    // Calculate streaks
    let currentStreak = 0;
    let bestStreak = 0;
    let tempStreak = 0;
    
    sortedMatches.forEach(match => {
      const result = match.match_results.find(r => r.player_id === player.id);
      if (result.placement === 1) {
        wins++;
        tempStreak++;
        bestStreak = Math.max(bestStreak, tempStreak);
      } else {
        tempStreak = 0;
      }
      totalPlacement += result.placement;
      const gameName = match.games.name;
      if (!gamePerformance[gameName]) gamePerformance[gameName] = { games: 0, wins: 0, totalPlacement: 0, losses: 0 };
      gamePerformance[gameName].games++;
      if (result.placement === 1) gamePerformance[gameName].wins++;
      else gamePerformance[gameName].losses++;
      gamePerformance[gameName].totalPlacement += result.placement;
    });
    
    // Current streak (from most recent game backwards)
    for (let i = sortedMatches.length - 1; i >= 0; i--) {
      const result = sortedMatches[i].match_results.find(r => r.player_id === player.id);
      if (result.placement === 1) {
        currentStreak++;
      } else {
        break;
      }
    }
    
    const gameStats = Object.entries(gamePerformance).map(([name, data]) => ({
      name,
      games: data.games,
      wins: data.wins,
      losses: data.losses,
      avgPlacement: data.totalPlacement / data.games,
      winRate: (data.wins / data.games) * 100
    })).sort((a, b) => b.games - a.games);
    
    return {
      totalGames: playerMatches.length,
      wins,
      winRate: playerMatches.length > 0 ? (wins / playerMatches.length) * 100 : 0,
      avgPlacement: playerMatches.length > 0 ? totalPlacement / playerMatches.length : 0,
      currentStreak,
      bestStreak,
      gameStats,
      bestGames: [...gameStats].filter(g => g.games >= 2).sort((a, b) => b.winRate - a.winRate).slice(0, 3),
      worstGames: [...gameStats].filter(g => g.games >= 2).sort((a, b) => a.winRate - b.winRate).slice(0, 3)
    };
  }, [playerMatches, player.id]);
  
  return (
    <div className="profile">
      <div className="profile-head">
        <Avatar name={player.name} url={player.avatar_url} size={88} />
        <h3>{player.name}</h3>
        <p className="secondary">{stats.totalGames} games played · {stats.wins} wins</p>
      </div>
      
      <Card className="stats">
        <div>
          <div className="stat-value">{stats.winRate.toFixed(0)}%</div>
          <div className="footnote">Win rate</div>
        </div>
        <div>
          <div className="stat-value">{stats.currentStreak}</div>
          <div className="footnote">Current streak</div>
        </div>
        <div>
          <div className="stat-value">{stats.bestStreak}</div>
          <div className="footnote">Best streak</div>
        </div>
      </Card>
      
      <Rivalries player={player} players={players} matches={matches} />
      <PlayerSpecialties player={player} players={players} matches={matches} />
      
      {stats.bestGames.length > 0 && (
        <Section small title="Best Games">
          <Card>
            {stats.bestGames.map(game => (
              <Row key={game.name}>
                <div className="row-main">
                  <div className="row-title">{game.name}</div>
                  <div className="row-sub">{game.games} played</div>
                </div>
                <span className="num" style={{ color: COLORS.success, fontWeight: 600 }}>{game.winRate.toFixed(0)}% wins</span>
              </Row>
            ))}
          </Card>
        </Section>
      )}
      
      {stats.worstGames.length > 0 && stats.worstGames[0].winRate < 50 && (
        <Section small title="Needs Practice">
          <Card>
            {stats.worstGames.filter(g => g.winRate < 50).map(game => (
              <Row key={game.name}>
                <div className="row-main">
                  <div className="row-title">{game.name}</div>
                  <div className="row-sub">{game.games} played</div>
                </div>
                <span className="num" style={{ color: COLORS.warning, fontWeight: 600 }}>{game.winRate.toFixed(0)}% wins</span>
              </Row>
            ))}
          </Card>
        </Section>
      )}
      
      <Section small title="Game Records">
        <Card className="table-wrap">
          <table className="table">
            <thead>
              <tr><th className="left">Game</th><th>Played</th><th>Won</th><th>Lost</th><th>Win %</th></tr>
            </thead>
            <tbody>
              {stats.gameStats.map(game => (
                <tr key={game.name}>
                  <td className="left name" style={{ whiteSpace: 'normal' }}>{game.name}</td>
                  <td>{game.games}</td>
                  <td>{game.wins}</td>
                  <td>{game.losses}</td>
                  <td style={{ fontWeight: 600, color: game.winRate >= 50 ? COLORS.success : COLORS.text }}>{game.winRate.toFixed(0)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </Section>
    </div>
  );
}

function AnnualChampions({ players, matches, onYearClick }) {
  const currentYear = new Date().getFullYear();
  
  const years = useMemo(() => {
    const yearSet = new Set(matches.map(getYear));
    // Exclude current year - champion only crowned after year ends
    return [...yearSet].filter(y => y < currentYear).sort((a, b) => b - a);
  }, [matches, currentYear]);
  
  const champions = useMemo(
    () => years.map(year => calculateYear(players, matches, year)),
    [years, players, matches]
  );
  
  // Filter out years with no qualified champion
  const validChampions = champions.filter(c => c.champion !== null);
  
  if (validChampions.length === 0) {
    return null;
  }
  
  return (
    <Section title="Annual Champions">
      <Card>
        {validChampions.map(({ year, champion, runnerUp }) => (
          <Row key={year} onClick={() => onYearClick(year)} style={{ '--inset': '132px' }}>
            <div className="year">{year}</div>
            <Avatar name={champion.name} url={champion.avatar_url} size={44} />
            <div className="row-main">
              <div className="row-title">{champion.name}</div>
              <div className="row-sub">{champion.gamesPlayed} games{runnerUp && ` · Runner-up: ${runnerUp.name}`}</div>
            </div>
            <div className="row-value">{champion.scaledScore}</div>
            <ChevronRight size={18} className="chevron" />
          </Row>
        ))}
      </Card>
    </Section>
  );
}

function YearStandings({ rankings, isOver, onPlayerClick }) {
  const MIN_GAMES_TO_QUALIFY = SCORING_CONFIG.CHAMPION_MIN_GAMES;
  
  // Sort: qualified players first (by score), then unqualified (by score)
  const sortedRankings = [...rankings].sort((a, b) => {
    const aQualified = a.gamesPlayed >= MIN_GAMES_TO_QUALIFY;
    const bQualified = b.gamesPlayed >= MIN_GAMES_TO_QUALIFY;
    if (aQualified && !bQualified) return -1;
    if (!aQualified && bQualified) return 1;
    return b.rawScore - a.rawScore;
  });
  
  return (
    <Section title={isOver ? 'Final Standings' : 'Standings So Far'} note={`Players need ${MIN_GAMES_TO_QUALIFY} or more games to qualify.`}>
      <Card>
        {sortedRankings.map(player => {
          const qualified = player.gamesPlayed >= MIN_GAMES_TO_QUALIFY;
          const qualifiedIdx = qualified ? rankings.filter(p => p.gamesPlayed >= MIN_GAMES_TO_QUALIFY).findIndex(p => p.id === player.id) : -1;
          
          return (
            <Row key={player.id} onClick={() => onPlayerClick(player)} style={{ '--inset': '110px' }}>
              <RankBadge rank={qualified ? qualifiedIdx + 1 : '–'} />
              <Avatar name={player.name} url={player.avatar_url} size={40} />
              <div className="row-main">
                <div className="row-title">{player.name}</div>
                <div className="row-sub">{qualifiedIdx === 0 && isOver && 'Champion · '}{player.gamesPlayed} {player.gamesPlayed === 1 ? 'game' : 'games'}{!qualified && ' · Not qualified'}</div>
              </div>
              <div className={`row-value ${!qualified ? 'secondary' : player.scaledScore >= 100 ? 'above' : ''}`}>{player.scaledScore}</div>
              <ChevronRight size={18} className="chevron" />
            </Row>
          );
        })}
      </Card>
    </Section>
  );
}

// Dates are plain days, so format them in UTC to keep the day the same everywhere
function formatDay(date) {
  return new Date(date).toLocaleDateString('en-NZ', { day: 'numeric', month: 'long', timeZone: 'UTC' });
}

/** The one-line facts of a year, leaving out any the data can't support. */
function getHighlights(recap) {
  const { topGames, biggestDays, mostWins, bestStreaks, mostImproved, closestRivalries, biggestMismatches } = recap;
  const names = items => joinNames(items.map(i => i.player.name));
  const pairs = (items, text) => items.map(text).join('; ');
  // Pairs tied for a highlight always share the same score
  const pairRecord = ([{ leader, high, low }, ...rest]) =>
    `${rest.length > 0 ? 'Each finished' : `${leader.name} finished`} ahead ${plural(high, 'time')} to ${low}`;
  
  return [
    topGames[0].count >= 2 && {
      label: 'Most played',
      title: joinNames(topGames.map(g => g.game.name)),
      detail: `${topGames[0].count} times${topGames.length > 1 ? ' each' : ''}`
    },
    biggestDays.length > 0 && {
      label: 'Biggest day',
      title: biggestDays.length <= 2 ? joinNames(biggestDays.map(d => formatDay(d.date))) : `${biggestDays.length} different days`,
      detail: `${biggestDays[0].count} matches${biggestDays.length > 1 ? ' each' : ''}`
    },
    mostWins.length > 0 && {
      label: 'Most wins',
      title: names(mostWins),
      detail: `${plural(mostWins[0].wins, 'win')}${mostWins.length > 1 ? ' each' : ''}`
    },
    bestStreaks.length > 0 && {
      label: 'Longest winning streak',
      title: names(bestStreaks),
      detail: `${bestStreaks[0].length} in a row${bestStreaks.length > 1 ? ' each' : ''}`
    },
    mostImproved.length > 0 && {
      label: 'Most improved',
      title: names(mostImproved),
      detail: `Rating up ${mostImproved[0].change} on ${recap.year - 1}${mostImproved.length > 1 ? ' each' : `, from ${mostImproved[0].from} to ${mostImproved[0].to}`}`
    },
    closestRivalries.length > 0 && {
      label: 'Closest rivalry',
      title: pairs(closestRivalries, p => `${p.leader.name} and ${p.other.name}`),
      detail: closestRivalries[0].high === closestRivalries[0].low
        ? `Dead level, finishing ahead ${closestRivalries[0].high} times each`
        : pairRecord(closestRivalries)
    },
    biggestMismatches.length > 0 && {
      label: 'Most one-sided',
      title: pairs(biggestMismatches, p => `${p.leader.name} over ${p.other.name}`),
      detail: pairRecord(biggestMismatches)
    }
  ].filter(Boolean);
}

function YearInReviewPage({ players, matches, year, onYearChange, onPlayerClick, onBack }) {
  const years = useMemo(() => getYears(matches), [matches]);
  const recap = useMemo(() => getYearRecap(players, matches, year), [players, matches, year]);
  const isOver = year < new Date().getFullYear();
  const { champion, runnerUp, matchCount, previousMatchCount, newGames, specialists } = recap;
  const playedOnce = newGames.filter(g => g.count === 1).map(g => g.game.name);
  
  // Deleting a year's last result while it's open leaves nothing to review
  if (matchCount === 0) {
    return (
      <div className="page">
        <Button variant="ghost" className="btn-back" onClick={onBack}><ChevronLeft size={20} />Home</Button>
        <Card><p className="empty">No games recorded in {year}.</p></Card>
      </div>
    );
  }
  
  const change = matchCount - previousMatchCount;
  const comparison = previousMatchCount === 0 ? null
    : change === 0 ? `The same number of matches as ${year - 1}.`
    : `${change > 0 ? 'Up' : 'Down'} from ${plural(previousMatchCount, 'match', 'matches')} in ${year - 1}.`;
  
  return (
    <div className="page">
      <div className="recap-head">
        <Button variant="ghost" className="btn-back" onClick={onBack}><ChevronLeft size={20} />Home</Button>
        <h2 className="page-title">{year} in Review</h2>
        {!isOver && <p className="secondary">The year so far.</p>}
        <div className="chips" role="group" aria-label="Year">
          {years.map(y => <button key={y} type="button" className="chip" aria-pressed={y === year} onClick={() => onYearChange(y)}>{y}</button>)}
        </div>
      </div>
      
      {champion && (
        <Card className="card-body recap-champion">
          <Avatar name={champion.name} url={champion.avatar_url} size={88} />
          <div>
            <div className="recap-label">{isOver ? 'Champion' : 'Leading'}</div>
            <h3>{champion.name}</h3>
            <p className="secondary">Rated {champion.scaledScore} over {champion.gamesPlayed} games{runnerUp && `, ahead of ${runnerUp.name} on ${runnerUp.scaledScore}`}</p>
          </div>
        </Card>
      )}
      
      <div>
        <Card className="stats stats-4">
          {[
            [matchCount, matchCount === 1 ? 'Match' : 'Matches'],
            [recap.dayCount, recap.dayCount === 1 ? 'Day' : 'Days'],
            [recap.gameCount, recap.gameCount === 1 ? 'Game' : 'Games'],
            [`~${Math.round(recap.minutes / 60)}`, 'Hours']
          ].map(([value, label]) => (
            <div key={label}>
              <div className="stat-value">{value}</div>
              <div className="footnote">{label}</div>
            </div>
          ))}
        </Card>
        <p className="footnote recap-note">{comparison} Hours are estimated from each game's usual playing time.</p>
      </div>
      
      <Section title="Highlights">
        <Card>
          {getHighlights(recap).map(({ label, title, detail }) => (
            <Row key={label}>
              <div className="row-main">
                <div className="footnote">{label}</div>
                <div className="row-title">{title}</div>
                <div className="row-sub">{detail}</div>
              </div>
            </Row>
          ))}
        </Card>
      </Section>
      
      <YearStandings rankings={recap.rankings} isOver={isOver} onPlayerClick={onPlayerClick} />
      
      {specialists.length > 0 && (
        <Section title="Game Specialists" note={`The best win rate at each game in ${year}, with at least ${INSIGHT_CONFIG.SPECIALIST_MIN_PLAYS} plays.`}>
          <Card>
            {specialists.map(({ game, holders }) => (
              <Row key={game.id}>
                <div className="row-main">
                  <div className="row-title">{game.name}</div>
                  <div className="row-sub">{joinNames(holders.map(h => h.player.name))}</div>
                </div>
                <span className="num" style={{ fontWeight: 600 }}>Won {holders[0].wins} of {holders[0].plays}{holders.length > 1 && ' each'}</span>
              </Row>
            ))}
          </Card>
        </Section>
      )}
      
      {newGames.length > 0 && (
        <Section title="New to the Table" note={`${plural(newGames.length, 'game')} the league hadn't recorded before ${year}.`}>
          <Card>
            {newGames.filter(g => g.count > 1).map(({ game, count }) => (
              <Row key={game.id}>
                <div className="row-main row-title">{game.name}</div>
                <span className="secondary num">{plural(count, 'play')}</span>
              </Row>
            ))}
            {playedOnce.length > 0 && (
              <Row>
                <div className="row-main">
                  <div className="row-title">Played once</div>
                  <div className="row-sub">{joinNames(playedOnce)}</div>
                </div>
              </Row>
            )}
          </Card>
        </Section>
      )}
    </div>
  );
}

function YearInReviewLink({ matches, onYearClick }) {
  const year = useMemo(() => getFeaturedYear(matches), [matches]);
  if (year === null) return null;
  const count = matches.filter(m => getYear(m) === year).length;
  
  return (
    <Card>
      <Row onClick={() => onYearClick(year)}>
        <div className="recap-icon"><CalendarDays size={24} /></div>
        <div className="row-main">
          <div className="row-title">{year} in Review</div>
          <div className="row-sub">Highlights from {count} matches</div>
        </div>
        <ChevronRight size={18} className="chevron" />
      </Row>
    </Card>
  );
}

function HistoryPage({ matches, games, players, onEdit }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [gameFilter, setGameFilter] = useState('all');
  const [playerFilter, setPlayerFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  
  const filteredMatches = useMemo(() => {
    return matches.filter(match => {
      if (gameFilter !== 'all' && match.game_id !== gameFilter) return false;
      if (playerFilter !== 'all' && !match.match_results.some(r => r.player_id === playerFilter)) return false;
      if (dateFrom && match.date_played < dateFrom) return false;
      if (dateTo && match.date_played > dateTo) return false;
      if (searchTerm) {
        const term = searchTerm.toLowerCase();
        const matchesSearch = match.games.name.toLowerCase().includes(term) ||
          match.match_results.some(r => r.players.name.toLowerCase().includes(term));
        if (!matchesSearch) return false;
      }
      return true;
    });
  }, [matches, gameFilter, playerFilter, dateFrom, dateTo, searchTerm]);
  
  return (
    <div className="page">
      <h2 className="page-title">History</h2>
      
      <Card className="card-body">
        <div className="fields">
          <div className="field">
            <label htmlFor="history-search">Search</label>
            <div className="search">
              <Search size={18} />
              <input id="history-search" className="input" type="search" placeholder="Game or player" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
            </div>
          </div>
          
          <div className="field">
            <label htmlFor="history-game">Game</label>
            <select id="history-game" className="input" value={gameFilter} onChange={e => setGameFilter(e.target.value)}>
              <option value="all">All games</option>
              {games.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </div>
          
          <div className="field">
            <label htmlFor="history-player">Player</label>
            <select id="history-player" className="input" value={playerFilter} onChange={e => setPlayerFilter(e.target.value)}>
              <option value="all">All players</option>
              {players.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          
          <div className="field">
            <label htmlFor="history-from">From</label>
            <input id="history-from" className="input" type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
          </div>
          
          <div className="field">
            <label htmlFor="history-to">To</label>
            <input id="history-to" className="input" type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} />
          </div>
        </div>
      </Card>
      
      <Section small title={`Showing ${filteredMatches.length} of ${matches.length} games`}>
        <Card>
          {filteredMatches.length === 0 && <p className="empty">No games match these filters.</p>}
          {filteredMatches.map(match => {
            const sorted = [...match.match_results].sort((a, b) => a.placement - b.placement);
            
            return (
              <Row key={match.id} className={`match${onEdit ? ' editable' : ''}`}>
                <span className="date footnote num">
                  {new Date(match.date_played).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: '2-digit' })}
                </span>
                <div className="row-title">{match.games.name}<GameTags game={match.games} /></div>
                <ol className="finish">
                  {match.games.is_coop && <li className="won">{sorted[0]?.placement === 1 ? 'Won' : 'Lost'}</li>}
                  {sorted.map(r => match.games.is_coop ? (
                    <li key={r.player_id}>{r.players.name}</li>
                  ) : (
                    <li key={r.player_id} className={r.placement === 1 ? 'won' : undefined}>{r.placement}. {r.players.name}</li>
                  ))}
                </ol>
                {onEdit && (
                  <button type="button" className="btn-icon edit" onClick={() => onEdit(match)} aria-label={`Edit ${match.games.name} result`} title="Edit result"><Pencil size={15} /></button>
                )}
              </Row>
            );
          })}
        </Card>
      </Section>
    </div>
  );
}

function GamesPage({ games, players, matches, onAdd }) {
  const gameStats = useMemo(() => {
    const specialists = new Map(getSpecialists(players, matches).map(s => [s.game.id, s.holders]));
    return games.map(game => {
      const gameMatches = matches.filter(m => m.game_id === game.id);
      const playerWins = {};
      gameMatches.forEach(match => {
        match.match_results.forEach(result => {
          if (result.placement === 1) {
            const name = result.players.name;
            playerWins[name] = (playerWins[name] || 0) + 1;
          }
        });
      });
      const sortedWinners = Object.entries(playerWins).sort((a, b) => b[1] - a[1]).slice(0, 3);
      
      // Calculate game weight (impact on scores)
      const gameWeight = getGameMultipliers(game).weight;
      
      return { ...game, timesPlayed: gameMatches.length, lastPlayed: gameMatches[0]?.date_played, topPlayers: sortedWinners, gameWeight, specialists: specialists.get(game.id) || [] };
    }).sort((a, b) => b.timesPlayed - a.timesPlayed);
  }, [games, players, matches]);
  
  return (
    <div className="page">
      <div className="page-head">
        <h2 className="page-title">Games</h2>
        {onAdd && <Button variant="secondary" onClick={onAdd}><Plus size={18} strokeWidth={2.5} />Add Game</Button>}
      </div>
      <Card>
        {gameStats.map(game => (
          <Row key={game.id} style={{ '--inset': '88px' }}>
            {game.image_url ? (
              <img className="thumb" src={game.image_url} alt="" loading="lazy" />
            ) : (
              <div className="thumb thumb-empty"><Gamepad2 size={26} /></div>
            )}
            <div className="row-main">
              <h3 className="row-title" style={{ fontSize: 17 }}>{game.name}<GameTags game={game} /></h3>
              <div className="row-sub facts num">
                <span>{game.duration_minutes} min</span>
                <span>Complexity {game.complexity}</span>
                <span>Rating weight {game.gameWeight.toFixed(2)}×</span>
              </div>
              {game.specialists.length > 0 && (
                <div className="row-sub">
                  {game.specialists.length > 1 ? 'Specialists' : 'Specialist'}: <strong className="specialist">{joinNames(game.specialists.map(s => s.player.name))}</strong> ({Math.round(game.specialists[0].winRate * 100)}% wins)
                </div>
              )}
              {game.topPlayers.length > 0 && (
                <div className="row-sub">
                  Top: {game.topPlayers.map(([name, wins]) => `${name} (${wins} ${wins === 1 ? 'win' : 'wins'})`).join(', ')}
                </div>
              )}
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="row-value">{game.timesPlayed}</div>
              <div className="footnote">{game.timesPlayed === 1 ? 'play' : 'plays'}</div>
            </div>
          </Row>
        ))}
      </Card>
    </div>
  );
}

function AuditPage({ players, matches }) {
  const auditData = useMemo(() => calculateRankings(players, matches), [players, matches]);
  
  return (
    <div className="page">
      <h2 className="page-title">Audit</h2>

      <Section title="Rating Breakdown" note={<>How each current rating is calculated. The league average raw score is {auditData[0]?.leagueAverage.toFixed(2)}.</>}>
        <Card className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th className="left">Player</th>
                <th>Games</th>
                <th>Points</th>
                <th>Potential</th>
                <th>Ratio</th>
                <th>Bonus</th>
                <th>Raw score</th>
                <th>Rating</th>
              </tr>
            </thead>
            <tbody>
              {auditData.map(p => (
                <tr key={p.id}>
                  <td className="left name">{p.name}</td>
                  <td>{p.gamesPlayed}</td>
                  <td>{p.totalPoints.toFixed(2)}</td>
                  <td>{p.totalPotential.toFixed(2)}</td>
                  <td>{(p.pointsRatio * 100).toFixed(1)}%</td>
                  <td>{p.participationBonus.toFixed(2)}</td>
                  <td>{p.rawScore.toFixed(2)}</td>
                  <td style={{ fontWeight: 600, color: p.scaledScore >= 100 ? COLORS.success : COLORS.text }}>{p.scaledScore}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </Section>
      
      <Section title="Match by Match" note="The 20 most recent games and the multipliers they used.">
        <Card className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th className="left">Date</th>
                <th className="left">Game</th>
                <th>Players</th>
                <th className="left">Results</th>
                <th>Base</th>
                <th>Time</th>
                <th>Complexity</th>
                <th>Type</th>
                <th>Recency</th>
              </tr>
            </thead>
            <tbody>
              {matches.slice(0, 20).map(match => {
                const playerCount = match.match_results.length;
                const sorted = [...match.match_results].sort((a, b) => a.placement - b.placement);
                const { time, complexity, gameType } = getGameMultipliers(match.games);
                const recency = getRecencyMultiplier(match.date_played);
                
                return (
                  <tr key={match.id}>
                    <td className="left secondary">{new Date(match.date_played).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: '2-digit' })}</td>
                    <td className="left name">{match.games.name}</td>
                    <td>{playerCount}</td>
                    <td className="left wrap">{sorted.map(r => `${r.placement}. ${r.players.name}`).join(', ')}</td>
                    <td>{getBasePoints(1, playerCount).toFixed(0)}</td>
                    <td>{time.toFixed(2)}</td>
                    <td>{complexity.toFixed(2)}</td>
                    <td>{gameType}</td>
                    <td>{recency.toFixed(2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      </Section>
      
      <Section title="Scoring Formula">
        <Card className="card-body">
          <dl className="formula">
            <dt>Base points</dt><dd>((players − placement + 1) / players)<sup>{SCORING_CONFIG.PLACEMENT_EXPONENT}</sup> × (players / {SCORING_CONFIG.BASELINE_PLAYERS}) × 100</dd>
            <dt>Time</dt><dd>Duration / {SCORING_CONFIG.BASELINE_MINUTES}, so a {SCORING_CONFIG.BASELINE_MINUTES}-minute game is 1.0×</dd>
            <dt>Complexity</dt><dd>0.9 + (BGG complexity × 0.05), kept between 0.9 and 1.15</dd>
            <dt>Game type</dt><dd>Normal 1.0, team 0.75, co-op 0.25</dd>
            <dt>Recency</dt><dd>1.0 for the first year, then falls to 0.25 over the next 3 years</dd>
            <dt>Match points</dt><dd>Base × time × complexity × game type × recency</dd>
            <dt>Potential points</dt><dd>What 1st place would have earned in that match, with every multiplier</dd>
            <dt>Points ratio</dt><dd>Total points ÷ total potential points</dd>
            <dt>Participation bonus</dt><dd>√(games) × {SCORING_CONFIG.PARTICIPATION_MULTIPLIER}</dd>
            <dt>Raw score</dt><dd>(Points ratio × 100) + participation bonus</dd>
            <dt>Rating</dt><dd>(Raw score ÷ league average) × 100</dd>
          </dl>
        </Card>
      </Section>
    </div>
  );
}

// Runs a save once at a time: a second click while it's in flight does nothing.
function useSubmit() {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  
  const run = async (action) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      console.error('Error saving:', err);
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  
  return { busy, error, run };
}

function FormError({ children }) {
  if (!children) return null;
  return <div role="alert" className="notice notice-red">{children}</div>;
}

// Today where the viewer is. toISOString() alone gives the UTC date, which is
// still yesterday during a New Zealand morning.
function getToday() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().split('T')[0];
}

function formatPlace(n) {
  return `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
}

// Adds a result, or edits one when given a match.
function ResultForm({ match, games, players, onSubmit, onDelete, onClose }) {
  // A new result keeps one id for the life of the form, so a retry can't save it twice.
  const [matchId] = useState(() => match?.id ?? crypto.randomUUID());
  const [gameId, setGameId] = useState(match?.game_id ?? '');
  const [datePlayed, setDatePlayed] = useState(match?.date_played ?? getToday);
  const [selectedPlayers, setSelectedPlayers] = useState(() => match ? match.match_results.map(r => r.player_id) : []);
  const [placements, setPlacements] = useState(() => match ? Object.fromEntries(match.match_results.map(r => [r.player_id, r.placement])) : {});
  const [coopWon, setCoopWon] = useState(match?.games.is_coop ? match.match_results.some(r => r.placement === 1) : null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const { busy, error, run } = useSubmit();
  
  const selectedGame = games.find(g => g.id === gameId);
  const isCoop = !!selectedGame?.is_coop;
  const playerCount = selectedPlayers.length;
  
  const handlePlayerToggle = (playerId) => {
    if (selectedPlayers.includes(playerId)) {
      // Clear placements the smaller field no longer has.
      setSelectedPlayers(prev => prev.filter(id => id !== playerId));
      setPlacements(prev => Object.fromEntries(Object.entries(prev).filter(([id, place]) => id !== playerId && place <= playerCount - 1)));
    } else if (playerCount < 8) {
      setSelectedPlayers(prev => [...prev, playerId]);
    }
  };
  
  let missing = null;
  if (!gameId) missing = 'Choose a game.';
  else if (playerCount < 2) missing = 'Choose at least two players.';
  else if (isCoop && coopWon === null) missing = 'Choose whether you won or lost.';
  else if (!isCoop && selectedPlayers.some(id => !placements[id])) missing = 'Set a placement for every player.';
  else if (!isCoop && !selectedPlayers.some(id => placements[id] === 1)) missing = 'Someone needs to be in 1st place.';
  
  const handleSubmit = (e) => {
    e.preventDefault();
    if (missing) return;
    // Co-op games are stored as everyone 1st for a win, everyone 2nd for a loss.
    const placementOf = id => isCoop ? (coopWon ? 1 : 2) : placements[id];
    run(() => onSubmit({ id: matchId, gameId, datePlayed, results: selectedPlayers.map(playerId => ({ playerId, placement: placementOf(playerId) })) }));
  };
  
  return (
    <form onSubmit={handleSubmit} className="form">
      <div className="field">
        <label htmlFor="result-game">Game</label>
        <select id="result-game" className="input" value={gameId} onChange={e => setGameId(e.target.value)} required>
          <option value="">Select a game...</option>
          {games.map(game => <option key={game.id} value={game.id}>{game.name}</option>)}
        </select>
        {selectedGame && <div className="footnote">{selectedGame.duration_minutes} min · Complexity {selectedGame.complexity}{selectedGame.is_coop && ' · Co-op'}{selectedGame.is_team && ' · Team'}</div>}
      </div>
      <div className="field">
        <label htmlFor="result-date">Date played</label>
        <input id="result-date" className="input" type="date" value={datePlayed} onChange={e => setDatePlayed(e.target.value)} required />
      </div>
      <div className="field">
        <div className="label">Players ({playerCount}/8)</div>
        <div className="chips">
          {players.map(player => (
            <button key={player.id} type="button" className="chip" aria-pressed={selectedPlayers.includes(player.id)} onClick={() => handlePlayerToggle(player.id)}>{player.name}</button>
          ))}
        </div>
      </div>
      {isCoop && (
        <div className="field">
          <div className="label">Result</div>
          <div className="chips">
            <button type="button" className="chip" aria-pressed={coopWon === true} onClick={() => setCoopWon(true)}>We won</button>
            <button type="button" className="chip" aria-pressed={coopWon === false} onClick={() => setCoopWon(false)}>We lost</button>
          </div>
        </div>
      )}
      {!isCoop && playerCount > 0 && (
        <div className="field">
          <div className="label">Placements</div>
          <Card>
            {selectedPlayers.map(playerId => {
              const player = players.find(p => p.id === playerId);
              return (
                <Row key={playerId}>
                  <label htmlFor={`place-${playerId}`} className="row-main">{player?.name}</label>
                  <select id={`place-${playerId}`} className="input" style={{ width: 'auto' }} value={placements[playerId] ?? ''} onChange={e => setPlacements(prev => ({ ...prev, [playerId]: Number(e.target.value) }))}>
                    <option value="" disabled>Place...</option>
                    {Array.from({ length: playerCount }, (_, i) => <option key={i + 1} value={i + 1}>{formatPlace(i + 1)}</option>)}
                  </select>
                </Row>
              );
            })}
          </Card>
          <div className="footnote">Tied players can share a placement.</div>
        </div>
      )}
      <FormError>{error}</FormError>
      {confirmingDelete ? (
        <div className="btn-row" ref={el => el?.scrollIntoView({ block: 'nearest' })}>
          <span className="btn-row-note">Delete this result for good?</span>
          <Button variant="secondary" onClick={() => setConfirmingDelete(false)} disabled={busy}>Keep It</Button>
          <Button variant="destructive" onClick={() => run(() => onDelete(match.id))} disabled={busy}>{busy ? 'Deleting…' : 'Delete'}</Button>
        </div>
      ) : (
        <>
          {missing && <p className="footnote form-hint">{missing}</p>}
          <div className="btn-row">
            {onDelete && <Button variant="ghost" className="btn-delete" onClick={() => setConfirmingDelete(true)} disabled={busy}><Trash2 size={17} />Delete</Button>}
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy || !!missing}>{busy ? 'Saving…' : match ? 'Save Changes' : 'Save Result'}</Button>
          </div>
        </>
      )}
    </form>
  );
}

function SignInForm({ onSubmit, onClose }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, run } = useSubmit();
  return (
    <form onSubmit={e => { e.preventDefault(); run(() => onSubmit(email.trim(), password)); }} className="form">
      <p className="section-note">Anyone can view the league. Sign in to add or change results. You'll stay signed in on this device.</p>
      <div className="field">
        <label htmlFor="sign-in-email">Email</label>
        <input id="sign-in-email" className="input" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="sign-in-password">Password</label>
        <input id="sign-in-password" className="input" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required />
      </div>
      <FormError>{error}</FormError>
      <div className="btn-row">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign In'}</Button>
      </div>
    </form>
  );
}

// Who is signed in, and whether they may change data (null while checking).
// This only decides which buttons to show: the database enforces the rule itself.
function useScorekeeper() {
  const [user, setUser] = useState(null);
  const [canEdit, setCanEdit] = useState(null);
  
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, []);
  
  const userId = user?.id;
  useEffect(() => {
    setCanEdit(null);
    if (!userId) return;
    let current = true;
    isScorekeeper(userId)
      .catch(err => { console.error('Error checking scorekeeper access:', err); return false; })
      .then(allowed => { if (current) setCanEdit(allowed); });
    return () => { current = false; };
  }, [userId]);
  
  return { user, canEdit };
}

function AddGameForm({ onSubmit, onClose }) {
  const [name, setName] = useState('');
  const [duration, setDuration] = useState(60);
  const [complexity, setComplexity] = useState(2.0);
  const [isCoop, setIsCoop] = useState(false);
  const [isTeam, setIsTeam] = useState(false);
  const { busy, error, run } = useSubmit();
  
  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    run(() => onSubmit({ name: name.trim(), duration_minutes: duration, complexity, is_coop: isCoop, is_team: isTeam }));
  };
  
  return (
    <form onSubmit={handleSubmit} className="form">
      <div className="field">
        <label htmlFor="game-name">Name</label>
        <input id="game-name" className="input" type="text" value={name} onChange={e => setName(e.target.value)} required placeholder="e.g. Wingspan" />
      </div>
      
      <div className="fields">
        <div className="field">
          <label htmlFor="game-duration">Duration (minutes)</label>
          <input id="game-duration" className="input" type="number" value={duration} onChange={e => setDuration(parseInt(e.target.value) || 60)} min={5} max={480} />
          <div className="footnote">From BGG average playtime</div>
        </div>
        <div className="field">
          <label htmlFor="game-complexity">Complexity (1–5)</label>
          <input id="game-complexity" className="input" type="number" value={complexity} onChange={e => setComplexity(parseFloat(e.target.value) || 2.0)} min={1} max={5} step={0.01} />
          <div className="footnote">From BGG weight rating</div>
        </div>
      </div>
      
      <div className="field">
        <div className="label">Game type</div>
        <Card>
          <label className="row option">
            <span className="row-main">Cooperative <span className="row-sub">0.25× points</span></span>
            <input type="checkbox" checked={isCoop} onChange={e => { setIsCoop(e.target.checked); if (e.target.checked) setIsTeam(false); }} />
          </label>
          <label className="row option">
            <span className="row-main">Team game <span className="row-sub">0.75× points</span></span>
            <input type="checkbox" checked={isTeam} onChange={e => { setIsTeam(e.target.checked); if (e.target.checked) setIsCoop(false); }} />
          </label>
        </Card>
      </div>
      
      <FormError>{error}</FormError>
      <div className="btn-row">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={busy || !name.trim()}>{busy ? 'Adding…' : 'Add Game'}</Button>
      </div>
    </form>
  );
}

export default function App() {
  const [view, setView] = useState('home');
  const [players, setPlayers] = useState([]);
  const [games, setGames] = useState([]);
  const [matches, setMatches] = useState([]);
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [recapYear, setRecapYear] = useState(null);
  const [showAddResult, setShowAddResult] = useState(false);
  const [showAddGame, setShowAddGame] = useState(false);
  const [editingMatch, setEditingMatch] = useState(null);
  const [showSignIn, setShowSignIn] = useState(false);
  const { user, canEdit } = useScorekeeper();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const goTo = (nextView) => { setView(nextView); window.scrollTo(0, 0); };
  const openRecap = (year) => { setRecapYear(year); goTo('recap'); };

  // Fetch all data from Supabase on mount
  useEffect(() => {
    async function fetchData() {
      try {
        setLoading(true);
        
        const [playersData, gamesData, matchesData] = await Promise.all([fetchPlayers(), fetchGames(), fetchMatches()]);
        setPlayers(playersData);
        setGames(gamesData);
        setMatches(matchesData);
      } catch (err) {
        console.error('Error fetching data:', err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    
    fetchData();
  }, []);
  
  // These throw on failure; the form that called them shows the message.
  const closeResultForm = () => { setShowAddResult(false); setEditingMatch(null); };
  
  const handleSaveResult = async (data) => {
    await saveMatch(data);
    setMatches(await fetchMatches());
    closeResultForm();
  };
  
  const handleDeleteResult = async (id) => {
    await deleteMatch(id);
    setMatches(prev => prev.filter(m => m.id !== id));
    closeResultForm();
  };
  
  const handleAddGame = async (data) => {
    const newGame = await createGame(data);
    setGames(prev => [...prev, newGame].sort((a, b) => a.name.localeCompare(b.name)));
    setShowAddGame(false);
  };
  
  // Loading state
  if (loading) {
    return (
      <div className="state" role="status">
        <Loader2 size={32} className="spinner" />
        <p>Loading leaderboard...</p>
      </div>
    );
  }
  
  // Error state
  if (error) {
    return (
      <div className="state" role="alert">
        <AlertTriangle size={40} color={COLORS.warning} />
        <h1>Failed to load data</h1>
        <p>{error}</p>
        <p className="footnote">Check that your Supabase URL and API key are correct in your .env file.</p>
      </div>
    );
  }
  
  return (
    <div className="app">
      <header className="bar">
        <div className="bar-inner">
          <h1 className="brand">The League</h1>
          
          <nav className="tabs glass" aria-label="Main">
            {[
              { id: 'home', label: 'Home', icon: Trophy },
              { id: 'history', label: 'History', icon: History },
              { id: 'players', label: 'Players', icon: Users },
              { id: 'games', label: 'Games', icon: Gamepad2 },
              { id: 'audit', label: 'Audit', icon: Calculator }
            ].map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" className="tab" aria-current={view === id || (id === 'home' && view === 'recap') ? 'page' : undefined} onClick={() => goTo(id)}>
                <Icon size={17} />{label}
              </button>
            ))}
          </nav>
          
          <div className="bar-actions">
            {canEdit && <Button onClick={() => setShowAddResult(true)}><Plus size={18} strokeWidth={2.5} />Add Result</Button>}
            {user
              ? <Button variant="secondary" className="glass btn-round" aria-label="Sign out" title="Sign out" onClick={() => signOut().catch(err => console.error('Error signing out:', err))}><LogOut size={18} /></Button>
              : <Button variant="secondary" className="glass" onClick={() => setShowSignIn(true)}>Sign In</Button>}
          </div>
        </div>
      </header>
      
      <main>
        {user && canEdit === false && (
          <div role="status" className="notice notice-orange">
            You're signed in as {user.email}, but this account isn't on the league's scorekeeper list, so it can't add or change results.
          </div>
        )}
        {view === 'home' && (
          <div className="home">
            <div>
              <Leaderboard players={players} matches={matches} onPlayerClick={setSelectedPlayer} />
              <YearInReviewLink matches={matches} onYearClick={openRecap} />
              <AnnualChampions players={players} matches={matches} onYearClick={openRecap} />
            </div>
            <div>
              <RecentGames matches={matches} />
              <RatingHistoryChart players={players} matches={matches} />
            </div>
          </div>
        )}
        
        {view === 'recap' && (
          <YearInReviewPage players={players} matches={matches} year={recapYear} onYearChange={setRecapYear} onPlayerClick={setSelectedPlayer} onBack={() => goTo('home')} />
        )}
        
        {view === 'history' && <HistoryPage matches={matches} games={games} players={players} onEdit={canEdit ? setEditingMatch : null} />}
        
        {view === 'players' && (
          <div className="page">
            <h2 className="page-title">Players</h2>
            <Card>
              {players.map(player => (
                <Row key={player.id} onClick={() => setSelectedPlayer(player)} style={{ '--inset': '76px' }}>
                  <Avatar name={player.name} url={player.avatar_url} size={48} />
                  <div className="row-main">
                    <div className="row-title">{player.name}</div>
                    <div className="row-sub">{matches.filter(m => m.match_results.some(r => r.player_id === player.id)).length} games</div>
                  </div>
                  <ChevronRight size={18} className="chevron" />
                </Row>
              ))}
            </Card>
          </div>
        )}
        
        {view === 'games' && <GamesPage games={games} players={players} matches={matches} onAdd={canEdit ? () => setShowAddGame(true) : null} />}
        
        {view === 'audit' && <AuditPage players={players} matches={matches} />}
      </main>
      
      <Modal isOpen={showAddResult} onClose={closeResultForm} title="Add Game Result">
        <ResultForm games={games} players={players} onSubmit={handleSaveResult} onClose={closeResultForm} />
      </Modal>
      
      <Modal isOpen={!!editingMatch} onClose={closeResultForm} title="Edit Game Result">
        <ResultForm match={editingMatch} games={games} players={players} onSubmit={handleSaveResult} onDelete={handleDeleteResult} onClose={closeResultForm} />
      </Modal>
      
      <Modal isOpen={showSignIn} onClose={() => setShowSignIn(false)} title="Sign In">
        <SignInForm onSubmit={async (email, password) => { await signIn(email, password); setShowSignIn(false); }} onClose={() => setShowSignIn(false)} />
      </Modal>
      
      <Modal isOpen={showAddGame} onClose={() => setShowAddGame(false)} title="Add New Game">
        <AddGameForm onSubmit={handleAddGame} onClose={() => setShowAddGame(false)} />
      </Modal>
      
      <Modal isOpen={!!selectedPlayer} onClose={() => setSelectedPlayer(null)} title="Player Profile">
        {selectedPlayer && <PlayerProfile player={selectedPlayer} players={players} matches={matches} />}
      </Modal>
    </div>
  );
}
