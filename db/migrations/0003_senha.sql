-- Vazia para quem entra com o Google ou ainda não criou. A senha em si nunca chega aqui: ver chaveDaSenha em compartilhado/regras.ts.
ALTER TABLE usuarios ADD COLUMN senha TEXT NOT NULL DEFAULT '';

-- Uma linha por tentativa de entrar com senha. Acertar apaga as da pessoa; o resto some depois de uma hora.
CREATE TABLE senhas_erradas (
  email TEXT NOT NULL COLLATE NOCASE,
  ip TEXT NOT NULL,
  criado_em INTEGER NOT NULL
);
CREATE INDEX senhas_erradas_email ON senhas_erradas (email);
CREATE INDEX senhas_erradas_ip ON senhas_erradas (ip);
