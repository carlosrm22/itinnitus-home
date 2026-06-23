import Stripe from 'stripe';
import { CATALOG } from '../_catalog.js';

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'cuerpo inválido' }, 400);
  }

  const bookId = body?.bookId;
  const item = CATALOG[bookId];
  if (!item) return json({ error: 'libro desconocido' }, 400);

  const stripe = Stripe(env.STRIPE_SECRET_KEY, {
    httpClient: Stripe.createFetchHttpClient(),
  });

  const base = env.PUBLIC_BASE_URL || new URL(request.url).origin;

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: [{
      price_data: {
        currency: 'mxn',
        product_data: { name: `${item.title} (ebook)` },
        unit_amount: item.amountMXN,
      },
      quantity: 1,
    }],
    metadata: { bookId },
    success_url: `${base}/success.html?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/cancel.html`,
  });

  return json({ url: session.url });
}
