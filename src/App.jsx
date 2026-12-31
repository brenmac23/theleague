import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Trophy, Users, Gamepad2, Plus, ChevronRight, History, X, Search, Loader2, Calculator, AlertTriangle } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { createClient } from '@supabase/supabase-js';

// Initialize Supabase client
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Placeholder while loading

const SCORING_CONFIG = {
  PLACEMENT_EXPONENT: 1.25,  // Higher = more reward for winning
  BASELINE_PLAYERS: 4,       // 4-player game is the baseline
  PARTICIPATION_MULTIPLIER: 1  // sqrt(games) × this value
};

function calculateMatchPoints({ placement, playerCount, durationMinutes, complexity, isCoop, isTeam, datePlayed, includeRecency = true, referenceDate = null }) {
  // New formula: (proportion of field beaten)^1.25 * (players/4) * 100
  const proportionBeaten = (playerCount - placement + 1) / playerCount;
  const basePoints = Math.pow(proportionBeaten, SCORING_CONFIG.PLACEMENT_EXPONENT) * (playerCount / SCORING_CONFIG.BASELINE_PLAYERS) * 100;
  
  const timeMult = durationMinutes / 45;
  const complexityMult = Math.max(0.9, Math.min(1.15, 0.9 + complexity * 0.05));
  const gameTypeMult = isCoop ? 0.25 : isTeam ? 0.75 : 1.0;
  
  let recencyMult = 1.0;
  if (includeRecency) {
    const refDate = referenceDate || new Date();
    const daysSince = Math.floor((refDate - new Date(datePlayed)) / (1000 * 60 * 60 * 24));
    if (daysSince > 365 * 4) recencyMult = 0.25;
    else if (daysSince > 365) {
      const decayProgress = (daysSince - 365) / (365 * 3);
      recencyMult = 1.0 - decayProgress * 0.75;
    }
  }
  
  return basePoints * timeMult * complexityMult * gameTypeMult * recencyMult;
}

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

// Colour tokens. The values, light and dark, live in styles.css.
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

