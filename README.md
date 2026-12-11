# Nutrindo

Conecta nutricionistas e pacientes: o nutri monta e envia dietas; o paciente acompanha calorias e macros de forma simples.

## Stack

- **Monorepo:** pnpm + Turborepo
- **Web:** Next.js (App Router) + Tailwind, hospedado na Vercel
- **API:** tRPC (`packages/api`), independente do Next para ser reaproveitada pelo app mobile (Expo) no futuro
- **Banco / Auth / Storage:** Supabase (Postgres, região São Paulo) + Drizzle ORM
- **IA:** API do Claude (a integrar)

```
apps/
  web/         Next.js
packages/
  api/         routers tRPC (lógica de negócio)
  core/        schemas Zod e cálculos nutricionais (compartilhado)
  db/          schema Drizzle, client e migrations
```

## Primeiros passos (desenvolvimento local)

Requer Node 22+, pnpm e Docker em execução.

1. `pnpm install`
2. `pnpm supabase:start` sobe o Supabase local no Docker: Postgres, Auth, API, Studio e Mailpit. Na primeira vez baixa as imagens, alguns GB.
3. Crie `apps/web/.env.local` com os valores de `pnpm exec supabase status -o env`:
   ```
   NEXT_PUBLIC_SUPABASE_URL=<API_URL>
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<PUBLISHABLE_KEY>
   DATABASE_URL=<DB_URL>
   DIRECT_URL=<DB_URL>
   SUPABASE_SECRET_KEY=<SECRET_KEY>
   APP_URL=http://127.0.0.1:3200
   SMTP_URL=smtp://127.0.0.1:54325
   EMAIL_FROM="Nutrindo <nao-responda@nutrindo.test>"
   NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=false
   ```
   O que cada variável faz está em `apps/web/.env.example`. `SUPABASE_SECRET_KEY` é privilegiada: só os scripts locais a leem, nunca vai para a Vercel nem ganha o prefixo `NEXT_PUBLIC_`.
4. `pnpm db:migrate` cria as tabelas, `pnpm db:seed` importa a TACO (597 alimentos) com os nomes amigáveis e as medidas caseiras de referência, e `pnpm db:seed:dev` cria as contas e o cenário de teste (veja "Contas de teste").
5. `pnpm build` e depois `pnpm --filter @nutrindo/web start -p 3200`; abra http://127.0.0.1:3200

Use sempre `127.0.0.1` (não `localhost`): o `site_url` do Auth local usa esse host e o cookie da sessão não acompanha a troca de host.

Endereços locais:

