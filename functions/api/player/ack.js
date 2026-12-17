import { json, authorized, db } from '../../_shared.js';
export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json();
    const orderId = String(body.order_id || '');
    const order = await db(env).prepare('SELECT player_id, status FROM orders WHERE order_id = ?').bind(orderId).first();
    if (!order || !(await authorized(request, env, order.player_id))) return json({ error: 'Order not found' }, 404);
    if (order.status !== 'paid' && order.status !== 'delivered') return json({ error: 'Order is not paid' }, 409);
    await db(env).prepare("UPDATE orders SET status = 'delivered', delivered_at = COALESCE(delivered_at, ?) WHERE order_id = ? AND status IN ('paid', 'delivered')").bind(new Date().toISOString(), orderId).run();
    return json({ ok: true });
  } catch { return json({ error: 'Invalid request' }, 400); }
}
