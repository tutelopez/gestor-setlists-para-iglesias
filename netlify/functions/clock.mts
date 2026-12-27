/**
 * Netlify Function (v2): the time of the server in milliseconds, so that the metronome beats at
 * once on every device. It says nothing about the team, so it asks for no session.
 */
export default (req: Request) => {
  const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
  if (req.method !== 'GET') return new Response(null, { status: 405, headers });
  return new Response(String(Date.now()), { headers });
};