| Serviço | URL |
|---|---|
| Supabase Studio (banco, usuários) | http://127.0.0.1:54323 |
| Mailpit (e-mails do Auth) | http://127.0.0.1:54324 |
| API do Supabase | http://127.0.0.1:54321 |
| Postgres | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` |

`pnpm supabase:stop` desliga os containers e mantém os dados. Para apagar tudo: `pnpm exec supabase stop --no-backup`.

Mudanças em `supabase/config.jsonc` (ou nos templates de e-mail em `supabase/templates/`) exigem `pnpm supabase:stop` e `pnpm supabase:start`. Os dados ficam no volume.

O Auth local pede confirmação de e-mail, envia link e código de 6 dígitos (válidos por 15 minutos) e exige senha de 8 caracteres. Os e-mails do Auth e os convites do app (SMTP na porta 54325) aparecem no Mailpit.

### Contas de teste

`pnpm db:seed:dev` (só no Supabase local; recusa rodar se as URLs não forem `127.0.0.1`/`localhost`) apaga todas as contas `@nutrindo.test`, com os dados delas, e recria o cenário abaixo. Pode rodar quantas vezes quiser; as datas (planos, check-ins dos últimos 30 dias) ficam relativas ao dia de hoje em São Paulo. As contas estão em `packages/db/src/seed/dev/users.ts`.

Senha de todas as contas: `nutrindo-local-2026`

| Papel | E-mail | O que tem |
|---|---|---|
| Nutricionista principal | `nutri@nutrindo.test` | 48 pacientes (46 ativos), planos publicados, arquivados e rascunhos, 7 modelos, 4 alimentos próprios com medida própria, check-ins. Faixa Essencial, com assinatura fictícia (veja "Assinatura") |
| Segunda nutricionista | `nutri2@nutrindo.test` | 2 pacientes e 1 modelo (para conferir que uma nutricionista não vê os dados da outra) |
| Paciente (Marina) | `marina@nutrindo.test` | Vínculo aceito com a principal, atendimento remoto (LGPD e TCLE), plano vigente, rascunho em edição e check-ins |
| Paciente (Rafael) | `rafael@nutrindo.test` | Vínculo aceito, plano publicado ainda não lido |
| Paciente (Tiago) | `tiago@nutrindo.test` | Vínculo aceito, sem plano |
| Paciente sem nutricionista | `paciente@nutrindo.test` | Conta de paciente sem vínculo |

Os demais pacientes da principal não têm conta (e-mails `@exemplo.test`, que não existem). Convite pendente de teste (Beatriz, atendimento remoto): http://127.0.0.1:3200/convite/demo-beatriz — para aceitar, crie a conta com `beatriz@nutrindo.test` (o próximo `pnpm db:seed:dev` apaga essa conta).

Essas credenciais valem só para o banco local. Não as use em produção nem as copie para issues ou relatórios.

O schema do banco é gerenciado pelo Drizzle (`packages/db/drizzle`), não pela pasta `supabase/migrations`. A pasta `supabase/` guarda só a configuração do ambiente local.

### Produção

Crie um projeto no Supabase (região South America / São Paulo), preencha as variáveis com os dados dele (veja `apps/web/.env.example`) e rode `pnpm db:migrate` e `pnpm db:seed` apontando para ele.

### Login com Google

O código fica pronto, mas o botão só aparece com `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=true`, e o provedor só funciona depois de criar as credenciais:

1. No Google Cloud Console, em APIs e serviços > Credenciais, crie um "ID do cliente OAuth" do tipo **Aplicativo da Web** (configure antes a tela de consentimento, se pedir).
2. Em "URIs de redirecionamento autorizados", inclua:
   - local: `http://127.0.0.1:54321/auth/v1/callback`
   - produção: `https://<project-ref>.supabase.co/auth/v1/callback`
3. **Local:** exporte as duas variáveis no shell antes de subir o Supabase, troque `auth.external.google.enabled` para `true` em `supabase/config.jsonc` (sem versionar essa troca) e reinicie:
   ```
   export SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID=<client id>
   export SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=<client secret>
   pnpm supabase:stop && pnpm supabase:start
   ```
   Depois ligue `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=true` em `apps/web/.env.local` e refaça o build.
4. **Produção:** no painel do Supabase, em Authentication > Sign In / Providers > Google, informe o client id e o secret; em Authentication > URL Configuration, ponha o domínio do app em Site URL e `https://<seu-dominio>/**` nas Redirect URLs. Na Vercel, `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=true`.

### E-mail em produção

O SMTP embutido do Supabase limita a 2 e-mails por hora e não serve para o piloto. Antes de abrir para pacientes:

- **Auth** (link de acesso, confirmação, recuperação): configure um SMTP próprio no painel (Authentication > Emails > SMTP Settings) e copie os templates de `supabase/templates/` para Authentication > Emails > Templates.
- **Convites do app:** preencha `SMTP_URL` e `EMAIL_FROM` na Vercel com o mesmo provedor. Sem `SMTP_URL`, o convite funciona só por link (copiar ou WhatsApp).
- **Remetente `@nutrindo.app.br`:** o provedor de SMTP só entrega com os registros SPF e DKIM dele no DNS do domínio (onde o DNS estiver: Registro.br ou Vercel).

### Assinatura (Mercado Pago)

O nutricionista assina uma faixa paga pelo Mercado Pago Assinaturas, só com cartão de crédito recorrente. A diferença da subida de faixa é paga à parte, pelo Checkout Pro (cartão ou Pix). As faixas e os preços ficam em `packages/core/src/billing.ts`.

