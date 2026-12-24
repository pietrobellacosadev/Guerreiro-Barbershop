// Cria o par de chaves do lembrete: npm run chaves. Um par por barbearia; trocar depois desliga os lembretes já ligados.
const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
console.log(`AVISOS_CHAVE=${Buffer.from(await crypto.subtle.exportKey("raw", publicKey)).toString("base64url")}`);
console.log(`AVISOS_SEGREDO=${(await crypto.subtle.exportKey("jwk", privateKey)).d}`);
