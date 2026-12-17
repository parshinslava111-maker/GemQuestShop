import { json, db } from '../../_shared.js';
export async function onRequestPost({ request, env }) {
  try {
    const event = await request.json();
    if (event.event !== 'payment.succeeded' || !event.object?.id) return json({ ok: true });
    if (!env.YOOKASSA_SHOP_ID || !env.YOOKASSA_SECRET_KEY) return json({ error: 'Payment provider not configured' }, 503);
    const auth = btoa(`${env.YOOKASSA_SHOP_ID}:${env.YOOKASSA_SECRET_KEY}`);
    const verify = await fetch(`https://api.yookassa.ru/v3/payments/${encodeURIComponent(event.object.id)}`, { headers: { Authorization: `Basic ${auth}` } });
    if (!verify.ok) return json({ error: 'Could not verify payment' }, 502);
    const payment = await verify.json();
    if (payment.status !== 'succeeded' || payment.paid !== true || payment.metadata?.order_id == null) return json({ error: 'Payment not confirmed' }, 409);
    const orderId = String(payment.metadata.order_id);
    const order = await db(env).prepare('SELECT amount_rub, product_id, player_id, provider_payment_id, status FROM orders WHERE order_id = ?').bind(orderId).first();
    if (!order || order.provider_payment_id !== payment.id || Number(payment.amount?.value) !== Number(order.amount_rub) || payment.amount?.currency !== 'RUB' || payment.metadata.product_id !== order.product_id || payment.metadata.player_id !== order.player_id) return json({ error: 'Order/payment mismatch' }, 409);
    await db(env).prepare("UPDATE orders SET status = CASE WHEN status = 'awaiting_payment' THEN 'paid' ELSE status END, paid_at = COALESCE(paid_at, ?) WHERE order_id = ?").bind(new Date().toISOString(), orderId).run();
    return json({ ok: true });
  } catch { return json({ error: 'Webhook processing failed' }, 400); }
}
