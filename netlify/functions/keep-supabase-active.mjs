// Supabase pauses free projects after about a week without enough database
// activity. This scheduled function makes a small read a few times a day so the
// site stays up between game nights.
// https://supabase.com/docs/guides/platform/free-project-pausing
//
// It uses the same public settings as the site, so it needs no extra setup.
// Netlify only runs the schedule on the published site, not on deploy previews.

export default async () => {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error('VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be set in Netlify and available to functions');
  }

  const response = await fetch(new URL('/rest/v1/matches?select=id&limit=1', url), {
    headers: { apikey: key },
    signal: AbortSignal.timeout(20_000),
  });

  // Throwing makes the run show up as an error in Netlify's function logs.
  if (!response.ok) {
    throw new Error(`Supabase read failed: ${response.status} ${await response.text()}`);
  }

  const rows = await response.json();
  console.log(`Supabase read succeeded (${rows.length} row returned)`);
};

export const config = {
  schedule: '0 */3 * * *', // every 3 hours, UTC
};
