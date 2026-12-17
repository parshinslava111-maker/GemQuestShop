import { json, sha256, db } from '../../_shared.js';
export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json();
    const playerId = String(body.player_id || '');
    const token = String(body.player_token || '');
    if (!/^[a-f0-9]{32}$/.test(playerId) || !/^[a-f0-9]{64}$/.test(token)) return json({ error: 'Invalid player credentials' }, 400);
    const hash = await sha256(token);
    await db(env).prepare('INSERT OR IGNORE INTO players (player_id, token_hash, created_at) VALUES (?, ?, ?)').bind(playerId, hash, new Date().toISOString()).run();
    const row = await db(env).prepare('SELECT token_hash FROM players WHERE player_id = ?').bind(playerId).first();
    if (!row || row.token_hash !== hash) return json({ error: 'Player profile already registered on another device' }, 409);
    return json({ ok: true });
  } catch (e) { return json({ error: 'Registration unavailable', detail: String(e.message || e) }, 503); }
}
