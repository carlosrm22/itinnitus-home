import { CATALOG } from '../_catalog.js';
import { verifyToken } from '../_token.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const token = url.searchParams.get('token');

  const bookId = await verifyToken(env.DOWNLOAD_SIGNING_SECRET, token);
  if (!bookId) return new Response('Enlace inválido o expirado.', { status: 403 });

  const item = CATALOG[bookId];
  if (!item) return new Response('No encontrado.', { status: 404 });

  const obj = await env.EBOOKS.get(item.r2Key);
  if (!obj) return new Response('Archivo no disponible.', { status: 404 });

  return new Response(obj.body, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="${item.filename}"`,
      'cache-control': 'private, no-store',
    },
  });
}
