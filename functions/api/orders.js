import { CATALOG, json, db } from '../_shared.js';
export async function onRequestPost({ request, env }) {
  try {
    if (!env.YOOKASSA_SHOP_ID || !env.YOOKASSA_SECRET_KEY) return json({ error: 'Оплата пока не подключена. Заказ не создан.' }, 503);
    const body = await request.json();
    const productId = String(body.product_id || '');
    const playerId = String(body.player_id || '');
    const product = CATALOG[productId];
    if (!product || !/^[a-f0-9]{32}$/.test(playerId)) return json({ error: 'Некорректный товар или игровой профиль.' }, 400);
    const orderId = crypto.randomUUID();
    await db(env).prepare(`INSERT INTO orders (order_id, player_id, product_id, amount_rub, status, created_at) VALUES (?, ?, ?, ?, 'awaiting_payment', ?)`)
      .bind(orderId, playerId, productId, product.price, new Date().toISOString()).run();
    const auth = btoa(`${env.YOOKASSA_SHOP_ID}:${env.YOOKASSA_SECRET_KEY}`);
    const response = await fetch('https://api.yookassa.ru/v3/payments', {
      method: 'POST',
      headers: { 'Authorization': `Basic ${auth}`, 'Content-Type': 'application/json', 'Idempotence-Key': orderId },
      body: JSON.stringify({
        amount: { value: `${product.price}.00`, currency: 'RUB' },
        capture: true,
        confirmation: { type: 'redirect', return_url: `${new URL(request.url).origin}/payment-return.html?order_id=${encodeURIComponent(orderId)}` },
        description: `Gem Quest: ${product.title}`,
        metadata: { order_id: orderId, player_id: playerId, product_id: productId }
      })
    });
    const payment = await response.json();
    if (!response.ok || !payment.confirmation?.confirmation_url) {
      await db(env).prepare("UPDATE orders SET status = 'payment_error' WHERE order_id = ?").bind(orderId).run();
      return json({ error: 'Не удалось создать платёж. Попробуйте позже.' }, 502);
    }
    await db(env).prepare('UPDATE orders SET provider_payment_id = ? WHERE order_id = ?').bind(payment.id, orderId).run();
    return json({ order_id: orderId, payment_url: payment.confirmation.confirmation_url });
  } catch (e) { return json({ error: 'Ошибка оформления заказа.' }, 500); }
}
