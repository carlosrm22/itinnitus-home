import Stripe from 'stripe';
import { CATALOG } from '../_catalog.js';
import { signToken } from '../_token.js';

const TTL = 86400; // 24 h

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const sessionId = url.searchParams.get('session_id');
  if (!sessionId) return json({ error: 'falta session_id' }, 400);

  const stripe = Stripe(env.STRIPE_SECRET_KEY, {
    httpClient: Stripe.createFetchHttpClient(),
  });

  let session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch {
    return json({ error: 'sesión no encontrada' }, 404);
  }

  if (session.payment_status !== 'paid') {
    return json({ error: 'pago no confirmado' }, 402);
  }

  const bookId = session.metadata?.bookId;
  const item = CATALOG[bookId];
  if (!item) return json({ error: 'libro desconocido' }, 500);

  const token = await signToken(env.DOWNLOAD_SIGNING_SECRET, bookId, TTL);
  const base = env.PUBLIC_BASE_URL || url.origin;
  return json({
    title: item.title,
    downloadUrl: `${base}/api/download?token=${encodeURIComponent(token)}`,
  });
}
