import { Resend } from "resend";
import dotenv from "dotenv";

dotenv.config();

export const FROM_NOREPLY = "Scholaris <no-reply@scholarishub.com>";
export const FROM_SOPORTE = "Scholaris Soporte <soporte@scholarishub.com>";

let resendClient = null;

const getResendClient = () => {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error(
      "El servicio de correo no está configurado (falta la variable RESEND_API_KEY)."
    );
  }
  if (!resendClient) {
    resendClient = new Resend(apiKey);
  }
  return resendClient;
};

export const escapeHtml = (str = "") =>
  String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export const maskEmail = (email = "") => {
  const clean = String(email).trim().toLowerCase();
  const [local, domain] = clean.split("@");
  if (!local || !domain) return clean;
  if (local.length <= 2) {
    return `${local[0]}***@${domain}`;
  }
  return `${local.slice(0, 2)}***@${domain}`;
};

const wrapScholarisTemplate = ({ badge = "SCHOLARIS", title, bodyHtml, footerNote }) => `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#0b1120;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#e2e8f0;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#0b1120;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#111827;border:1px solid rgba(0,203,203,0.28);border-radius:16px;overflow:hidden;box-shadow:0 16px 40px rgba(0,0,0,0.45);">
          <tr>
            <td style="padding:28px 32px 20px;background:linear-gradient(135deg,#0f172a 0%,#0b2e33 100%);border-bottom:1px solid rgba(0,203,203,0.2);text-align:center;">
              <div style="display:inline-block;padding:4px 12px;border-radius:999px;background:rgba(0,203,203,0.14);border:1px solid rgba(0,203,203,0.35);color:#00cbcb;font-size:11px;font-weight:700;letter-spacing:1.8px;text-transform:uppercase;margin-bottom:10px;">
                ${escapeHtml(badge)}
              </div>
              <h1 style="margin:0;font-size:22px;font-weight:700;color:#ffffff;line-height:1.3;">
                ${escapeHtml(title)}
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;font-size:15px;line-height:1.65;color:#cbd5e1;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px;background-color:#0d1321;border-top:1px solid rgba(255,255,255,0.06);text-align:center;font-size:12px;color:#64748b;">
              <p style="margin:0 0 6px;">${footerNote || "Este es un correo automático enviado por Scholaris."}</p>
              <p style="margin:0;color:#475569;">© ${new Date().getFullYear()} Scholaris · scholarishub.com</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

/**
 * Envía un correo transaccional mediante Resend.
 * Acepta tanto un objeto de opciones { to, subject, html, from, replyTo, attachments }
 * como la firma legacy posicional (to, subject, html, attachments) para compatibilidad.
 */
export const sendEmail = async (toOrOptions, subjectArg, htmlArg, attachmentsArg = []) => {
  const isOptionsObj =
    toOrOptions &&
    typeof toOrOptions === "object" &&
    !Array.isArray(toOrOptions) &&
    "to" in toOrOptions;

  const {
    to,
    subject,
    html,
    from = FROM_NOREPLY,
    replyTo,
    attachments = [],
  } = isOptionsObj
    ? toOrOptions
    : {
        to: toOrOptions,
        subject: subjectArg,
        html: htmlArg,
        attachments: attachmentsArg,
      };

  const resend = getResendClient();

  const recipients = Array.isArray(to) ? to.filter(Boolean) : [to].filter(Boolean);
  if (recipients.length === 0) {
    throw new Error("No se especificó ningún correo destinatario.");
  }

  const formattedAttachments = (attachments || []).map((att) => {
    let content = att.content;
    if (typeof content === "string") {
      // Quitar prefijo data URI si viene incluido (ej. data:application/pdf;base64,...)
      const cleanBase64 = content.includes(",") ? content.split(",").pop() : content;
      content = Buffer.from(cleanBase64, "base64");
    }
    return {
      filename: att.filename || "adjunto.pdf",
      content,
    };
  });

  const payload = {
    from,
    to: recipients,
    subject,
    html,
  };

  if (replyTo) {
    payload.reply_to = replyTo;
  }

  if (formattedAttachments.length > 0) {
    payload.attachments = formattedAttachments;
  }

  const { data, error } = await resend.emails.send(payload);

  if (error) {
    console.error("❌ Error de Resend al enviar correo:", error);
    const errMsg = error.message || "Error al enviar el correo mediante Resend.";
    const customErr = new Error(errMsg);
    customErr.resendError = error;
    throw customErr;
  }

  console.log("✅ Correo enviado vía Resend. ID:", data?.id);
  return data;
};

/**
 * Envía un código OTP de 6 dígitos con diseño limpio de Scholaris.
 */
export const sendOtpEmail = async ({
  to,
  code,
  title = "Tu código de verificación",
  subtitle = "Usa el siguiente código de 6 dígitos para continuar:",
  recipientName = "",
  expirationMinutes = 10,
}) => {
  const greeting = recipientName
    ? `<p style="margin:0 0 14px;">Hola <strong style="color:#ffffff;">${escapeHtml(recipientName)}</strong>,</p>`
    : `<p style="margin:0 0 14px;">Hola,</p>`;

  const bodyHtml = `
    ${greeting}
    <p style="margin:0 0 22px;">${escapeHtml(subtitle)}</p>
    <div style="margin:24px 0;padding:22px;background:#0b1120;border:1px dashed rgba(0,203,203,0.55);border-radius:12px;text-align:center;">
      <span style="display:inline-block;font-family:'Courier New',Courier,monospace;font-size:34px;font-weight:800;letter-spacing:10px;color:#00cbcb;padding-left:10px;">
        ${escapeHtml(code)}
      </span>
    </div>
    <p style="margin:0 0 10px;font-size:14px;color:#94a3b8;">
      Este código vence en <strong style="color:#ffffff;">${expirationMinutes} minutos</strong> y solo puede utilizarse una vez.
    </p>
    <p style="margin:0;font-size:13px;color:#64748b;">
      Si no solicitaste este código, puedes ignorar este mensaje de forma segura.
    </p>
  `;

  const html = wrapScholarisTemplate({
    badge: "SEGURIDAD SCHOLARIS",
    title,
    bodyHtml,
    footerNote: "Por tu seguridad, nunca compartas este código con nadie.",
  });

  return sendEmail({
    from: FROM_NOREPLY,
    to,
    subject: `${code} es tu código de verificación de Scholaris`,
    html,
  });
};

/**
 * Envía confirmación automática al usuario que abrió un ticket de soporte/sugerencia.
 */
export const sendSupportConfirmationEmail = async ({ to, nombre, tipo, mensaje, ticketId }) => {
  const safeName = escapeHtml(nombre || "Usuario");
  const safeTipo = escapeHtml(tipo || "Soporte Técnico");
  const safeMsg = escapeHtml(mensaje || "").replace(/\n/g, "<br/>");

  const bodyHtml = `
    <p style="margin:0 0 16px;">
      Hola <strong style="color:#ffffff;">${safeName}</strong>, recibimos tu mensaje en Soporte Técnico de Scholaris. Ya estamos revisándolo, muchas gracias por avisarnos.
    </p>
    <div style="margin:20px 0;padding:16px 20px;background:#0b1120;border-left:4px solid #00cbcb;border-radius:8px;">
      <p style="margin:0 0 6px;font-size:12px;color:#94a3b8;text-transform:uppercase;letter-spacing:1px;">
        Resumen de tu reporte (${safeTipo})
      </p>
      <p style="margin:0;color:#e2e8f0;font-size:14px;">${safeMsg}</p>
    </div>
    <p style="margin:0;font-size:13px;color:#94a3b8;">
      Folio de seguimiento: <strong style="color:#00cbcb;">#${escapeHtml(String(ticketId || "").slice(-6).toUpperCase())}</strong><br/>
      Te responderemos directamente a este correo en cuanto tengamos novedades.
    </p>
  `;

  const html = wrapScholarisTemplate({
    badge: "SOPORTE SCHOLARIS",
    title: "Recibimos tu mensaje",
    bodyHtml,
    footerNote: "Equipo de Soporte Técnico · soporte@scholarishub.com",
  });

  return sendEmail({
    from: FROM_SOPORTE,
    to,
    subject: `Recibimos tu mensaje (${tipo}) - Soporte Scholaris`,
    html,
  });
};

/**
 * Notifica al Super Admin sobre un nuevo ticket recibido (con reply_to del usuario).
 */
export const sendAdminNewTicketEmail = async ({
  to,
  nombre,
  emailUsuario,
  tipo,
  mensaje,
  schoolName,
  ticketId,
}) => {
  const safeMsg = escapeHtml(mensaje || "").replace(/\n/g, "<br/>");
  const folio = String(ticketId || "").slice(-6).toUpperCase();

  const bodyHtml = `
    <p style="margin:0 0 16px;">Se ha recibido un nuevo ticket en el buzón de <strong>Scholaris</strong>:</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="6" style="background:#0b1120;border-radius:10px;border:1px solid rgba(255,255,255,0.08);margin-bottom:18px;font-size:14px;">
      <tr><td style="color:#94a3b8;width:120px;">Folio:</td><td style="color:#00cbcb;font-weight:700;">#${escapeHtml(folio)}</td></tr>
      <tr><td style="color:#94a3b8;">Tipo:</td><td style="color:#ffffff;font-weight:600;">${escapeHtml(tipo)}</td></tr>
      <tr><td style="color:#94a3b8;">Usuario:</td><td style="color:#ffffff;">${escapeHtml(nombre)}</td></tr>
      <tr><td style="color:#94a3b8;">Correo:</td><td style="color:#ffffff;">${escapeHtml(emailUsuario)}</td></tr>
      ${schoolName ? `<tr><td style="color:#94a3b8;">Escuela:</td><td style="color:#ffffff;">${escapeHtml(schoolName)}</td></tr>` : ""}
    </table>
    <div style="padding:16px 20px;background:#0b1120;border-left:4px solid #f59e0b;border-radius:8px;">
      <p style="margin:0 0 6px;font-size:12px;color:#94a3b8;text-transform:uppercase;">Mensaje:</p>
      <p style="margin:0;color:#f8fafc;">${safeMsg}</p>
    </div>
    <p style="margin:18px 0 0;font-size:13px;color:#94a3b8;">
      Puedes responder oficialmente desde tu <strong>Panel Super Admin</strong> para que el correo salga desde <code>soporte@scholarishub.com</code>.
    </p>
  `;

  const html = wrapScholarisTemplate({
    badge: "NUEVO TICKET · SUPER ADMIN",
    title: `[${tipo}] Nuevo mensaje de ${nombre}`,
    bodyHtml,
    footerNote: "Notificación interna exclusiva para el administrador de Scholaris.",
  });

  return sendEmail({
    from: FROM_NOREPLY,
    to,
    replyTo: emailUsuario,
    subject: `[Scholaris ${tipo}] Nuevo ticket #${folio} de ${nombre}`,
    html,
  });
};

