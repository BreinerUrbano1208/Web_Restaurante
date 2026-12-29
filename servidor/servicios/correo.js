// Envío de correos con Brevo (https://www.brevo.com, plan gratis: 300 correos al día).
// Variables de Render: BREVO_API_KEY (clave de API) y MAIL_FROM (el remitente que verificaste en Brevo).
// Si faltan, el servidor sigue funcionando: solo se omite la verificación/recuperación por correo.
const configurado = () => !!(process.env.BREVO_API_KEY && process.env.MAIL_FROM);

async function enviarCorreo(para, asunto, html) {
  if (!configurado()) throw new Error('Correo no configurado');

  const r = await fetch(process.env.BREVO_URL || 'https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': process.env.BREVO_API_KEY,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { name: process.env.MAIL_FROM_NAME || 'RestApp', email: process.env.MAIL_FROM },
      to: [{ email: para }],
      subject: asunto,
      htmlContent: html,
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw new Error(`Brevo ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

const plantilla = (titulo, intro, codigo) => `
<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:24px;border:1px solid #eee;border-radius:16px">
  <h2 style="margin:0 0 12px;color:#111">${titulo}</h2>
  <p style="color:#444;font-size:15px">${intro}</p>
  <p style="font-size:34px;letter-spacing:8px;font-weight:bold;text-align:center;background:#f5f5f5;border-radius:12px;padding:14px;color:#111">${codigo}</p>
  <p style="color:#777;font-size:13px">El código vence en 15 minutos. Si no lo pediste tú, ignora este mensaje: tu cuenta sigue segura.</p>
</div>`;

const correoVerificacion = (para, codigo) =>
  enviarCorreo(
    para,
    'Verifica tu correo - RestApp',
    plantilla(
      'Verifica tu correo',
      'Escribe este código en la app para activar tu cuenta:',
      codigo,
    ),
  );

const correoRecuperacion = (para, codigo) =>
  enviarCorreo(
    para,
    'Recupera tu contraseña - RestApp',
    plantilla(
      'Recupera tu contraseña',
      'Escribe este código en la app para crear una contraseña nueva:',
      codigo,
    ),
  );

module.exports = { configurado, correoVerificacion, correoRecuperacion };
