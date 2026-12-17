export const CATALOG = {
  pack_starter: { title: 'Стартовый набор', price: 149, crystals: 250, items: { hammer: 3, bomb: 3, shuffle: 2, rainbow: 1 }, chests: 1 },
  pack_adventurer: { title: 'Набор путника', price: 349, crystals: 650, items: { hammer: 5, bomb: 5, shuffle: 3, rainbow: 2 }, chests: 2 },
  pack_royal: { title: 'Королевский набор', price: 999, crystals: 1700, items: { hammer: 10, bomb: 10, shuffle: 6, rainbow: 4 }, chests: 3 },
  crystals_100: { title: 'Горсть кристаллов', price: 99, crystals: 100 },
  crystals_330: { title: 'Мешочек кристаллов', price: 299, crystals: 330 },
  crystals_700: { title: 'Сундучок кристаллов', price: 599, crystals: 700 },
  crystals_1200: { title: 'Ларец кристаллов', price: 899, crystals: 1200 },
  crystals_2800: { title: 'Сокровищница', price: 1890, crystals: 2800 }
};
export const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
export async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, '0')).join('');
}
export async function authorized(request, env, playerId) {
  const token = request.headers.get('X-Player-Token') || '';
  if (!/^[a-f0-9]{64}$/.test(token)) return false;
  const row = await env.DB.prepare('SELECT token_hash FROM players WHERE player_id = ?').bind(playerId).first();
  if (!row) return false;
  const supplied = await sha256(token);
  return supplied === row.token_hash;
}
export function db(env) { if (!env.DB) throw new Error('D1 binding DB is missing'); return env.DB; }
