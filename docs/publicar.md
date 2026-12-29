# Como publicar

Passo a passo da primeira publicação, das atualizações e da cópia do banco.

**A. O envio de e-mails**

1. Crie uma conta grátis em resend.com. No primeiro teste, use a sua. **Sem domínio confirmado, só o e-mail dessa conta recebe o código.**
2. Em API Keys, crie uma chave com a permissão "Sending access", que só envia. Ela aparece uma vez só.

**Entrada com o Google** (grátis, sem segredo para guardar)

1. Em console.cloud.google.com, crie um projeto e abra "Google Auth Platform". Preencha o nome da barbearia e o e-mail de contato, e escolha o público "Externo".
2. Em "Clientes", crie um cliente do tipo "Aplicativo da Web". Em "Origens JavaScript autorizadas", ponha o endereço do site com `https://` e sem barra no fim. Para testar neste computador, ponha também `http://localhost` e `http://localhost:5173`. Deixe os "URIs de redirecionamento" em branco.
3. Copie o "ID do cliente" para `GOOGLE_CLIENTE`, em `wrangler.jsonc`. Ele é público. A "chave secreta" que o Google mostra não é usada: não guarde em lugar nenhum.
4. Em "Branding", preencha a página inicial e a política de privacidade (`/privacidade`) e salve. Não ponha logo: ela obriga a passar pela análise do Google. Depois, em "Público-alvo", publique o aplicativo. Enquanto ele estiver "Em teste", só entram os e-mails que você listar ali.
5. Trocou o endereço do site? Acrescente o novo no passo 2, ou o botão para de funcionar.

**B. O site.** Faça primeiro um teste, na sua conta e com os seus e-mails.

1. Crie uma conta grátis em cloudflare.com e ligue o computador a ela: `npx wrangler login`.
2. Crie o banco: `npx wrangler d1 create guerreiro`. O aviso amarelo sobre usar o programa `cf` pode ser ignorado. Se ele perguntar se deve alterar a configuração, responda que não.
3. Copie o `database_id` que apareceu e cole em `wrangler.jsonc`, no lugar dos zeros. Não mexa no `preview_database_id`: ele é a demonstração do computador.
4. Na Cloudflare, em Turnstile, crie uma verificação para o endereço do site. No primeiro teste esse endereço só aparece no passo 7: ponha qualquer nome e corrija depois. Ela dá uma chave pública e um segredo.
5. Rode `npm run chaves`. Ele cria a chave pública e o segredo do lembrete. **Guarde o par**: se trocar depois, todo lembrete ligado para de funcionar.
6. Ainda em `wrangler.jsonc`, preencha `TURNSTILE_CHAVE` e `AVISOS_CHAVE`, que são as chaves públicas. No primeiro teste, troque o `REMETENTE` por `Guerreiro Barbershop <onboarding@resend.dev>`, o endereço de teste do Resend. No arquivo `.dev.vars`, que só vale neste computador, confira se existe a linha `TURNSTILE_CHAVE=`, sem nada depois do igual: sem ela, ninguém entra na demonstração.
7. Publique: `npm run deploy`. Ele roda os testes antes e para se algum falhar. Depois pergunta se pode criar as tabelas no banco: responda que sim. Na primeira vez também pede um nome para o seu endereço `.workers.dev`. No fim, mostra o link do site, que fica em branco até o passo 9. **Volte ao Turnstile e ponha esse endereço, sem `https://`, na lista de endereços da verificação**: sem isso ninguém consegue entrar.
8. Guarde os três segredos, um comando por vez: `npx wrangler secret put RESEND_SEGREDO`, com a chave da parte A, e depois o mesmo com `TURNSTILE_SEGREDO` e `AVISOS_SEGREDO`. Ele pede o valor na hora; não o escreva em arquivo nenhum.
9. Em `db/inicial.sql`, troque o nome da barbearia, troque `Dono` pelo nome da pessoa e ponha o e-mail dela. No primeiro teste, use o e-mail da sua conta do Resend. Confira letra por letra: o painel não muda nome nem e-mail da equipe. Rode uma única vez: `npx wrangler d1 execute DB --remote --file=db/inicial.sql`. **Não carregue `db/demo/demo.sql` no site real.**
10. Abra o link, toque em Entrar e em "Esqueci ou não tenho senha", crie a senha com o código enviado a esse e-mail e cadastre pelo painel, nesta ordem: dados da barbearia (endereço, WhatsApp, frase, razão social, CNPJ e e-mail), serviços, barbeiros com horários e serviços, produtos e acessos da equipe. **Crie pelo menos um acesso de recepção**: o dono não vê os pedidos, e sem ela ninguém os aceita. Cada e-mail tem uma função só, então, se o dono também atende o balcão, use outro e-mail dele. Se o código não chegar, rode `npx wrangler tail` e peça outro para ver o motivo. Se o Resend aceitou e mesmo assim não chegou, o motivo está em Emails, no painel dele: o site não fica sabendo.

**C. O site de verdade**, na conta da barbearia:

