import { html } from "hono/html";
import type { App } from "./comum.ts";

/** Uma mensagem por vez, pelo Resend. Devolve só depois que ele aceita: a entrega em si acontece depois. */
export async function enviaCodigo(env: App["Bindings"], site: string, email: string, codigo: string) {
  const barbearia = (await env.DB.prepare("SELECT nome FROM loja").first<string>("nome")) ?? "";
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    // Sem user-agent o Resend recusa o pedido, e o Worker não manda um sozinho.
    headers: { authorization: `Bearer ${env.RESEND_SEGREDO}`, "content-type": "application/json", "user-agent": "barbearia/1.0" },
    body: JSON.stringify({
      from: env.REMETENTE, to: [email], subject: `${codigo} é o seu código de acesso`, html: String(mensagem(site, barbearia, codigo)),
      text: `Seu código para entrar no site da ${barbearia} é ${codigo}. Ele vale por 10 minutos. Se você não pediu, ignore este e-mail.`,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
}

/** Tabelas e estilos em cada peça porque os programas de e-mail ignoram o resto. As cores são as da logo: troque aqui para outra barbearia. */
const mensagem = (site: string, barbearia: string, codigo: string) => html`<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light" />
    <title>Código de acesso</title>
  </head>
  <body style="margin: 0; padding: 0; background: #e9eaed;">
    <div style="display: none; max-height: 0; overflow: hidden;">Digite no site para entrar. Vale por 10 minutos.</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background: #e9eaed;">
      <tr>
        <td align="center" style="padding: 32px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 480px; font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #16171a;">
            <tr>
              <td align="center" bgcolor="#2f55a0" style="background: #2f55a0; border-radius: 20px 20px 0 0; padding: 28px 24px;">
                <img src="${site}/apple-touch-icon.png" width="72" height="72" alt="" style="display: block; border-radius: 16px;" />
                <p style="margin: 14px 0 0; font-size: 20px; line-height: 1.2; font-weight: 700; color: #ffffff;">${barbearia}</p>
              </td>
            </tr>
            <tr>
              <td height="6" bgcolor="#e3262d" style="height: 6px; line-height: 6px; font-size: 0; background: #e3262d;">&nbsp;</td>
            </tr>
            <tr>
              <td align="center" bgcolor="#ffffff" style="background: #ffffff; border-radius: 0 0 20px 20px; padding: 32px 24px 36px;">
                <p style="margin: 0; font-size: 16px; line-height: 1.5;">Seu código para entrar no site:</p>
                <p style="margin: 18px 0; font-size: 42px; line-height: 1; font-weight: 700; letter-spacing: 8px; padding-left: 8px;">${codigo}</p>
                <p style="margin: 0; font-size: 15px; line-height: 1.5; color: #575a61;">Ele vale por 10 minutos. Ninguém da barbearia vai pedir esse código a você.</p>
                <p style="margin: 14px 0 0; font-size: 15px; line-height: 1.5; color: #575a61;">Se você não pediu, pode ignorar este e-mail.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
