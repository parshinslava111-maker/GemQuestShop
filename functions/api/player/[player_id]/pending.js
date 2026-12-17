import { json, authorized, db } from '../../../_shared.js';
export async function onRequestGet({ request, env, params }) {
  const playerId = String(params.player_id || '');
  if (!/^[a-f0-9]{32}$/.test(playerId) || !(await authorized(request, env, playerId))) return json({ error: 'Unauthorized' }, 401);
  const result = await db(env).prepare("SELECT order_id, product_id FROM orders WHERE player_id = ? AND status = 'paid' ORDER BY created_at ASC LIMIT 50").bind(playerId).all();
  return json({ orders: result.results || [] });
}
