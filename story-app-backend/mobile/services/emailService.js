// Brevo Transactional Email HTTP API servisi (ekstra npm paketi gerektirmez)
async function sendPasswordResetEmail({ toEmail, toName, code }) {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  const senderEmail = (process.env.MAIL_FROM_EMAIL || 'sibelcetin0033@gmail.com').trim();
  const senderName = (process.env.MAIL_FROM_NAME || 'Scribe Stories').trim();

  if (!apiKey) {
    throw new Error('BREVO_API_KEY ortam değişkeni tanımlanmamış.');
  }

  const displayName = (toName || 'Okur').trim();

  const htmlContent = `
<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:0;background-color:#FAF3EE;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#2C221E;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background-color:#FFFFFF;border-radius:18px;border:1px solid #EAE0D7;overflow:hidden;">
          <tr>
            <td style="background-color:#1F4A3C;padding:26px 28px;text-align:center;">
              <div style="font-size:24px;font-weight:800;color:#FAF3EE;letter-spacing:0.5px;">Scribe Stories</div>
              <div style="font-size:12px;color:#C8DDD5;margin-top:4px;">Şifre Sıfırlama Doğrulaması</div>
            </td>
          </tr>
          <tr>
            <td style="padding:30px 28px;">
              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;">Merhaba <strong>${displayName}</strong>,</p>
              <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#5A4D46;">
                Scribe Stories hesabınız için şifre sıfırlama talebi aldık. Yeni şifrenizi belirlemek için aşağıdaki 6 haneli doğrulama kodunu uygulamaya giriniz:
              </p>
              <div style="background-color:#FAF3EE;border:1.5px dashed #1F4A3C;border-radius:14px;padding:20px;text-align:center;margin:0 0 22px;">
                <div style="font-size:34px;font-weight:800;letter-spacing:8px;color:#1F4A3C;font-family:'Courier New',monospace;">${code}</div>
              </div>
              <p style="margin:0 0 10px;font-size:13px;color:#6E5F57;line-height:1.5;">
                ⏱️ Bu kod güvenlik nedeniyle <strong>15 dakika</strong> boyunca geçerlidir.
              </p>
              <p style="margin:0;font-size:12px;color:#8D7E76;line-height:1.5;">
                Bu talebi siz oluşturmadıysanız bu e-postayı güvenle görmezden gelebilirsiniz; hesabınız güvendedir.
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#F7EFE8;padding:16px 28px;text-align:center;font-size:11px;color:#8D7E76;">
              © ${new Date().getFullYear()} Scribe Stories · scribetr.com
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();

  const textContent = `Merhaba ${displayName},\n\nScribe Stories şifre sıfırlama doğrulama kodunuz: ${code}\n\nBu kod 15 dakika boyunca geçerlidir. Bu talebi siz oluşturmadıysanız bu e-postayı görmezden gelebilirsiniz.\n\nScribe Stories`;

  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': apiKey,
    },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      to: [{ email: toEmail, name: displayName }],
      subject: `${code} — Scribe Stories Şifre Sıfırlama Kodunuz`,
      htmlContent,
      textContent,
    }),
  });

  if (!response.ok) {
    const errBody = await response.text().catch(() => '');
    throw new Error(`Brevo mail gönderim hatası (${response.status}): ${errBody}`);
  }

  return await response.json().catch(() => ({ ok: true }));
}

module.exports = { sendPasswordResetEmail };
