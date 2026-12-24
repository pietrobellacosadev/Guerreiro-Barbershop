-- Primeira carga do site real. Troque o nome da barbearia e o e-mail do dono, e rode uma única vez:
-- npx wrangler d1 execute DB --remote --file=db/inicial.sql
-- O dono entra com esse e-mail, recebe o código e cadastra o resto pelo painel.
INSERT INTO loja (id, nome) VALUES (1, 'Nome da barbearia');
INSERT INTO usuarios (papel, nome, email, criado_em) VALUES ('dono', 'Dono', 'troque@este-email.com.br', strftime('%Y-%m-%d %H:%M', 'now', '-3 hours'));
