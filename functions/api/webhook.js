import Stripe from 'stripe';
import { CATALOG } from '../_catalog.js';
import { signToken } from '../_token.js';
import { sendDownloadEmail } from '../_email.js';

const TTL = 86400; // 24 h

export async function onRequestPost(context) {
  const { request, env } = context;
  const sig = request.headers.get('stripe-signature');
  const body = await request.text();

  const stripe = Stripe(env.STRIPE_SECRET_KEY, {
    httpClient: Stripe.createFetchHttpClient(),
  });

  let event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      body, sig, env.STRIPE_WEBHOOK_SECRET, undefined, Stripe.createSubtleCryptoProvider()
    );
  } catch (err) {
    return new Response(`Firma de webhook inválida: ${err.message}`, { status: 400 });
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const bookId = session.metadata?.bookId;
    const item = CATALOG[bookId];
    const email = session.customer_details?.email;
    if (item && email) {
      const base = env.PUBLIC_BASE_URL || new URL(request.url).origin;
      const token = await signToken(env.DOWNLOAD_SIGNING_SECRET, bookId, TTL);
      const downloadUrl = `${base}/api/download?token=${encodeURIComponent(token)}`;
      try {
        await sendDownloadEmail(env, email, item.title, downloadUrl);
      } catch (err) {
        console.error('Fallo al enviar correo:', err.message);
      }
    }
  }

  return new Response('ok', { status: 200 });
}