function Button({ children, variant = 'primary', className = '', ...rest }) {
  return <button className={`btn btn-${variant} ${className}`} {...rest}>{children}</button>;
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
  const rankings = useMemo(() => {
    const playerScores = {};
    players.forEach(p => { playerScores[p.id] = { player: p, totalPoints: 0, totalPotential: 0, games: 0 }; });
    
    matches.forEach(match => {
      const playerCount = match.match_results.length;
      // Calculate potential (1st place) points for this match
      const potentialPoints = calculateMatchPoints({ placement: 1, playerCount, durationMinutes: match.games.duration_minutes, complexity: parseFloat(match.games.complexity), isCoop: match.games.is_coop, isTeam: match.games.is_team, datePlayed: match.date_played, includeRecency: true });
      
      match.match_results.forEach(result => {
        if (playerScores[result.player_id]) {
          const points = calculateMatchPoints({ placement: result.placement, playerCount, durationMinutes: match.games.duration_minutes, complexity: parseFloat(match.games.complexity), isCoop: match.games.is_coop, isTeam: match.games.is_team, datePlayed: match.date_played, includeRecency: true });
          playerScores[result.player_id].totalPoints += points;
          playerScores[result.player_id].totalPotential += potentialPoints;
          playerScores[result.player_id].games++;
        }
      });
    });
    
    // Calculate raw scores: points earned as ratio of potential + participation bonus
    const rawScores = Object.values(playerScores)
      .filter(ps => ps.games > 0)
      .map(ps => {
        const pointsRatio = ps.totalPoints / ps.totalPotential; // What % of potential points earned
        const participationBonus = Math.sqrt(ps.games) * SCORING_CONFIG.PARTICIPATION_MULTIPLIER;
        return { ...ps.player, pointsRatio, participationBonus, rawScore: (pointsRatio * 100) + participationBonus, gamesPlayed: ps.games, totalPoints: ps.totalPoints, totalPotential: ps.totalPotential };
      });
    
    // Calculate league average
    const totalRawScore = rawScores.reduce((sum, p) => sum + p.rawScore, 0);
    const leagueAverage = rawScores.length > 0 ? totalRawScore / rawScores.length : 1;
    
    // Scale to 100 = average (like wRC+)
    return rawScores
      .map(p => ({ ...p, scaledScore: Math.round((p.rawScore / leagueAverage) * 100) }))
      .sort((a, b) => b.scaledScore - a.scaledScore);
  }, [players, matches]);
  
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
      
      // Calculate scores for each player as of this date
      const playerScores = {};
      players.forEach(p => { playerScores[p.id] = { totalPoints: 0, totalPotential: 0, games: 0 }; });
      
      matchesToDate.forEach(match => {
        const playerCount = match.match_results.length;
        // Calculate potential (1st place) points for this match
        const potentialPoints = calculateMatchPoints({
          placement: 1,
          playerCount,
          durationMinutes: match.games.duration_minutes,
          complexity: parseFloat(match.games.complexity),
          isCoop: match.games.is_coop,
          isTeam: match.games.is_team,
          datePlayed: match.date_played,
          includeRecency: true,
          referenceDate
        });
        
        match.match_results.forEach(result => {
          if (playerScores[result.player_id]) {
            const points = calculateMatchPoints({
              placement: result.placement,
              playerCount,
              durationMinutes: match.games.duration_minutes,
              complexity: parseFloat(match.games.complexity),
              isCoop: match.games.is_coop,
              isTeam: match.games.is_team,
              datePlayed: match.date_played,
              includeRecency: true,
              referenceDate
            });
            playerScores[result.player_id].totalPoints += points;
            playerScores[result.player_id].totalPotential += potentialPoints;
            playerScores[result.player_id].games++;
          }
        });
      });
      
      // Calculate raw scores: points earned as ratio of potential + participation bonus
      const rawScores = Object.entries(playerScores)
        .filter(([_, data]) => data.games > 0)
        .map(([id, data]) => {
          const pointsRatio = data.totalPoints / data.totalPotential;
          const participationBonus = Math.sqrt(data.games) * SCORING_CONFIG.PARTICIPATION_MULTIPLIER;
          return { id, rawScore: (pointsRatio * 100) + participationBonus, games: data.games };
        });
      
      // Calculate league average and scale to 100
      const totalRawScore = rawScores.reduce((sum, p) => sum + p.rawScore, 0);
      const leagueAverage = rawScores.length > 0 ? totalRawScore / rawScores.length : 1;
      
      const entry = { month: monthKey };
      players.forEach(p => {
        const playerData = rawScores.find(r => r.id === p.id);
        // Only display score once player has 10+ games (let rating stabilize)
        entry[p.name] = (playerData && playerData.games >= 10) ? Math.round((playerData.rawScore / leagueAverage) * 100) : null;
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

function PlayerProfile({ player, matches, games, onClose }) {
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
    const yearSet = new Set(matches.map(m => new Date(m.date_played).getFullYear()));
    // Exclude current year - champion only crowned after year ends
    return [...yearSet].filter(y => y < currentYear).sort((a, b) => b - a);
  }, [matches, currentYear]);
  
  const champions = useMemo(() => {
    return years.map(year => {
      const yearMatches = matches.filter(m => new Date(m.date_played).getFullYear() === year);
      const playerScores = {};
      players.forEach(p => { playerScores[p.id] = { player: p, totalPoints: 0, totalPotential: 0, games: 0 }; });
      
      yearMatches.forEach(match => {
        const playerCount = match.match_results.length;
        const potentialPoints = calculateMatchPoints({ placement: 1, playerCount, durationMinutes: match.games.duration_minutes, complexity: parseFloat(match.games.complexity), isCoop: match.games.is_coop, isTeam: match.games.is_team, datePlayed: match.date_played, includeRecency: false });
        
        match.match_results.forEach(result => {
          if (playerScores[result.player_id]) {
            const points = calculateMatchPoints({ placement: result.placement, playerCount, durationMinutes: match.games.duration_minutes, complexity: parseFloat(match.games.complexity), isCoop: match.games.is_coop, isTeam: match.games.is_team, datePlayed: match.date_played, includeRecency: false });
            playerScores[result.player_id].totalPoints += points;
            playerScores[result.player_id].totalPotential += potentialPoints;
            playerScores[result.player_id].games++;
          }
        });
      });
      
      const rawScores = Object.values(playerScores).filter(ps => ps.games > 0).map(ps => {
        const pointsRatio = ps.totalPoints / ps.totalPotential;
        const participationBonus = Math.sqrt(ps.games) * SCORING_CONFIG.PARTICIPATION_MULTIPLIER;
        return { ...ps.player, pointsRatio, participationBonus, rawScore: (pointsRatio * 100) + participationBonus, gamesPlayed: ps.games };
      });
      
      const totalRawScore = rawScores.reduce((sum, p) => sum + p.rawScore, 0);
      const leagueAverage = rawScores.length > 0 ? totalRawScore / rawScores.length : 1;
      
      const rankings = rawScores
        .map(p => ({ ...p, scaledScore: Math.round((p.rawScore / leagueAverage) * 100) }))
        .sort((a, b) => b.scaledScore - a.scaledScore);
      
      // Only players with 5+ games qualify for champion
      const qualifiedRankings = rankings.filter(p => p.gamesPlayed >= 5);
      const champion = qualifiedRankings[0] || null;
      const runnerUp = qualifiedRankings[1] || null;
      
      return { year, champion, runnerUp, rankings, matchCount: yearMatches.length };
    });
  }, [years, players, matches]);
  
  // Filter out years with no qualified champion
  const validChampions = champions.filter(c => c.champion !== null);
  
  if (validChampions.length === 0) {
    return null;
  }
  
  return (
    <Section title="Annual Champions">
      <Card>
        {validChampions.map(({ year, champion, runnerUp, rankings, matchCount }) => (
          <Row key={year} onClick={() => onYearClick && onYearClick({ year, rankings, matchCount })} style={{ '--inset': '132px' }}>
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

function YearDetailModal({ yearData, onClose }) {
  if (!yearData) return null;
  
  const { year, rankings, matchCount } = yearData;
  const MIN_GAMES_TO_QUALIFY = 5;
  
  // Sort: qualified players first (by score), then unqualified (by score)
  const sortedRankings = [...rankings].sort((a, b) => {
    const aQualified = a.gamesPlayed >= MIN_GAMES_TO_QUALIFY;
    const bQualified = b.gamesPlayed >= MIN_GAMES_TO_QUALIFY;
    if (aQualified && !bQualified) return -1;
    if (!aQualified && bQualified) return 1;
    return b.scaledScore - a.scaledScore;
  });
  
  return (
    <Section small title={`${matchCount} games played`} note={`Players need ${MIN_GAMES_TO_QUALIFY} or more games to qualify.`}>
      <Card>
        {sortedRankings.map(player => {
          const qualified = player.gamesPlayed >= MIN_GAMES_TO_QUALIFY;
          const qualifiedIdx = qualified ? rankings.filter(p => p.gamesPlayed >= MIN_GAMES_TO_QUALIFY).findIndex(p => p.id === player.id) : -1;
          
          return (
            <Row key={player.id} style={{ '--inset': '110px' }}>
              <RankBadge rank={qualified ? qualifiedIdx + 1 : '–'} />
              <Avatar name={player.name} url={player.avatar_url} size={40} />
              <div className="row-main">
                <div className="row-title">{player.name}</div>
                <div className="row-sub">{qualifiedIdx === 0 && 'Champion · '}{player.gamesPlayed} {player.gamesPlayed === 1 ? 'game' : 'games'}{!qualified && ' · Not qualified'}</div>
              </div>
              <div className={`row-value ${!qualified ? 'secondary' : player.scaledScore >= 100 ? 'above' : ''}`}>{player.scaledScore}</div>
            </Row>
          );
        })}
      </Card>
    </Section>
  );
}

function HistoryPage({ matches, games, players }) {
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
              <Row key={match.id} className="match">
                <span className="date footnote num">
                  {new Date(match.date_played).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: '2-digit' })}
                </span>
                <div className="row-title">{match.games.name}<GameTags game={match.games} /></div>
                <ol className="finish">
                  {sorted.map(r => (
                    <li key={r.player_id} className={r.placement === 1 ? 'won' : undefined}>{r.placement}. {r.players.name}</li>
                  ))}
                </ol>
              </Row>
            );
          })}
        </Card>
      </Section>
    </div>
  );
}

