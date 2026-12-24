-- Quem responde pelos dados, na página Privacidade.
ALTER TABLE loja ADD COLUMN razao_social TEXT NOT NULL DEFAULT '';
ALTER TABLE loja ADD COLUMN cnpj TEXT NOT NULL DEFAULT '';
ALTER TABLE loja ADD COLUMN email TEXT NOT NULL DEFAULT '';

-- Vazio enquanto o lembrete não saiu.
ALTER TABLE agendamentos ADD COLUMN lembrado_em TEXT NOT NULL DEFAULT '';

-- Um por navegador em que o cliente ligou o lembrete. O endereço é do Google, da Apple, da Mozilla ou da Microsoft, e só o próprio aparelho conhece.
CREATE TABLE aparelhos (
  endereco TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  criado_em INTEGER NOT NULL
);
CREATE INDEX aparelhos_usuario ON aparelhos (usuario_id);
