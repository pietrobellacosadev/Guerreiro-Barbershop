-- Dinheiro em centavos. Datas em texto no horário da barbearia: 'AAAA-MM-DD HH:MM'.
CREATE TABLE loja (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  nome TEXT NOT NULL,
  slogan TEXT NOT NULL DEFAULT '',
  sobre TEXT NOT NULL DEFAULT '',
  endereco TEXT NOT NULL DEFAULT '',
  whatsapp TEXT NOT NULL DEFAULT '',
  instagram TEXT NOT NULL DEFAULT '',
  google_url TEXT NOT NULL DEFAULT '',
  pontos_visita INTEGER NOT NULL DEFAULT 0 CHECK (pontos_visita >= 0),
  caixa INTEGER NOT NULL DEFAULT 0 CHECK (caixa IN (0, 1)),
  comissao INTEGER NOT NULL DEFAULT 0 CHECK (comissao IN (0, 1)),
  demo INTEGER NOT NULL DEFAULT 0
);
-- pontos_visita = 0 desliga a fidelidade: os pontos somem do site e do painel.
-- caixa = 0 desliga o caixa e as despesas: somem do painel, e o faturamento vem dos atendimentos em que o cliente compareceu.
-- comissao = 0 desliga as comissões: somem do painel, e a venda é gravada sem elas. Sem o caixa não há venda, então ela só vale com ele ligado.