function GamesPage({ games, matches }) {
  const gameStats = useMemo(() => {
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
      const timeMult = game.duration_minutes / 45;
      const complexityMult = Math.max(0.9, Math.min(1.15, 0.9 + parseFloat(game.complexity) * 0.05));
      const typeMult = game.is_coop ? 0.25 : game.is_team ? 0.75 : 1.0;
      const gameWeight = timeMult * complexityMult * typeMult;
      
      return { ...game, timesPlayed: gameMatches.length, lastPlayed: gameMatches[0]?.date_played, topPlayers: sortedWinners, gameWeight };
    }).sort((a, b) => b.timesPlayed - a.timesPlayed);
  }, [games, matches]);
  
  return (
    <div className="page">
      <h2 className="page-title">Games</h2>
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
  const auditData = useMemo(() => {
    // Calculate current standings with full breakdown
    const playerScores = {};
    players.forEach(p => { playerScores[p.id] = { player: p, totalPoints: 0, totalPotential: 0, games: 0, matchDetails: [] }; });
    
    matches.forEach(match => {
      const playerCount = match.match_results.length;
      const timeMult = match.games.duration_minutes / 45;
      const complexityMult = Math.max(0.9, Math.min(1.15, 0.9 + parseFloat(match.games.complexity) * 0.05));
      const gameTypeMult = match.games.is_coop ? 0.25 : match.games.is_team ? 0.75 : 1.0;
      const daysSince = Math.floor((new Date() - new Date(match.date_played)) / (1000 * 60 * 60 * 24));
      let recencyMult = 1.0;
      if (daysSince > 365 * 4) recencyMult = 0.25;
      else if (daysSince > 365) recencyMult = 1.0 - ((daysSince - 365) / (365 * 3)) * 0.75;
      
      // Calculate potential (1st place) points for this match
      const potentialBase = Math.pow(1, SCORING_CONFIG.PLACEMENT_EXPONENT) * (playerCount / SCORING_CONFIG.BASELINE_PLAYERS) * 100;
      const potentialPoints = potentialBase * timeMult * complexityMult * gameTypeMult * recencyMult;
      
      match.match_results.forEach(result => {
        if (playerScores[result.player_id]) {
          const proportionBeaten = (playerCount - result.placement + 1) / playerCount;
          const basePoints = Math.pow(proportionBeaten, SCORING_CONFIG.PLACEMENT_EXPONENT) * (playerCount / SCORING_CONFIG.BASELINE_PLAYERS) * 100;
          const points = basePoints * timeMult * complexityMult * gameTypeMult * recencyMult;
          
          playerScores[result.player_id].totalPoints += points;
          playerScores[result.player_id].totalPotential += potentialPoints;
          playerScores[result.player_id].games++;
          playerScores[result.player_id].matchDetails.push({
            matchId: match.id,
            date: match.date_played,
            game: match.games.name,
            placement: result.placement,
            playerCount,
            basePoints: basePoints.toFixed(2),
            potentialPoints: potentialPoints.toFixed(2),
            timeMult: timeMult.toFixed(3),
            complexityMult: complexityMult.toFixed(3),
            gameTypeMult,
            recencyMult: recencyMult.toFixed(3),
            finalPoints: points.toFixed(2)
          });
        }
      });
    });
    
    const rawScores = Object.values(playerScores).filter(ps => ps.games > 0).map(ps => {
      const pointsRatio = ps.totalPoints / ps.totalPotential;
      const participationBonus = Math.sqrt(ps.games) * SCORING_CONFIG.PARTICIPATION_MULTIPLIER;
      return { ...ps, pointsRatio, participationBonus, rawScore: (pointsRatio * 100) + participationBonus };
    });
    
    const totalRawScore = rawScores.reduce((sum, p) => sum + p.rawScore, 0);
    const leagueAverage = rawScores.length > 0 ? totalRawScore / rawScores.length : 1;
    
    return rawScores.map(p => ({
      ...p,
      leagueAverage,
      scaledScore: Math.round((p.rawScore / leagueAverage) * 100)
    })).sort((a, b) => b.scaledScore - a.scaledScore);
  }, [players, matches]);
  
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
                <tr key={p.player.id}>
                  <td className="left name">{p.player.name}</td>
                  <td>{p.games}</td>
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
                const timeMult = match.games.duration_minutes / 45;
                const complexityMult = Math.max(0.9, Math.min(1.15, 0.9 + parseFloat(match.games.complexity) * 0.05));
                const gameTypeMult = match.games.is_coop ? 0.25 : match.games.is_team ? 0.75 : 1.0;
                const daysSince = Math.floor((new Date() - new Date(match.date_played)) / (1000 * 60 * 60 * 24));
                let recencyMult = 1.0;
                if (daysSince > 365 * 4) recencyMult = 0.25;
                else if (daysSince > 365) recencyMult = 1.0 - ((daysSince - 365) / (365 * 3)) * 0.75;
                
                return (
                  <tr key={match.id}>
                    <td className="left secondary">{new Date(match.date_played).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: '2-digit' })}</td>
                    <td className="left name">{match.games.name}</td>
                    <td>{playerCount}</td>
                    <td className="left wrap">{sorted.map(r => `${r.placement}. ${r.players.name}`).join(', ')}</td>
                    <td>{(100 * playerCount / SCORING_CONFIG.BASELINE_PLAYERS).toFixed(0)}</td>
                    <td>{timeMult.toFixed(2)}</td>
                    <td>{complexityMult.toFixed(2)}</td>
                    <td>{gameTypeMult}</td>
                    <td>{recencyMult.toFixed(2)}</td>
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
            <dt>Time</dt><dd>Duration / 45, so a 45-minute game is 1.0×</dd>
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