- **Checkout hospedado:** a API cria a assinatura no Mercado Pago (`/preapproval`, status `pending`) e manda a pessoa para o `init_point`. O Nutrindo não pede nem guarda dado de cartão, e o `payer_email` não fica no banco. O Mercado Pago só aprova se o e-mail informado for o da conta dele.
- **Estado:** tabela `subscriptions`. O Mercado Pago é a fonte da verdade: a mesma reconciliação (consulta a assinatura ou a fatura pelo id e grava o estado) roda no webhook e na leitura de "Meu plano" e da volta do checkout enquanto há contratação pendente. A volta do checkout (`back_url`) é `${APP_URL}/configuracoes/pagamento/retorno`.
- **Subir de faixa:** a API calcula a diferença proporcional, (preço novo − preço atual) × dias até a próxima cobrança ÷ dias do ciclo, com a data da próxima cobrança lida do Mercado Pago, e grava o valor na tabela `plan_changes`. A tela mostra o valor e a conta antes de pagar. O pagamento é uma preferência do Checkout Pro (`external_reference` = id da troca, sem boleto) que vale 1 hora. A faixa maior só vale depois que a API consulta o pagamento no Mercado Pago (webhook do tópico `payment` e a volta do checkout) e confere status aprovado, valor, moeda, referência, a validade da troca e o ciclo da assinatura; aí a assinatura passa ao preço novo (`PUT transaction_amount`). O mesmo pagamento repetido não muda nada, e um segundo pagamento da mesma troca não libera de novo. Se a diferença ficar abaixo de R$ 5 (`MIN_PRORATION_AMOUNT`), não há cobrança agora: a subida fica para a próxima cobrança, já no preço novo.
- **Estorno manual:** um pagamento aprovado que não libera a faixa (troca expirada ou substituída, valor divergente, assinatura cancelada ou renovada no meio do caminho, ou pagamento duplicado) aparece no log da Vercel com o id da troca e do pagamento, e fica em `plan_changes.mp_payment_id` de uma troca não aplicada (`select * from plan_changes where status <> 'applied' and mp_payment_id is not null`). Estorne pelo painel do Mercado Pago.
- **Descer ou cancelar:** descer para outra faixa paga muda o valor e vale na próxima cobrança (a data vem do Mercado Pago); cancelar encerra no Mercado Pago na hora e mantém a faixa paga até o fim do período já pago.
- **Atraso:** cobrança recusada marca o atraso (uma recusa de um ciclo já pago depois é ignorada). No 15º dia, o cron diário (`/api/cron/assinaturas`, em `apps/web/vercel.json`) confere a assinatura no Mercado Pago: se houve cobrança aprovada depois do atraso, só limpa o atraso; senão, cancela a assinatura e a conta volta à faixa gratuita.
- **Limite:** o número de pacientes ativos é conferido também no servidor, ao cadastrar, importar e reativar.

Variáveis (só no servidor, nunca com `NEXT_PUBLIC_`): `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` e `CRON_SECRET` (veja `apps/web/.env.example`). Sem `MP_ACCESS_TOKEN`, a tela de pagamento avisa que o pagamento está indisponível; sem `MP_WEBHOOK_SECRET`, o webhook responde 503 e não muda nada.

**Webhook:** no painel do Mercado Pago, em Suas integrações > [aplicação] > Webhooks > Configurar notificações, use a URL `https://nutrindo.app.br/api/webhooks/mercado-pago` (modo produtivo) e marque os eventos de "Planos e assinaturas" (`subscription_preapproval` e `subscription_authorized_payment`) **e o evento "Pagamentos" (`payment`)**, usado na diferença da subida de faixa. Os três passam pela mesma validação do `x-signature`. Copie a assinatura secreta para `MP_WEBHOOK_SECRET`. As URLs de retorno não são configuradas no painel: saem do `APP_URL`.

**Teste no sandbox** (assinaturas não usam as credenciais `TEST-`):