/**
 * Envía la respuesta oficial del Super Admin desde soporte@scholarishub.com.
 */
export const sendSupportReplyEmail = async ({
  to,
  nombre,
  tipo,
  mensajeOriginal,
  respuesta,
  ticketId,
}) => {
  const safeName = escapeHtml(nombre || "Usuario");
  const safeReply = escapeHtml(respuesta || "").replace(/\n/g, "<br/>");
  const safeOriginal = escapeHtml(mensajeOriginal || "").replace(/\n/g, "<br/>");
  const folio = String(ticketId || "").slice(-6).toUpperCase();

  const bodyHtml = `
    <p style="margin:0 0 14px;">Hola <strong style="color:#ffffff;">${safeName}</strong>,</p>
    <p style="margin:0 0 18px;">El equipo de Soporte Técnico de Scholaris ha respondido a tu reporte <strong style="color:#00cbcb;">#${escapeHtml(folio)}</strong> (${escapeHtml(tipo)}):</p>
    <div style="margin:18px 0;padding:18px 20px;background:#0b1120;border:1px solid rgba(0,203,203,0.35);border-radius:10px;color:#f8fafc;">
      ${safeReply}
    </div>
    <div style="margin:20px 0 0;padding:12px 16px;background:rgba(255,255,255,0.03);border-left:3px solid #475569;border-radius:6px;font-size:13px;color:#94a3b8;">
      <p style="margin:0 0 4px;font-weight:600;color:#cbd5e1;">Tu mensaje original:</p>
      <p style="margin:0;">${safeOriginal}</p>
    </div>
  `;

  const html = wrapScholarisTemplate({
    badge: "RESPUESTA DE SOPORTE",
    title: "Respuesta a tu ticket de soporte",
    bodyHtml,
    footerNote: "Scholaris Soporte · soporte@scholarishub.com",
  });

  return sendEmail({
    from: FROM_SOPORTE,
    to,
    subject: `Respuesta a tu reporte #${folio} - Scholaris Soporte`,
    html,
  });
};