function AddResultForm({ games, players, onSubmit, onClose }) {
  const [gameId, setGameId] = useState('');
  const [datePlayed, setDatePlayed] = useState(new Date().toISOString().split('T')[0]);
  const [selectedPlayers, setSelectedPlayers] = useState([]);
  const [placements, setPlacements] = useState({});
  
  const selectedGame = games.find(g => g.id === gameId);
  
  const handlePlayerToggle = (playerId) => {
    if (selectedPlayers.includes(playerId)) {
      setSelectedPlayers(prev => prev.filter(id => id !== playerId));
      setPlacements(prev => { const next = { ...prev }; delete next[playerId]; return next; });
    } else if (selectedPlayers.length < 8) {
      setSelectedPlayers(prev => [...prev, playerId]);
      setPlacements(prev => ({ ...prev, [playerId]: 1 }));
    }
  };
  
  const handleSubmit = (e) => {
    e.preventDefault();
    if (!gameId || selectedPlayers.length < 2) return;
    onSubmit({ gameId, datePlayed, results: selectedPlayers.map(playerId => ({ playerId, placement: placements[playerId] })) });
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
        <div className="label">Players ({selectedPlayers.length}/8)</div>
        <div className="chips">
          {players.map(player => (
            <button key={player.id} type="button" className="chip" aria-pressed={selectedPlayers.includes(player.id)} onClick={() => handlePlayerToggle(player.id)}>
              {player.name}
            </button>
          ))}
        </div>
      </div>
      {selectedPlayers.length > 0 && (
        <div className="field">
          <div className="label">Placements</div>
          <Card>
            {selectedPlayers.map(playerId => {
              const player = players.find(p => p.id === playerId);
              return (
                <Row key={playerId}>
                  <span className="row-main">{player.name}</span>
                  <select className="input" style={{ width: 'auto' }} aria-label={`${player.name}'s placement`} value={placements[playerId]} onChange={e => setPlacements(prev => ({ ...prev, [playerId]: parseInt(e.target.value) }))}>
                    {[...Array(selectedPlayers.length)].map((_, i) => <option key={i + 1} value={i + 1}>{i + 1}{i === 0 ? 'st' : i === 1 ? 'nd' : i === 2 ? 'rd' : 'th'}</option>)}
                  </select>
                </Row>
              );
            })}
          </Card>
        </div>
      )}
      <div className="btn-row">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={!gameId || selectedPlayers.length < 2}>Save Result</Button>
      </div>
    </form>
  );
}

