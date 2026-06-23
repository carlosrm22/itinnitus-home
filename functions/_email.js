// Envía el enlace de descarga por Resend. Requiere dominio verificado.
export async function sendDownloadEmail(env, to, title, downloadUrl) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      from: 'itinnitus <libros@itinnitus.com>',
      to: [to],
      subject: `Tu ebook: ${title}`,
      html:
        `<p>¡Gracias por tu compra!</p>` +
        `<p>Descarga <strong>${title}</strong> con este enlace (válido 24 h):</p>` +
        `<p><a href="${downloadUrl}">Descargar ebook</a></p>` +
        `<p style="color:#888;font-size:13px">Si el enlace expira, escríbenos y te lo reenviamos.</p>`,
    }),
  });
  if (!res.ok) {
    throw new Error(`Resend error ${res.status}: ${await res.text()}`);
  }
}