CREATE TABLE barbeiros (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  foto TEXT NOT NULL DEFAULT '',
  comissao_servico REAL NOT NULL DEFAULT 0 CHECK (comissao_servico BETWEEN 0 AND 100),
  comissao_produto REAL NOT NULL DEFAULT 0 CHECK (comissao_produto BETWEEN 0 AND 100),
  avaliacoes INTEGER NOT NULL DEFAULT 0,
  soma_notas INTEGER NOT NULL DEFAULT 0,
  ativo INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE usuarios (
  id INTEGER PRIMARY KEY,
  papel TEXT NOT NULL CHECK (papel IN ('cliente', 'barbeiro', 'recepcao', 'dono')),
  nome TEXT NOT NULL,
  sobrenome TEXT NOT NULL DEFAULT '',
  nascimento TEXT NOT NULL DEFAULT '',
  telefone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  barbeiro_id INTEGER REFERENCES barbeiros (id),
  ativo INTEGER NOT NULL DEFAULT 1,
  criado_em TEXT NOT NULL
);

CREATE TABLE sessoes (
  token TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  expira_em INTEGER NOT NULL
);

-- Login sem senha: um código de 6 dígitos por e-mail, válido por 10 minutos e 5 tentativas.
-- O pedido é devolvido só ao navegador que pediu: sem ele, um terceiro não gasta as tentativas de ninguém.
CREATE TABLE codigos (
  pedido TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE,
  ip TEXT NOT NULL,
  hash TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  tentativas INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX codigos_email ON codigos (email);
CREATE INDEX codigos_ip ON codigos (ip);

-- shortcut: fotos no banco (base64, até 600 KB) para não depender do R2; migrar ao passar de ~800 fotos (limite grátis de 500 MB).
CREATE TABLE fotos (
  id TEXT PRIMARY KEY,
  tipo TEXT NOT NULL,
  criado_em INTEGER NOT NULL DEFAULT 0,
  dados TEXT NOT NULL
);

CREATE TABLE jornadas (
  barbeiro_id INTEGER NOT NULL REFERENCES barbeiros (id),
  dia_semana INTEGER NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
  inicio TEXT NOT NULL,
  fim TEXT NOT NULL,
  PRIMARY KEY (barbeiro_id, dia_semana, inicio)
);

CREATE TABLE servicos (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  descricao TEXT NOT NULL DEFAULT '',
  categoria TEXT NOT NULL DEFAULT '',
  preco INTEGER NOT NULL CHECK (preco >= 0),
  a_partir INTEGER NOT NULL DEFAULT 0,
  duracao INTEGER NOT NULL CHECK (duracao > 0),
  ativo INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE barbeiro_servicos (
  barbeiro_id INTEGER NOT NULL REFERENCES barbeiros (id),
  servico_id INTEGER NOT NULL REFERENCES servicos (id),
  PRIMARY KEY (barbeiro_id, servico_id)
);

CREATE TABLE bloqueios (
  id INTEGER PRIMARY KEY,
  barbeiro_id INTEGER NOT NULL REFERENCES barbeiros (id),
  inicio TEXT NOT NULL,
  fim TEXT NOT NULL,
  motivo TEXT NOT NULL DEFAULT ''
);

-- concluido = compareceu; faltou = não veio; desistiu = confirmado e desmarcado; cancelado = desmarcado antes da resposta, ou pela barbearia.
CREATE TABLE agendamentos (
  id TEXT PRIMARY KEY,
  cliente_id INTEGER REFERENCES usuarios (id),
  cliente_nome TEXT NOT NULL,
  cliente_telefone TEXT NOT NULL DEFAULT '',
  barbeiro_id INTEGER NOT NULL REFERENCES barbeiros (id),
  inicio TEXT NOT NULL,
  fim TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pendente', 'confirmado', 'recusado', 'cancelado', 'concluido', 'faltou', 'desistiu')),
  observacao TEXT NOT NULL DEFAULT '',
  resposta TEXT NOT NULL DEFAULT '',
  criado_em TEXT NOT NULL
);
CREATE INDEX agendamentos_dia ON agendamentos (barbeiro_id, inicio);
CREATE INDEX agendamentos_inicio ON agendamentos (inicio, status);
CREATE INDEX agendamentos_status ON agendamentos (status, inicio);
CREATE INDEX agendamentos_cliente ON agendamentos (cliente_id, inicio);

-- O banco garante que um barbeiro nunca tem dois clientes no mesmo horário. Olha só o próprio dia, para não ler o histórico inteiro dele a cada pedido.
CREATE TRIGGER agendamento_novo_sem_conflito BEFORE INSERT ON agendamentos
WHEN NEW.status IN ('pendente', 'confirmado', 'concluido') AND EXISTS (
  SELECT 1 FROM agendamentos a WHERE a.barbeiro_id = NEW.barbeiro_id AND a.inicio >= substr(NEW.inicio, 1, 10)
    AND a.status IN ('pendente', 'confirmado', 'concluido') AND a.inicio < NEW.fim AND a.fim > NEW.inicio
)
BEGIN SELECT RAISE(ABORT, 'horario_ocupado'); END;

CREATE TRIGGER agendamento_alterado_sem_conflito BEFORE UPDATE OF status, inicio, fim, barbeiro_id ON agendamentos
WHEN NEW.status IN ('pendente', 'confirmado', 'concluido') AND EXISTS (
  SELECT 1 FROM agendamentos a WHERE a.id <> NEW.id AND a.barbeiro_id = NEW.barbeiro_id AND a.inicio >= substr(NEW.inicio, 1, 10)
    AND a.status IN ('pendente', 'confirmado', 'concluido') AND a.inicio < NEW.fim AND a.fim > NEW.inicio
)
BEGIN SELECT RAISE(ABORT, 'horario_ocupado'); END;

-- Cada pedido pendente segura um horário: no máximo 3 por cliente, mesmo com pedidos simultâneos.
CREATE TRIGGER agendamento_limite_de_pedidos BEFORE INSERT ON agendamentos
WHEN NEW.status = 'pendente' AND (
  SELECT count(*) FROM agendamentos WHERE cliente_id = NEW.cliente_id AND status = 'pendente' AND inicio > NEW.criado_em
) >= 3
BEGIN SELECT RAISE(ABORT, 'limite_pedidos'); END;

CREATE TABLE agendamento_servicos (
  agendamento_id TEXT NOT NULL REFERENCES agendamentos (id),
  servico_id INTEGER NOT NULL REFERENCES servicos (id),
  nome TEXT NOT NULL,
  preco INTEGER NOT NULL,
  PRIMARY KEY (agendamento_id, servico_id)
);

-- Extrato de pontos: positivo quando o cliente comparece, negativo quando troca por recompensa.
CREATE TABLE pontos (
  id INTEGER PRIMARY KEY,
  cliente_id INTEGER NOT NULL REFERENCES usuarios (id),
  agendamento_id TEXT UNIQUE REFERENCES agendamentos (id),
  valor INTEGER NOT NULL,
  motivo TEXT NOT NULL,
  criado_em TEXT NOT NULL
);
CREATE INDEX pontos_cliente ON pontos (cliente_id);

CREATE TABLE recompensas (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  pontos INTEGER NOT NULL CHECK (pontos > 0),
  ativo INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE produtos (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  marca TEXT NOT NULL DEFAULT '',
  categoria TEXT NOT NULL DEFAULT '',
  descricao TEXT NOT NULL DEFAULT '',
  preco INTEGER NOT NULL CHECK (preco >= 0),
  foto TEXT NOT NULL DEFAULT '',
  destaque INTEGER NOT NULL DEFAULT 0,
  ativo INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE conteudos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, -- não repete número: uma lista aberta não aponta para o corte de outra pessoa
  tipo TEXT NOT NULL CHECK (tipo IN ('foto', 'video')),
  titulo TEXT NOT NULL,
  url TEXT NOT NULL,
  ativo INTEGER NOT NULL DEFAULT 1,
  barbeiro_id INTEGER REFERENCES barbeiros (id) -- quem publicou; vazio é da barbearia
);

-- Avaliação do barbeiro, uma por atendimento concluído. A nota vale na hora; o comentário só aparece no site com ativo = 1.
CREATE TABLE depoimentos (
  id INTEGER PRIMARY KEY,
  agendamento_id TEXT NOT NULL UNIQUE REFERENCES agendamentos (id),
  barbeiro_id INTEGER NOT NULL REFERENCES barbeiros (id),
  nome TEXT NOT NULL,
  nota INTEGER NOT NULL CHECK (nota BETWEEN 1 AND 5),
  texto TEXT NOT NULL DEFAULT '',
  ativo INTEGER NOT NULL DEFAULT 0,
  criado_em TEXT NOT NULL
);
CREATE INDEX depoimentos_barbeiro ON depoimentos (barbeiro_id, ativo);
CREATE INDEX depoimentos_ativo ON depoimentos (ativo);

-- A média fica pronta em barbeiros: o site mostra em toda visita e não pode reler todas as avaliações.
CREATE TRIGGER avaliacao_nova AFTER INSERT ON depoimentos
BEGIN UPDATE barbeiros SET avaliacoes = avaliacoes + 1, soma_notas = soma_notas + NEW.nota WHERE id = NEW.barbeiro_id; END;
CREATE TRIGGER avaliacao_apagada AFTER DELETE ON depoimentos
BEGIN UPDATE barbeiros SET avaliacoes = avaliacoes - 1, soma_notas = soma_notas - OLD.nota WHERE id = OLD.barbeiro_id; END;

CREATE TABLE workshops (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  titulo TEXT NOT NULL,
  resumo TEXT NOT NULL DEFAULT '',
  descricao TEXT NOT NULL DEFAULT '',
  instrutor TEXT NOT NULL DEFAULT '',
  local TEXT NOT NULL DEFAULT '',
  inicio TEXT NOT NULL,
  fim TEXT NOT NULL,
  vagas INTEGER NOT NULL CHECK (vagas > 0),
  preco INTEGER NOT NULL DEFAULT 0 CHECK (preco >= 0),
  foto TEXT NOT NULL DEFAULT '',
  video TEXT NOT NULL DEFAULT '',
  ativo INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE inscricoes (
  id TEXT PRIMARY KEY,
  workshop_id INTEGER NOT NULL REFERENCES workshops (id),
  cliente_id INTEGER NOT NULL REFERENCES usuarios (id),
  status TEXT NOT NULL CHECK (status IN ('pendente', 'confirmada', 'espera', 'recusada', 'cancelada')),
  criado_em TEXT NOT NULL,
  UNIQUE (workshop_id, cliente_id)
);

CREATE TABLE caixas (
  id INTEGER PRIMARY KEY,
  aberto_em TEXT NOT NULL,
  aberto_por INTEGER NOT NULL REFERENCES usuarios (id),
  troco INTEGER NOT NULL CHECK (troco >= 0),
  fechado_em TEXT NOT NULL DEFAULT '',
  fechado_por INTEGER REFERENCES usuarios (id),
  esperado INTEGER,
  contado INTEGER,
  observacao TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX um_caixa_aberto ON caixas (fechado_em) WHERE fechado_em = '';

CREATE TABLE movimentos (
  id INTEGER PRIMARY KEY,
  caixa_id INTEGER NOT NULL REFERENCES caixas (id),
  tipo TEXT NOT NULL CHECK (tipo IN ('sangria', 'suprimento')),
  valor INTEGER NOT NULL CHECK (valor > 0),
  descricao TEXT NOT NULL,
  criado_em TEXT NOT NULL
);

CREATE TABLE vendas (
  id TEXT PRIMARY KEY,
  caixa_id INTEGER NOT NULL REFERENCES caixas (id),
  agendamento_id TEXT REFERENCES agendamentos (id),
  cliente_nome TEXT NOT NULL DEFAULT '',
  forma TEXT NOT NULL CHECK (forma IN ('dinheiro', 'pix', 'debito', 'credito')),
  total INTEGER NOT NULL CHECK (total >= 0),
  criado_em TEXT NOT NULL,
  criado_por INTEGER NOT NULL REFERENCES usuarios (id),
  estornada_em TEXT NOT NULL DEFAULT ''
);
CREATE INDEX vendas_data ON vendas (criado_em);
CREATE INDEX vendas_caixa ON vendas (caixa_id);
CREATE UNIQUE INDEX venda_unica_por_agendamento ON vendas (agendamento_id) WHERE agendamento_id IS NOT NULL AND estornada_em = '';

-- A comissão é gravada na venda: mudar o percentual depois não altera o passado.
CREATE TABLE venda_itens (
  id INTEGER PRIMARY KEY,
  venda_id TEXT NOT NULL REFERENCES vendas (id),
  tipo TEXT NOT NULL CHECK (tipo IN ('servico', 'produto')),
  nome TEXT NOT NULL,
  qtd INTEGER NOT NULL CHECK (qtd > 0),
  valor INTEGER NOT NULL CHECK (valor >= 0),
  barbeiro_id INTEGER REFERENCES barbeiros (id),
  comissao INTEGER NOT NULL DEFAULT 0,
  comissao_paga_em TEXT NOT NULL DEFAULT ''
);
CREATE INDEX venda_itens_venda ON venda_itens (venda_id);

CREATE TABLE despesas (
  id INTEGER PRIMARY KEY,
  data TEXT NOT NULL,
  categoria TEXT NOT NULL,
  descricao TEXT NOT NULL,
  valor INTEGER NOT NULL CHECK (valor > 0)
);

-- A cota grátis do D1 conta linhas lidas, e o painel consulta estas tabelas o dia todo.
CREATE INDEX bloqueios_fim ON bloqueios (fim);
CREATE INDEX inscricoes_status ON inscricoes (status);
CREATE INDEX movimentos_caixa ON movimentos (caixa_id);