1. A barbearia cria a conta grátis na Cloudflare e convida o seu e-mail como membro, sem passar senha. O domínio `.com.br` se registra no Registro.br, porque a Cloudflare não vende essa terminação. Na Cloudflare, adicione o domínio no plano grátis e copie os dois servidores DNS que ela mostrar para o Registro.br, com o DNSSEC desligado. Quando ele aparecer como ativo, ligue a opção "Always Use HTTPS".
2. Apague o site de teste **antes de mexer em `wrangler.jsonc`**, com `npx wrangler delete` e `npx wrangler d1 delete guerreiro`. Se ele perguntar a conta, escolha a sua. Depois rode `npx wrangler logout`.
3. Acrescente em `wrangler.jsonc` o `account_id` dela e `"routes": [{ "pattern": "dominio-da-barbearia.com.br", "custom_domain": true }, { "pattern": "www.dominio-da-barbearia.com.br", "custom_domain": true }]`. Em `index.html`, troque o `/marca/logo.png` da linha `og:image` por `https://dominio-da-barbearia.com.br/marca/logo.png`: sem o endereço completo, o link no WhatsApp sai sem a logo. Se o domínio já tem site, escolha com a barbearia o endereço que vai apontar para este.
4. A barbearia cria a conta grátis no Resend. Em Domains, adicione o domínio, escolha a região São Paulo e copie para o DNS da Cloudflare os registros que ele mostrar. Espere aparecer como confirmado: **sem isso, os clientes não recebem o código**. Volte o `REMETENTE` para um endereço desse domínio. Ele não precisa existir como caixa de entrada.
5. Repita as partes A e B nas contas da barbearia, com chaves novas e sem o endereço de teste do Resend.

Para publicar uma mudança depois, só `npm run deploy`. O banco e os cadastros continuam como estão. **Depois da primeira publicação, nunca edite os arquivos de `db/migrations/`**: mudança de tabela vai num arquivo novo, `0004_nome.sql`, e assim por diante. O comando já aplica os novos.

**Cópia do banco.** Rode `npm run copia` uma vez por mês. Ele cria `copia.sql` e `copia-pronta.sql`, com as fotos grandes divididas para caber no limite da Cloudflare. Ela tem nome e telefone dos clientes: guarde fora da pasta do projeto e **apague depois de 90 dias**, que é o prazo prometido na página Privacidade.

**Para restaurar:** crie um banco novo e vazio, com `npx wrangler d1 create guerreiro2`, troque o `database_name` e o `database_id` em `wrangler.jsonc`, rode `npx wrangler d1 execute DB --remote --file=copia-pronta.sql` e depois `npm run deploy`. Em seguida, apague de novo os clientes que pediram exclusão depois da data da cópia. E desative de novo, em Acessos da equipe, quem saiu depois dessa data.

**Quem pediu exclusão e nunca teve conta** (a recepção marcou por telefone) não aparece na lista de Clientes. Procure pelo telefone, só com números, e apague:

```powershell
npx wrangler d1 execute DB --remote --command "UPDATE vendas SET cliente_nome = 'Conta excluída' WHERE agendamento_id IN (SELECT id FROM agendamentos WHERE cliente_id IS NULL AND cliente_telefone = '19999990000')"
```

```powershell
npx wrangler d1 execute DB --remote --command "UPDATE agendamentos SET cliente_nome = 'Conta excluída', cliente_telefone = '', observacao = '' WHERE cliente_id IS NULL AND cliente_telefone = '19999990000'"
```

**Venda errada de um caixa já fechado** (só com o caixa ligado) não dá para estornar pela tela. Ache a venda pelo total, em centavos (R$ 600,00 é 60000), e pela data:

```powershell
npx wrangler d1 execute DB --remote --command "SELECT id, criado_em, cliente_nome, forma, total FROM vendas WHERE total = 60000 AND estornada_em = '' AND criado_em >= '2026-12-22'"
```

Depois estorne com o `id` que apareceu:

```powershell
npx wrangler d1 execute DB --remote --command "UPDATE vendas SET estornada_em = criado_em WHERE id = 'ID-DA-VENDA' AND estornada_em = ''"
```

A venda sai do faturamento, e o atendimento dos últimos 7 dias volta para "A receber". O caixa que já foi fechado não muda.

**Para a próxima barbearia**, copie a pasta e troque:
- `wrangler.jsonc`, com um banco e chaves novas de lembrete e de antirrobô;
- as imagens da marca, em `public/marca/`: logo e faixas, uma para cada modo. E os ícones do aplicativo: `favicon.*` e `apple-touch-icon.png`, que ficam direto em `public/`, e os de `public/icones/` (`icone-*.png` e `aviso.png`, que precisa ser uma silhueta branca sem fundo). Os ícones são a própria logo em fundo branco; na aba do navegador (`favicon.*`) ela vai sem fundo e sem as letras, que ali não dá para ler, e fica clara quando o aparelho está no modo escuro. Ao trocar, some 1 ao `?v=` em `index.html` e em `public/manifest.webmanifest`;
- o nome e as cores em `public/manifest.webmanifest`, e as cores em `src/estilo.css`;
- as cores do e-mail, em `worker/email.ts`;
- em `index.html`, o título, a descrição, as linhas `og:` e `apple-mobile-web-app-title`;
- as medidas das faixas em `Fachada`, no `src/site/Inicio.tsx`.

O resto é cadastro no painel. **A capa e a tela Entrar montam a logo com quatro peças de `public/marca/logo-*.svg`** (`emblema`, `lamina`, `cabo` e `nome`), para a navalha se abrir. Com outra logo, ponha o desenho inteiro num grupo `<g id="emblema">` com a mesma área de desenho, e apague as outras três peças em `Fachada`: sem isso, a capa fica sem logo. O horário é sempre o de Brasília: não serve para barbearia em outro fuso.