1. Na conta real, em Suas integrações > Contas de teste, crie um usuário de teste **vendedor** e um **comprador**, os dois do Brasil.
2. Entre como vendedor de teste (janela anônima), crie uma aplicação e copie o access token `APP_USR-` dele para `MP_ACCESS_TOKEN`.
3. O webhook e a volta do checkout precisam de uma URL pública `https`: teste no deploy da Vercel (o `localhost` não recebe o webhook). Uma prévia com Deployment Protection devolve 401 ao Mercado Pago: use o endereço de produção com as contas de teste ou ligue "Protection Bypass for Automation".
4. Na tela de pagamento, informe o e-mail do **comprador de teste**. No checkout, entre como comprador (o código de 6 dígitos está nos dados da conta de teste) e pague com um cartão de teste, por exemplo Mastercard 5480 8328 0103 3311, CVV 123, validade 11/30, CPF 12345678909. O nome do titular decide o resultado: `APRO` aprova e `OTHE` recusa.
5. Subida de faixa: numa conta Essencial de teste, abra Meu plano > Profissional > "Mudar para esta". A tela mostra a diferença e a conta. Pague como comprador de teste (cartão `APRO` ou Pix) e confira que a volta mostra "Você está na faixa Profissional" e que o valor da assinatura passou a R$ 150 no painel do vendedor.
6. O roteiro completo e os pontos a confirmar estão em `DOCS/reports/11-12-2026/planreport_20261211093446.md`, seção "Validar no sandbox", mais os pontos da subida abaixo.

**Validar no sandbox, subida de faixa** (não confirmados na documentação):

| # | Ponto | Onde fica no código | Se o sandbox contrariar |
|---|---|---|---|
| S12 | Valor mínimo do Checkout Pro: a documentação não traz um mínimo da API (só o R$ 5 padrão de plugins). O código usa R$ 5 | `MIN_PRORATION_AMOUNT` em `packages/core/src/billing.ts` | Ajustar a constante |
| S13 | A preferência respeita `expires`/`expiration_date_to` e o Pix respeita `date_of_expiration` com 1 hora (a documentação recomenda 3 dias para meios offline) | `createPreference` em `apps/web/src/server/mercado-pago.ts` e `PLAN_CHANGE_TTL_MINUTES` | Aumentar a validade, ou tirar o Pix |
| S14 | O evento "Pagamentos" chega no mesmo webhook, com `data.id` na query e o mesmo `x-signature` | `handleMercadoPagoWebhook` | Ajustar o README e a leitura do `data.id` |
| S15 | A busca `GET /v1/payments/search?external_reference=` acha o pagamento do Checkout Pro logo depois de aprovado | `searchPayments` (volta do checkout) | A volta depende só do webhook |
| S16 | `summarized.last_charged_date` é a data da última cobrança **aprovada** da assinatura, e o `debit_date` da fatura vem preenchido | `expireOverdueSubscriptions` e `reconcileInvoice` | Trocar a conferência pela lista de faturas da assinatura |
| S17 | O `auto_return: "approved"` com `back_urls` no domínio de produção volta para a tela de retorno | `createPreference` | Tirar o `auto_return`: a pessoa volta pelo botão do Mercado Pago |

No banco local, `pnpm db:seed:dev` dá à `nutri@nutrindo.test` uma assinatura fictícia na Essencial (`mp_preapproval_id = dev-seed-nutri`), para ela poder cadastrar pacientes. Esse id não existe no Mercado Pago: mudar de faixa ou cancelar com ela falha.

Cobrança real só depois de aprovada: troque `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET` pelos da aplicação da conta real e configure o webhook nela.

Limitações conhecidas: quem cancela e assina de novo dentro do período pago começa a pagar na hora, e as duas cobranças se sobrepõem até o fim do período antigo. Um pagamento de cartão que fica em análise e só é aprovado depois de a troca expirar não libera a faixa e precisa de estorno manual.

## Scripts

