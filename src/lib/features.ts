/**
 * Features switched on or off in code rather than from the admin panel.
 *
 * The office Christmas games (`/xmas`) were a one-off for the 2026 party. They stay in the code base
 * so they can be brought back next year, but while this is false the pages and API routes answer
 * 404 and the admin panel shows the buttons disabled. Set it to true (and restore the audio files in
 * `public/xmas/music`, which are kept out of git) to run them again.
 */
export const XMAS_ENABLED = false

/** What an `/api/xmas/*` route answers while the Christmas games are off. */
export function xmasOff(): Response {
  return Response.json({ error: 'The Christmas games are turned off' }, { status: 404 })
}
