# 🎲 Board Game Leaderboard

A beautiful, feature-rich leaderboard for tracking your board game group's performance. Built with React + Vite, powered by Supabase, and hosted on Netlify.

![Game Night Leaderboard](https://via.placeholder.com/800x400?text=Game+Night+Leaderboard)

## ✨ Features

- **Dynamic Leaderboard** - Real-time rankings based on a sophisticated scoring system
- **Player Profiles** - Individual stats, game history, best/worst games, and badges
- **Game Library** - All your board games with play history and per-game rankings
- **Rating History** - Visual charts showing performance over time
- **Best Games / Needs Practice** - The games that raise and lower a player's rating most, found by recalculating it without their results at each game (at least 2 plays)
- **Rivalries** - Each player's head-to-head record against everyone else, on their profile
- **Annual Champions** - Yearly awards with no recency decay
- **Year in Review** - Champion, highlights, standings and new games for each year
- **Auto-Generated Summaries** - Fun, readable descriptions of recent games
- **Easy Data Entry** - Simple forms to add new games and results

## 📊 Scoring System

Each match is worth points, and your rating is the share of the available points you won.

| Factor | How it works |
|--------|--------------|
| **Base points** | `((players - placement + 1) / players)^1.25 × (players / 4) × 100` |
| **Duration** | `minutes / 45`, so a 90-minute game counts double a 45-minute one |
| **Complexity** | `0.9 + BGG weight × 0.05`, kept between 0.9× and 1.15× |
| **Game type** | Competitive 1.0×, team 0.75×, co-op 0.25× |
| **Recency** | Full value for 1 year, then a steady fall to 0.25× at 4 years |

**Match points** = base × duration × complexity × game type × recency

**Raw score** = (your points ÷ the points first place would have earned in the same matches) × 100 + √(games played) × 0.5

**Rating** = raw score ÷ league average × 100, so 100 is always an average player.

Ratings are rounded for display, but players are ranked on the unrounded score. Annual champions use the same formula without recency, and need at least 5 games that year. The Audit page in the app shows the working for the current ratings.

## 🚀 Quick Start

### Prerequisites

- Node.js 18+ 
- A [Supabase](https://supabase.com) account (free tier works great)
- A [Netlify](https://netlify.com) account (free tier works great)

### 1. Clone & Install

```bash
git clone <your-repo-url>
cd board-game-leaderboard
npm install
```

### 2. Set Up Supabase

1. Create a new Supabase project at [supabase.com](https://supabase.com)
2. Go to the SQL Editor and run the contents of `supabase/schema.sql`, then each file in `supabase/migrations` in order
3. Add yourself as a scorekeeper (see [Who can change data](#-who-can-change-data))
4. (Optional) Create storage buckets for avatars:
   - Go to Storage → Create bucket → Name: `avatars` → Public bucket
   - Go to Storage → Create bucket → Name: `game-images` → Public bucket

### 3. Configure Environment Variables

```bash
cp .env.example .env
```

Edit `.env` with your Supabase credentials:

```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

Find these in Supabase: Settings → API → Project URL and `anon` key.

### 4. Import Your Existing Data

If you have existing data in Google Sheets:

1. Export your sheet as CSV
2. Edit `scripts/import-data.mjs`:
   - Add your game metadata (duration, complexity, co-op/team flags)
   - Update the column mappings if needed
3. Run the import:

```bash
npm install csv-parse  # One-time dependency
node scripts/import-data.mjs
```

### 5. Run Locally

```bash
npm run dev
```

Visit `http://localhost:5173` to see your leaderboard!

### 6. Deploy to Netlify

**Option A: Via Netlify CLI**
```bash
npm install -g netlify-cli
netlify login
netlify init
netlify deploy --prod
```

**Option B: Via Netlify Dashboard**
1. Push your code to GitHub/GitLab
2. Go to [app.netlify.com](https://app.netlify.com)
3. Click "New site from Git"
4. Connect your repository
5. Build command: `npm run build`
6. Publish directory: `dist`
7. Add environment variables in Site settings → Environment variables

### 7. Keeping the Free Supabase Project Active

Supabase pauses free projects after about a week without enough database activity. `netlify/functions/keep-supabase-active.mjs` prevents this by reading one row every 3 hours. It deploys with the site and uses the same two environment variables.

To check it, open **Functions** in the Netlify dashboard, select `keep-supabase-active`, and click **Run now**. The log should say `Supabase read succeeded`. Supabase doesn't guarantee that a free project will never be paused; only its paid plans do.

## 🔒 Who Can Change Data

Anyone can view the league. Only scorekeepers can add games, or add, edit and delete results. The database enforces this, not just the site.

To add a scorekeeper:

1. In Supabase, go to Authentication → Users → Add user → Create new user. Enter an email and password, and tick **Auto Confirm User**.
2. In the SQL Editor, run this with their email:

```sql
INSERT INTO scorekeepers (user_id)
SELECT id FROM auth.users WHERE email = 'name@example.com';
```

They can then use **Sign in** on the site. You can give each person their own login or share one. To remove someone, delete their row from `scorekeepers`.

## 📁 Project Structure

```
board-game-leaderboard/
├── src/
│   ├── App.jsx           # Main React application
│   ├── main.jsx          # React entry point
│   ├── styles.css        # Colours, type and layout
│   └── lib/
│       ├── scoring.js       # Scoring algorithm (all of it)
│       ├── insights.js      # Rivalries, game impact and yearly recap
│       ├── insights.test.js # Tests: npm test
│       ├── scoring.test.js  # Tests: npm test
│       └── supabase.js   # Database client & helpers
├── netlify/
│   └── functions/
│       └── keep-supabase-active.mjs  # Scheduled database read
├── supabase/
│   ├── schema.sql        # Database tables
│   └── migrations/       # Changes to run after schema.sql, in order
├── scripts/
│   └── import-data.mjs   # Data import script
├── index.html            # HTML entry point
├── vite.config.js        # Vite configuration
├── netlify.toml          # Netlify configuration
└── package.json
```

## 🎨 Customization

### Adjusting the Scoring System

Edit `SCORING_CONFIG` at the top of `src/lib/scoring.js`, then run `npm test`. Every screen picks up the change.

### Adding New Badge Types

Badges are stored in the `badges` table. You can create them programmatically:

```javascript
await supabase.from('badges').insert({
  player_id: 'player-uuid',
  badge_type: 'annual_champion',
  badge_year: 2024,
  description: '2024 Annual Champion'
});
```

### Changing the Color Scheme

Colours are CSS variables at the top of `src/styles.css`:

```css
--accent: #0066CC;       /* links and selected tabs */
--accent-fill: #0066CC;  /* filled buttons */
--bg: #F2F2F7;           /* page background */
```

## 🔧 API Reference

### Supabase Tables

| Table | Description |
|-------|-------------|
| `players` | Player profiles (id, name, avatar_url) |
| `games` | Board game definitions (name, duration, complexity, is_coop, is_team) |
| `matches` | Individual game sessions (game_id, date_played) |
| `match_results` | Player placements per match (match_id, player_id, placement) |
| `badges` | Player achievements (not shown in the app yet) |
| `scorekeepers` | Users who may change data |

### Key Functions

```javascript
import { calculateRankings, calculateYear, scoreMatch } from './lib/scoring';

calculateRankings(players, matches);    // Overall standings, best first
calculateYear(players, matches, 2026);  // { champion, runnerUp, rankings, ... }
scoreMatch(match);                      // Each player's points for one match
```

## 🐛 Troubleshooting

**"Invalid API key" error**
- Make sure your `.env` file has the correct Supabase credentials
- Restart the dev server after changing `.env`

**Data not showing up**
- Check the Supabase dashboard to verify data was imported
- Check browser console for any API errors
- Ensure RLS policies are set up (run the schema.sql completely)

**Charts not rendering**
- Make sure you have at least 2 months of data
- Check that matches have valid dates

## 📝 License

MIT License - feel free to use this for your own game group!

## 🙏 Credits

- Built with [React](https://react.dev) + [Vite](https://vitejs.dev)
- Database by [Supabase](https://supabase.com)
- Hosting by [Netlify](https://netlify.com)
- Icons by [Lucide](https://lucide.dev)
- Charts by [Recharts](https://recharts.org)

---

Made with ❤️ for board game enthusiasts everywhere.