| Comando | O que faz |
|---|---|
| `pnpm dev` | Sobe o app web em modo desenvolvimento (para conferir, prefira `pnpm build` + `pnpm --filter @nutrindo/web start -p 3200`) |
| `pnpm build` | Build de produção |
| `pnpm typecheck` | Checagem de tipos em todos os pacotes |
| `pnpm lint` | ESLint |
| `pnpm test` | Testes (Vitest) |
| `pnpm db:generate` | Gera migration a partir de `packages/db/src/schema.ts` |
| `pnpm db:migrate` | Aplica migrations no banco (usa `DIRECT_URL`) |
| `pnpm db:studio` | Abre o Drizzle Studio |
| `pnpm db:seed` | Importa a TACO na tabela `foods` e as medidas caseiras de referência (idempotente; produção e local) |
| `pnpm db:seed:dev` | Recria as contas e o cenário de teste (só no Supabase local) |
| `pnpm supabase:start` | Sobe o Supabase local no Docker |
| `pnpm supabase:stop` | Desliga o Supabase local |
| `pnpm supabase:status` | Mostra URLs e chaves do Supabase local |

## Deploy na Vercel

- **Root Directory:** `apps/web` (a Vercel detecta o monorepo pnpm/Turborepo)
- **Variáveis:** as mesmas do `.env.example`, exceto `DIRECT_URL` e `SUPABASE_SECRET_KEY`. Inclui `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` e `CRON_SECRET`
- **Região das functions:** `gru1` (São Paulo), perto do banco
- **Cron:** `apps/web/vercel.json` registra `/api/cron/assinaturas` uma vez por dia (09:00 UTC, 06:00 em São Paulo). A Vercel envia `CRON_SECRET` no header `Authorization`

### Domínio nutrindo.app.br

O endereço canônico é `https://nutrindo.app.br`; `www.nutrindo.app.br` redireciona para ele pelo `next.config.ts`. Fora do código:

1. **Banco, antes do deploy:** aplique a migration `0008` (tabelas `subscriptions` e `plan_changes`) no banco de produção com `pnpm db:migrate` apontando para ele. Sem ela, o código novo quebra o cadastro, a importação e a reativação de pacientes e a leitura do plano em todo o app. **Aviso:** as contas existentes começam na faixa gratuita (até 10 pacientes ativos). Quem já tem mais de 10 pacientes ativos não perde nada, mas deixa de cadastrar e reativar pacientes até assinar uma faixa paga. Confira quem é afetado antes: `select nutritionist_id, count(*) from patients where active group by 1 having count(*) > 10`.
2. **Vercel** (projeto existente): em Settings > Domains, adicione `nutrindo.app.br` e `www.nutrindo.app.br`, os dois no deploy de produção. Não configure outro redirect na Vercel. Em Settings > Environment Variables (Production), defina `APP_URL=https://nutrindo.app.br`, `EMAIL_FROM`, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` e `CRON_SECRET`, e faça um novo deploy (depois do passo 1).
3. **Registro.br:** na zona DNS de `nutrindo.app.br`, crie os registros que a Vercel mostrar em Domains (A no domínio raiz e CNAME no `www`), ou troque os servidores DNS pelos da Vercel. Se o e-mail sair de `@nutrindo.app.br`, crie também os registros SPF e DKIM do provedor de SMTP onde o DNS estiver.
4. **Supabase:** em Authentication > URL Configuration, Site URL `https://nutrindo.app.br` e Redirect URLs `https://nutrindo.app.br/**`.
5. **Mercado Pago:** a URL do webhook `https://nutrindo.app.br/api/webhooks/mercado-pago`, com os eventos "Planos e assinaturas" e "Pagamentos" (veja "Assinatura"). O `back_url` vem do `APP_URL`.
6. **Google OAuth**, se ligado: `https://nutrindo.app.br` nas origens autorizadas. O redirect continua sendo o do Supabase.
7. **Cron:** depois do deploy, confira em Settings > Cron Jobs que `/api/cron/assinaturas` aparece.

## Segurança

Dados de saúde são sensíveis (LGPD). Todas as tabelas têm RLS ligado e nenhuma policy, então a Data API do Supabase não expõe nada; o acesso passa pela API tRPC, que valida o usuário (cookie no web, `Authorization: Bearer` no mobile).
