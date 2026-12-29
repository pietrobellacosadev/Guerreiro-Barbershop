<div align="center">

<img src="public/icones/icone-192.png" alt="Logo da Guerreiro Barbershop" width="112">

# Guerreiro Barbershop

**Site e sistema de agendamento para barbearias**

O cliente marca o horário pelo celular. A recepção confirma. O dono acompanha os resultados.

[**Abrir o site**](https://agenda.guerreiro-barbershop.workers.dev) · [Como rodar](#como-rodar) · [Como publicar](#como-publicar)

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_4-0F172A?logo=tailwindcss&logoColor=38BDF8)
![Hono](https://img.shields.io/badge/Hono-E36002?logo=hono&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers_+_D1-F38020?logo=cloudflare&logoColor=white)

</div>

![Página inicial do site](docs/telas/inicio.webp)

## Sobre

Um site com a marca da barbearia, junto com o painel que a equipe usa no dia a dia. Funciona no computador e no celular, onde também pode ser instalado como aplicativo.

Cada barbearia tem a própria publicação e o próprio banco de dados. O projeto foi pensado para caber nos planos gratuitos da Cloudflare e do Resend.

**O site não recebe pagamentos nem pede dados de cartão.** Ele serve para reservar horários e mostrar o catálogo. O pagamento é feito no balcão.

## Telas

| Início | Agendar | Produtos |
| :---: | :---: | :---: |
| <img src="docs/telas/inicio-celular.webp" alt="Página inicial no celular, em modo escuro" width="250"> | <img src="docs/telas/agendar-celular.webp" alt="Escolha do dia e do horário no celular" width="250"> | <img src="docs/telas/produtos-celular.webp" alt="Catálogo de produtos no celular" width="250"> |

**Agenda da equipe**

![Agenda do dia, com uma coluna por barbeiro](docs/telas/agenda.webp)

**Financeiro**

![Financeiro em modo escuro, com gráficos de faturamento e presença](docs/telas/financeiro.webp)

<sub>Os clientes, horários e valores das imagens são fictícios.</sub>

## O que cada pessoa faz

| Quem | O que pode fazer |
| --- | --- |
| **Visitante** | Ver serviços, produtos, cortes, workshops, avaliações e os próximos horários livres |
| **Cliente** | Agendar e desmarcar, reservar vaga em workshops, avaliar o barbeiro depois do atendimento e receber lembrete 2 horas antes |
| **Barbeiro** | Ver a própria agenda, registrar presença, bloquear horários, publicar cortes e ler as próprias avaliações |
| **Recepção** | Aceitar ou recusar pedidos, marcar horários, consultar clientes e cadastrar produtos e barbeiros |
| **Dono** | Ver a agenda de todos, o financeiro, as avaliações, os cadastros e os acessos da equipe |

## Tecnologias

| Parte | Ferramentas |
| --- | --- |
| Telas | React 19, TypeScript, Tailwind CSS 4, React Router, Glisse, Motion e ECharts |
| Servidor | Hono, em um Cloudflare Worker |
| Banco de dados | Cloudflare D1 (SQLite) |
| Entrada | Conta do Google ou e-mail e senha, com o e-mail confirmado por um código do Resend |
| Antirrobô | Cloudflare Turnstile |
| Lembretes | Notificações do navegador (Web Push), enviadas por uma tarefa a cada 15 minutos |

```mermaid
flowchart LR
    P[Navegador ou aplicativo] --> W[Cloudflare Worker]
    W --> S[Telas em React]
    W --> D[(Banco D1)]
    W --> R[Resend: código por e-mail]
    W --> G[Google: entrada com a conta]
    W --> T[Turnstile: antirrobô]
    C[Tarefa a cada 15 minutos] --> W
    W --> N[Notificação de lembrete]
```

## Como rodar

Você precisa do [Node.js](https://nodejs.org) 24 ou mais novo.

**1. Instale as dependências**

```bash
npm install
```

**2. Crie o arquivo `.dev.vars`** na raiz do projeto, com esta linha. Ela desliga o antirrobô neste computador:

```ini
TURNSTILE_CHAVE=
```

**3. Monte o banco de demonstração**

```bash
npm run db
```

> [!WARNING]
> Este comando **apaga o banco local** e cria outro com dados fictícios. Ele não toca no banco publicado. Rode com o site fechado.

**4. Abra o site**

```bash
npm run dev
```

O endereço é http://localhost:5173. Na tela **Entrar** há botões para testar como cliente, barbeiro, recepção ou dono. Eles só existem no computador, nunca no site publicado.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Abre o site neste computador |
| `npm run build` | Confere os tipos e monta a versão final |
| `npm test` | Roda os testes das regras e do servidor |
| `npm run test:fluxo` | Testa o caminho completo. Precisa do site aberto e **grava no banco local** |
| `npm run db` | Recria o banco de demonstração. **Apaga o banco local** |
| `npm run chaves` | Cria o par de chaves dos lembretes |
| `npm run deploy` | Testa, monta, atualiza as tabelas e publica |
| `npm run copia` | Baixa uma cópia do banco publicado |

> [!CAUTION]
> A cópia do banco tem nomes e telefones de clientes. Guarde fora da pasta do projeto e nunca envie para o GitHub.

## Pastas

```text
├── src/
│   ├── site/        telas do cliente
│   ├── painel/      telas da equipe
│   └── comum/       o que as duas usam: componentes, tema e conversa com o servidor
├── worker/          servidor: login, agenda, painel, financeiro, e-mail e lembretes
├── compartilhado/   regras de horário usadas pelas telas e pelo servidor
├── db/
│   ├── migrations/  criação das tabelas
│   ├── demo/        dados fictícios
│   └── inicial.sql  primeira carga de um site real
├── public/          logo, ícones e arquivos do aplicativo
├── ferramentas/     criação de chaves e cópia do banco
├── test/            testes
└── docs/            como publicar e imagens deste documento
```

## Como publicar

Depois da primeira configuração, basta um comando:

```bash
npm run deploy
```

A primeira publicação também pede a criação do banco, das chaves e do primeiro acesso. O passo a passo está na [docs/publicar.md](docs/publicar.md).

As configurações públicas ficam em `wrangler.jsonc`. Os segredos ficam só na Cloudflare, guardados com `npx wrangler secret put NOME`:

| Segredo | Para que serve |
| --- | --- |
| `RESEND_SEGREDO` | Enviar o código de acesso por e-mail |
| `TURNSTILE_SEGREDO` | Conferir a verificação antirrobô |
| `AVISOS_SEGREDO` | Assinar as notificações de lembrete |

> [!IMPORTANT]
> O botão do Google só aparece com `GOOGLE_CLIENTE` preenchido em `wrangler.jsonc`. Sem um domínio confirmado no Resend, só o e-mail dono da conta recebe o código. Para atender clientes de verdade, confirme o domínio e atualize o `REMETENTE`.

## Segurança

- E-mail confirmado por um código de 6 números que vale 10 minutos e aceita 5 tentativas.
- A senha digitada não sai do aparelho: ele envia o resultado de um cálculo com ela (PBKDF2, 600 mil voltas), e o banco guarda só o hash. Dez erros em uma hora bloqueiam a entrada com senha até essa hora passar.
- O acesso dura 15 dias para clientes e 24 horas para a equipe.
- Códigos e acessos são guardados embaralhados (hash), nunca como texto puro.
- O servidor confere a permissão em cada pedido, não só a tela.
- O próprio banco impede dois atendimentos no mesmo horário com o mesmo barbeiro.
- O cliente pode pedir a exclusão dos próprios dados.

## Branches

| Branch | Uso |
| --- | --- |
| `main` | Versão estável |
| `Dev` | Todas as alterações em andamento |

## Licença

O código está aqui para consulta, com todos os direitos reservados. Para usar, peça autorização. A marca e a logo pertencem à Guerreiro Barbershop.