function AddGameForm({ onSubmit, onClose }) {
  const [name, setName] = useState('');
  const [duration, setDuration] = useState(60);
  const [complexity, setComplexity] = useState(2.0);
  const [isCoop, setIsCoop] = useState(false);
  const [isTeam, setIsTeam] = useState(false);
  
  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSubmit({ name: name.trim(), duration_minutes: duration, complexity, is_coop: isCoop, is_team: isTeam });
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
      
      <div className="btn-row">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={!name.trim()}>Add Game</Button>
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
  const [selectedYear, setSelectedYear] = useState(null);
  const [showAddResult, setShowAddResult] = useState(false);
  const [showAddGame, setShowAddGame] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Fetch all data from Supabase on mount
  useEffect(() => {
    async function fetchData() {
      try {
        setLoading(true);
        
        // Fetch players
        const { data: playersData, error: playersError } = await supabase
          .from('players')
          .select('*')
          .order('name');
        if (playersError) throw playersError;
        
        // Fetch games
        const { data: gamesData, error: gamesError } = await supabase
          .from('games')
          .select('*')
          .order('name');
        if (gamesError) throw gamesError;
        
        // Fetch matches with related data
        const { data: matchesData, error: matchesError } = await supabase
          .from('matches')
          .select(`
            *,
            games (*),
            match_results (
              *,
              players (*)
            )
          `)
          .order('date_played', { ascending: false })
          .order('match_number', { ascending: false });
        if (matchesError) throw matchesError;
        
        setPlayers(playersData || []);
        setGames(gamesData || []);
        setMatches(matchesData || []);
      } catch (err) {
        console.error('Error fetching data:', err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    
    fetchData();
  }, []);
  
  const handleAddResult = async (data) => {
    try {
      // Insert match
      const { data: newMatch, error: matchError } = await supabase
        .from('matches')
        .insert({
          game_id: data.gameId,
          date_played: data.datePlayed
        })
        .select()
        .single();
      
      if (matchError) throw matchError;
      
      // Insert match results
      const matchResults = data.results.map(r => ({
        match_id: newMatch.id,
        player_id: r.playerId,
        placement: r.placement
      }));
      
      const { error: resultsError } = await supabase
        .from('match_results')
        .insert(matchResults);
      
      if (resultsError) throw resultsError;
      
      // Refetch matches to get the complete data with joins
      const { data: updatedMatches } = await supabase
        .from('matches')
        .select(`
          *,
          games (*),
          match_results (
            *,
            players (*)
          )
        `)
        .order('date_played', { ascending: false })
        .order('match_number', { ascending: false });
      
      setMatches(updatedMatches || []);
      setShowAddResult(false);
    } catch (err) {
      console.error('Error adding result:', err);
      alert('Failed to add result: ' + err.message);
    }
  };
  
  const handleAddGame = async (data) => {
    try {
      const { data: newGame, error } = await supabase
        .from('games')
        .insert({
          name: data.name,
          duration_minutes: data.duration_minutes,
          complexity: data.complexity,
          is_coop: data.is_coop,
          is_team: data.is_team
        })
        .select()
        .single();
      
      if (error) throw error;
      
      setGames(prev => [...prev, newGame].sort((a, b) => a.name.localeCompare(b.name)));
      setShowAddGame(false);
    } catch (err) {
      console.error('Error adding game:', err);
      alert('Failed to add game: ' + err.message);
    }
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
              <button key={id} type="button" className="tab" aria-current={view === id ? 'page' : undefined} onClick={() => { setView(id); window.scrollTo(0, 0); }}>
                <Icon size={17} />{label}
              </button>
            ))}
          </nav>
          
          <div className="bar-actions">
            <Button variant="secondary" className="glass" onClick={() => setShowAddGame(true)}>Add Game</Button>
            <Button onClick={() => setShowAddResult(true)}><Plus size={18} strokeWidth={2.5} />Add Result</Button>
          </div>
        </div>
      </header>
      
      <main>
        {view === 'home' && (
          <div className="home">
            <div>
              <Leaderboard players={players} matches={matches} onPlayerClick={setSelectedPlayer} />
              <AnnualChampions players={players} matches={matches} onYearClick={setSelectedYear} />
            </div>
            <div>
              <RecentGames matches={matches} />
              <RatingHistoryChart players={players} matches={matches} />
            </div>
          </div>
        )}
        
        {view === 'history' && <HistoryPage matches={matches} games={games} players={players} />}
        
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
        
        {view === 'games' && <GamesPage games={games} matches={matches} />}
        
        {view === 'audit' && <AuditPage players={players} matches={matches} />}
      </main>
      
      <Modal isOpen={showAddResult} onClose={() => setShowAddResult(false)} title="Add Game Result">
        <AddResultForm games={games} players={players} onSubmit={handleAddResult} onClose={() => setShowAddResult(false)} />
      </Modal>
      
      <Modal isOpen={showAddGame} onClose={() => setShowAddGame(false)} title="Add New Game">
        <AddGameForm onSubmit={handleAddGame} onClose={() => setShowAddGame(false)} />
      </Modal>
      
      <Modal isOpen={!!selectedPlayer} onClose={() => setSelectedPlayer(null)} title="Player Profile">
        {selectedPlayer && <PlayerProfile player={selectedPlayer} matches={matches} games={games} onClose={() => setSelectedPlayer(null)} />}
      </Modal>
      
      <Modal isOpen={!!selectedYear} onClose={() => setSelectedYear(null)} title={`${selectedYear?.year} Season`}>
        {selectedYear && <YearDetailModal yearData={selectedYear} onClose={() => setSelectedYear(null)} />}
      </Modal>
    </div>
  );
}
