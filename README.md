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
4. `pnpm db:migrate` cria as tabelas, `pnpm db:seed` importa a TACO (597 alimentos) com os nomes amigáveis e as medidas caseiras de referência, `pnpm db:seed:templates` grava os modelos prontos do Nutrindo e `pnpm db:seed:dev` cria as contas e o cenário de teste (veja "Contas de teste").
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
| Nutricionista principal | `nutri@nutrindo.test` | 48 pacientes (46 ativos), planos publicados, arquivados e rascunhos, 7 modelos, 4 alimentos próprios com medida própria, check-ins. Faixa Essencial, com assinatura fictícia (veja "Assinatura"). Contratações e pagamentos em 7 pacientes e chave Pix fictícia (veja abaixo) |
| Segunda nutricionista | `nutri2@nutrindo.test` | 2 pacientes e 1 modelo (para conferir que uma nutricionista não vê os dados da outra). Sem chave Pix cadastrada |
| Paciente (Marina) | `marina@nutrindo.test` | Vínculo aceito com a principal, atendimento remoto (LGPD e TCLE), plano vigente com duas dietas na semana (Proteica e Carboidrato, domingo sem dieta) e fim em 5 dias, rascunho em edição e check-ins |
| Paciente (Rafael) | `rafael@nutrindo.test` | Vínculo aceito, plano publicado ainda não lido |
| Paciente (Tiago) | `tiago@nutrindo.test` | Vínculo aceito, sem plano |
| Paciente sem nutricionista | `paciente@nutrindo.test` | Conta de paciente sem vínculo |

Contratações da principal (aba "Consultas" do paciente): Marina (pacote pago, restam 2 de 4), Lucas Ferreira (metade paga e uma falta que não descontou), Carla Lima (avulsa feita, pagamento vencido), João Souza (pacote concluído), Paulo Azevedo (pacote com validade vencida), Helena Prado (pacote encerrado com devolução, pagamento anulado e pacote novo) e Gustavo Ramos (inativo com valor a receber). A chave Pix da conta é o exemplo do manual do Banco Central: **não pague** as cobranças geradas com ela.

Os demais pacientes da principal não têm conta (e-mails `@exemplo.test`, que não existem). Convite pendente de teste (Beatriz, atendimento remoto): http://127.0.0.1:3200/convite/demo-beatriz — para aceitar, crie a conta com `beatriz@nutrindo.test` (o próximo `pnpm db:seed:dev` apaga essa conta).

Essas credenciais valem só para o banco local. Não as use em produção nem as copie para issues ou relatórios.

O schema do banco é gerenciado pelo Drizzle (`packages/db/drizzle`), não pela pasta `supabase/migrations`. A pasta `supabase/` guarda só a configuração do ambiente local.

### Produção

Crie um projeto no Supabase (região South America / São Paulo), preencha as variáveis com os dados dele (veja `apps/web/.env.example`) e rode `pnpm db:migrate` e `pnpm db:seed` apontando para ele.

**Modelos prontos:** `pnpm db:seed:templates` grava os modelos de `packages/db/src/seed/default-templates.ts`, visíveis a todas as contas. Rode em produção só depois da revisão de um nutricionista, e sempre depois da migration `0016_default_templates`, do deploy e do `pnpm db:seed` (que cadastra as medidas usadas neles). Rodar de novo atualiza os modelos; planos já criados não mudam.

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
- **Aviso da chave Pix:** o mesmo SMTP do app avisa o nutricionista quando a chave que recebe os pagamentos é cadastrada, trocada ou removida (a chave não vai no e-mail). Sem `SMTP_URL`, a mudança vale do mesmo jeito, sem aviso.
- **Remetente `@nutrindo.app.br`:** o provedor de SMTP só entrega com os registros SPF e DKIM dele no DNS do domínio (onde o DNS estiver: Registro.br ou Vercel).

### Assinatura (Mercado Pago)

O nutricionista assina uma faixa paga pelo Mercado Pago Assinaturas, com cartão de crédito recorrente informado na própria tela do Nutrindo, no formulário seguro do Mercado Pago (Card Payment Brick). Ninguém precisa de conta no Mercado Pago. A diferença da subida de faixa é paga na tela, com cartão ou Pix, pela API de Orders (`/v1/orders`). As faixas e os preços ficam em `packages/core/src/billing.ts`.

- **Cartão na tela:** o Brick devolve um token do cartão, de uso único e válido por 7 dias; o número do cartão não passa pelo servidor do Nutrindo. A API cria a assinatura (`POST /preapproval`) com `card_token_id` e `status: "authorized"`, e o `payer_email` é o e-mail de login, lido da sessão (nunca do navegador). Cartão recusado na criação: nada é gravado. Regularizar um atraso troca o cartão da assinatura (`PUT /preapproval/{id}` com `card_token_id`). Nada de e-mail, cartão ou CPF no banco nem no log; os motivos de recusa do cartão na diferença (`status_detail` da order, como `insufficient_amount`) viram mensagens próprias.
- **Estado:** tabela `subscriptions`. O Mercado Pago é a fonte da verdade: a mesma reconciliação (consulta a assinatura ou a fatura pelo id e grava o estado) roda no webhook e na leitura da tela de pagamento e de "Meu plano" enquanto há contratação pendente. A linha fica pendente ("confirmando") até a primeira cobrança ser aprovada.
- **Subir de faixa:** a API calcula a diferença proporcional, (preço novo − preço atual) × dias até a próxima cobrança ÷ dias do ciclo, com a data da próxima cobrança lida do Mercado Pago, e grava o valor na tabela `plan_changes` (a troca, que vale 1 hora). A tela mostra o valor e a conta antes de pagar. O pagamento é uma order, `POST /v1/orders` (`type: "online"`, `processing_mode: "automatic"`, valores em texto com 2 casas), com `external_reference` = id da troca e `X-Idempotency-Key`, de uma destas formas: cartão em 1 parcela, sem desafio do banco (3DS), com `capture_mode: "automatic"` e o resultado na hora (recusa: HTTP 402); ou Pix com validade igual à da troca (`expiration_time` em duração ISO 8601, 1 hora; o mínimo do Pix é 30 minutos), mostrado como QR Code e copia e cola. O id da order da última tentativa fica em `plan_changes.mp_order_id`. Enquanto a troca vale, voltar à tela mostra o mesmo Pix, e pagar com cartão cancela o Pix pendente (`POST /v1/orders/{id}/cancel`). A faixa maior só vale depois que a API consulta a order no Mercado Pago (`GET /v1/orders/{id}`: resposta do cartão, webhook do tópico `order` e a leitura da tela, que consulta a order gravada na troca) e confere status `processed`, valor, moeda, referência, a validade da troca e o ciclo da assinatura; aí a assinatura passa ao preço novo (`PUT transaction_amount`). A mesma order repetida não muda nada, e uma segunda order aprovada da mesma troca não libera de novo. Se a diferença ficar abaixo de R$ 5 (`MIN_PRORATION_AMOUNT`), não há cobrança agora: a subida fica para a próxima cobrança, já no preço novo.
- **Estorno manual:** uma order aprovada que não libera a faixa (troca expirada ou substituída, valor divergente, assinatura cancelada ou renovada no meio do caminho, ou order duplicada) aparece no log da Vercel com o id da troca e da order; a recusada fica em `plan_changes.mp_order_id` de uma troca cancelada (`select * from plan_changes where status = 'canceled' and mp_order_id is not null`; nessa lista também aparecem trocas só substituídas, com a order da última tentativa: confira o status dela no painel). Estorne pelo painel do Mercado Pago.
- **Descer ou cancelar:** descer para outra faixa paga muda o valor e vale na próxima cobrança (a data vem do Mercado Pago); cancelar encerra no Mercado Pago na hora e mantém a faixa paga até o fim do período já pago.
- **Atraso:** cobrança recusada marca o atraso (uma recusa de um ciclo já pago depois é ignorada). No 15º dia, o cron diário (`/api/cron/assinaturas`, em `apps/web/vercel.json`) confere a assinatura no Mercado Pago: se houve cobrança aprovada depois do atraso, só limpa o atraso; senão, cancela a assinatura e a conta volta à faixa gratuita.
- **Limite:** o número de pacientes ativos é conferido também no servidor, ao cadastrar, importar e reativar.

Variáveis (só no servidor, nunca com `NEXT_PUBLIC_`): `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` e `CRON_SECRET` (veja `apps/web/.env.example`). Sem `MP_ACCESS_TOKEN`, a tela de pagamento avisa que o pagamento está indisponível; sem `MP_WEBHOOK_SECRET`, o webhook responde 503 e não muda nada.

`NEXT_PUBLIC_MP_PUBLIC_KEY` é a única com `NEXT_PUBLIC_`: a chave pública (Public Key, `APP_USR-...`) da **mesma aplicação** do `MP_ACCESS_TOKEN`, em Suas integrações > [aplicação] > Credenciais de produção. Ela vai para o navegador, que é para isso que existe. Sem ela, a tela de pagamento avisa que o pagamento com cartão está indisponível (na subida, sobra o Pix). Como é embutida no build, mudar o valor exige um novo deploy.

**Webhook:** no painel do Mercado Pago, em Suas integrações > [aplicação] > Webhooks > Configurar notificações, use a URL `https://nutrindo.app.br/api/webhooks/mercado-pago` (modo produtivo) e marque os eventos de "Planos e assinaturas" (`subscription_preapproval` e `subscription_authorized_payment`) **e o evento "Order (Mercado Pago)" (`order`)**, usado na diferença da subida de faixa. Os três passam pela mesma validação do `x-signature` (o `data.id` das orders, `ORD...`, entra em minúsculas). O evento "Pagamentos" (`payment`) não é mais necessário: se ficar marcado, a notificação é respondida com 200 e ignorada. Copie a assinatura secreta para `MP_WEBHOOK_SECRET`. Não há URL de retorno: ninguém sai do Nutrindo para pagar.

**Teste no sandbox** (assinaturas não usam as credenciais `TEST-`):

1. Na conta real, em Suas integrações > Contas de teste, crie um usuário de teste **vendedor** e um **comprador**, os dois do Brasil.
2. Entre como vendedor de teste (janela anônima), crie uma aplicação e copie o access token `APP_USR-` dele para `MP_ACCESS_TOKEN` e a chave pública `APP_USR-` da mesma aplicação para `NEXT_PUBLIC_MP_PUBLIC_KEY`.
3. O webhook precisa de uma URL pública `https`: teste no deploy da Vercel (o `localhost` não recebe o webhook). Uma prévia com Deployment Protection devolve 401 ao Mercado Pago: use o endereço de produção com as contas de teste ou ligue "Protection Bypass for Automation".
4. O e-mail enviado ao Mercado Pago é o de login, mas o sandbox só aceita e-mails de usuários de teste. Para testar com qualquer conta do Nutrindo, defina `MP_TEST_PAYER_EMAIL` (só no servidor, nunca com `NEXT_PUBLIC_`) com o e-mail do **comprador de teste** (formato `test_user_...@testuser.com`; outro formato é ignorado): ele substitui o e-mail da sessão como pagador em todas as chamadas ao Mercado Pago (assinatura, cartão e Pix). Na Vercel, mudar a variável vale a partir do próximo deploy. Com as credenciais reais, `MP_TEST_PAYER_EMAIL` precisa ficar **vazia**: senão toda cobrança sai em nome desse e-mail. Enquanto ela estiver preenchida, o log da Vercel mostra uma linha `MP_TEST_PAYER_EMAIL ativa` (ou `ignorada`) na primeira requisição de cada instância. Uma falha do Mercado Pago aparece no log da Vercel numa linha `Mercado Pago: <operação> falhou` com o status HTTP, os códigos de erro e a mensagem dele, com e-mails, tokens e sequências de 6 ou mais dígitos mascarados. Na tela de pagamento, preencha um cartão de teste, por exemplo Mastercard 5480 8328 0103 3311, CVV 123, validade 11/30, CPF 12345678909. O nome do titular decide o resultado: `APRO` aprova e `OTHE` recusa.
5. Subida entre faixas pagas (fora de uso: hoje só a Essencial está à venda; para testar, ligue `offered` na Profissional em `packages/core/src/billing.ts`): numa conta Essencial de teste, abra Meu plano > Profissional > "Mudar para esta". A tela mostra a diferença e a conta. Pague com cartão `APRO` e confira que a tela mostra "Você está na faixa Profissional" e que o valor da assinatura passou a R$ 150 no painel do vendedor. Gere também o Pix e confira o QR Code, o copia e cola e a validade (no sandbox o Pix não é pago de verdade; a forma de aprová-lo lá ainda está a validar).
6. O roteiro completo e os pontos a confirmar estão em `DOCS/reports/11-12-2026/planreport_20261211151750.md`, seção "Validar no teste", resumidos abaixo.

**Validar no teste** (não confirmados na documentação):

| # | Ponto | Situação na documentação | Se o teste contrariar |
|---|---|---|---|
| V1 | Assinatura `authorized` com `card_token_id` e e-mail **sem conta** no Mercado Pago (pagamento real na Essencial, cancelado e estornado depois; só com aprovação do Coordenador) | Não confirmado. A referência de `payer_email` fala em validar o e-mail do pagador | Trocar de sistema |
| V2 | Quando sai a primeira cobrança e se `charged_quantity` sobe para 1 | A cobrança de validação é devolvida. A primeira cobrança não está documentada | A ativação depende só da fatura aprovada (já tratada) |
| V3 | Cartão recusado na criação: 400 ou assinatura criada com fatura recusada | Não documentado | Ajustar a mensagem e o estado |
| V4 | `PUT card_token_id` numa assinatura em atraso faz o Mercado Pago cobrar de novo | Não documentado | Regularizar cria uma assinatura nova e cancela a antiga |
| V5 | O Brick entrega `token`, `payment_method_id`, `issuer_id` e `payer.identification`; o e-mail fica oculto com `initialization.payer.email`; o seletor de parcelas some com `maxInstallments: 1` | Tipos e documentação confirmam os campos e o e-mail oculto. As parcelas não | Ajustar a tela |
| V6 | Pix da order com `expiration_time` de 1 hora (`PT60M`, ou o que resta da troca) | Documentação: entre 30 min e 30 dias, em duração ISO 8601 | Aumentar a validade |
| V7 | Cartão com 3DS na diferença | Sem 3DS nesta entrega | Recusa com a mensagem padrão. Se for frequente, implementar o desafio |
| V8 | Tamanho máximo do `X-Idempotency-Key` (até 69 caracteres) e o erro do token reaproveitado | Não documentado | Encurtar a chave (só o hash) |
| V9 | Build com `cacheComponents` e o Brick via `next/dynamic` com `ssr: false` | Documentação do Next confirma `ssr: false` em Client Component | Montar o Brick só depois do `useEffect` |
| S12 | Valor mínimo de um pagamento avulso: a documentação não traz um mínimo da API (só o R$ 5 padrão de plugins). O código usa R$ 5 | `MIN_PRORATION_AMOUNT` em `packages/core/src/billing.ts` | Ajustar a constante |
| S14 | O evento "Order (Mercado Pago)" chega no mesmo webhook, com `type=order`, `data.id` (`ORD...`) na query e o mesmo `x-signature`, com o id em minúsculas | `handleMercadoPagoWebhook` | Ajustar o README e a leitura do `data.id` |
| S15 | Cartão recusado: a order responde 402 e o corpo traz a order (`data`) com o `status_detail` do pagamento | `createCardOrder` (o log mostra a linha `cobrar cartão recusado (<motivo>)`, ou `cobrar cartão (recusado) falhou` sem o motivo) | Sem a order, a tela mostra a mensagem padrão de recusa |
| S17 | A order não traz moeda nem data de aprovação: o código usa o país (`country_code` `BRA` = BRL) e o `last_updated_date` da order processada | `toOrder` em `apps/web/src/server/mercado-pago.ts` | Ajustar a leitura |
| S18 | Pix no sandbox da API de Orders: a documentação aprova sozinha a order de teste com `payer.first_name = "APRO"`, que o Nutrindo não manda | Teste do Pix | Aprovar pelo painel ou mandar o nome só com `MP_TEST_PAYER_EMAIL` |
| S19 | Texto da cobrança da diferença: `items[0].title` e `description` levam "Nutrindo, diferença para a faixa X" e o pagamento no cartão leva `statement_descriptor` "NUTRINDO". A documentação de Orders confirma o `statement_descriptor` em `transactions.payments[].payment_method` (fatura do cartão, conforme a bandeira), mas não diz qual campo aparece na atividade do Mercado Pago no lugar de "Venda de produtos" | `createCardOrder` e `createPixOrder` em `apps/web/src/server/mercado-pago.ts` | Conferir a atividade do comprador e do vendedor e ajustar o campo |
| S16 | `summarized.last_charged_date` é a data da última cobrança **aprovada** da assinatura, e o `debit_date` da fatura vem preenchido | `expireOverdueSubscriptions` e `reconcileInvoice` | Trocar a conferência pela lista de faturas da assinatura |

No banco local, `pnpm db:seed:dev` dá à `nutri@nutrindo.test` uma assinatura fictícia na Essencial (`mp_preapproval_id = dev-seed-nutri`), para ela poder cadastrar pacientes. Esse id não existe no Mercado Pago: mudar de faixa ou cancelar com ela falha.

Cobrança real só depois de aprovada: troque `MP_ACCESS_TOKEN`, `NEXT_PUBLIC_MP_PUBLIC_KEY` e `MP_WEBHOOK_SECRET` pelos da aplicação da conta real, apague `MP_TEST_PAYER_EMAIL` e configure o webhook nela. Depois do deploy, confira que a linha `MP_TEST_PAYER_EMAIL` não aparece mais no log da Vercel. A conta que recebe precisa de uma chave Pix cadastrada no Mercado Pago para o Pix pela API funcionar; confira antes de trocar para a conta real.

Limitações conhecidas: quem cancela e assina de novo dentro do período pago começa a pagar na hora, e as duas cobranças se sobrepõem até o fim do período antigo. Um pagamento de cartão que fica em análise, ou um Pix pago, que só é aprovado depois de a troca expirar não libera a faixa e precisa de estorno manual. Cartão que exige confirmação do banco (3DS) é recusado na diferença; a pessoa usa outro cartão ou Pix. Uma assinatura autorizada ou uma order aprovada no Mercado Pago com referência do Nutrindo, mas sem registro no banco (criação que estourou o tempo ou gravação desfeita), aparece no log como `... sem registro no Nutrindo` (ou `sem troca no Nutrindo`): cancele e estorne no painel.

### Pagamentos dos pacientes

O nutricionista registra na aba "Consultas" do paciente o que foi contratado (consulta avulsa ou pacote), os pagamentos, as devoluções e as consultas. O Nutrindo só registra: não recebe nem confere dinheiro. Saldo e valor a receber são calculados na leitura, nunca gravados.

- **Cobrança por Pix:** com a chave cadastrada em Configurações > "Dados para receber", "Cobrar no WhatsApp" gera um link `/pagar/[token]` com o código copia e cola e o QR Code. O Pix é estático e cai direto na conta do nutricionista, que confere no banco e registra o pagamento à mão.
- **O link deixa de valer** quando: outra cobrança é gerada para a mesma contratação, um pagamento é registrado, uma devolução é anulada, o valor da contratação é editado, a contratação é encerrada ou anulada, ou a chave Pix é trocada ou removida. A página não diz o motivo. O código já copiado continua pagável no banco: o Nutrindo não consegue cancelá-lo.
- **Privacidade:** a página é pública para quem tem o link e não mostra o nome do paciente. `/pagar/[token]` fica fora da busca (`noindex` e `robots.txt`), e o token é retirado da URL antes do Analytics.
- **Trocar a chave** exige a senha (ou entrada recente, nas contas Google) e gera um aviso por e-mail.
- **Antes de publicar:** faça um Pix real de valor baixo com uma chave própria, pelo copia e cola e pelo QR Code, em mais de um banco.

## Eventos de conversão e origem dos cadastros

O funil de aquisição é medido de duas formas, sem custo de plano: eventos personalizados no Vercel Web Analytics (incluídos no Pro, até 2 propriedades por evento) e a origem de cada nutricionista gravada no banco, que é a fonte de verdade.

**Eventos** (lista fechada em `packages/core/src/conversion.ts`; só `apps/web/src/lib/analytics/conversion.ts`, no navegador, e `apps/web/src/server/vercel-event.ts`, no servidor, por meio de `apps/web/src/server/conversion.ts`, enviam):

| Evento | Quando | Onde | Propriedades |
|---|---|---|---|
| `cta_clicado` | clique num botão de cadastro da landing | navegador | `posicao` (`topo`, `recursos`, `planos`, `final`), `origem` |
| `cadastro_enviado` | cadastro de nutricionista por e-mail enviado sem erro (e-mail já cadastrado não conta) | navegador | `origem` |
| `cadastro_confirmado` | primeira entrada da nutricionista, quando o onboarding cria a conta (e-mail ou Google) | servidor | `origem` |
| `ativacao` | 1º paciente da nutricionista (manual ou importação) ou 1º plano publicado | servidor | `tipo` (`paciente`, `plano`), `origem` |
| `checkout_aberto` | abertura da tela de pagamento de uma faixa | navegador | `faixa` |
| `assinatura_paga` | 1ª cobrança aprovada da assinatura (pendente → ativa); quem cancela e assina de novo conta outra vez | servidor | `faixa`, `origem` |
| `faixa_alterada` | subida paga aplicada ou troca agendada que passou a valer (inclui descida) | servidor | `faixa` (a nova) |

`origem` é o `utm_source` normalizado ou `direto`. Paciente entra por convite e não gera evento de cadastro (fica fora do funil de aquisição). Nenhum evento leva e-mail, nome, id ou dado de saúde, nem nas propriedades nem na página: os eventos do servidor vão com a raiz do site como página, sem a URL da requisição (que traria a query string do tRPC ou o id do Mercado Pago no webhook). Os eventos do servidor saem só quando a mudança é gravada no banco (webhook repetido ou fora de ordem não dispara de novo; renovação mensal não é conversão) e só no deploy de produção (`VERCEL_ENV=production`): local e prévias não mandam nada. No navegador, o `next dev` só registra no console e o build local não tem o script da Vercel. Falha no envio (adblock, rede, Vercel) nunca quebra o cadastro, o pagamento nem o webhook. Os do servidor vão direto para o domínio público, não pelo `track` do pacote: ele usa o endereço do deploy, que a Deployment Protection recusa. Recusa ou falha deles aparece no log da Vercel como `Evento de conversão não enviado`.

**Onde ver:** no projeto da Vercel, Analytics, com o ambiente em Production; a seção Events lista os eventos, e clicar num deles mostra a divisão por propriedade (por exemplo `ativacao` por `origem`). As visitas de página continuam sem a query string (o `beforeSend` em `apps/web/src/components/analytics.tsx` remove), então as UTMs aparecem só na propriedade `origem` dos eventos e no banco.

**Origem no banco:** as páginas públicas (landing, cadastro, entrada e páginas legais) leem `utm_source`, `utm_medium`, `utm_campaign` e `utm_content` da URL, normalizam (minúsculas, sem acento, só `[a-z0-9_-]`, até 64 caracteres; sem `utm_source` válido nada é guardado) e guardam no `localStorage` (`nutrindo:origem`) por 30 dias; vale a última origem não vazia. No cadastro por e-mail a origem vai junto no `user_metadata`, porque o link de confirmação pode abrir em outro navegador (o do Instagram, por exemplo). O onboarding (`/continuar` ou `/boas-vindas`, no Google) grava a origem em `nutritionists.utm_source`, `utm_medium`, `utm_campaign`, `utm_content` e `utm_captured_at` (migration `0012`). Nutricionistas anteriores ficam com a origem vazia e contam como `direto`.

**Antes do deploy:** aplique a migration `0012_nutritionists_origin` no banco de produção (`pnpm db:migrate` com o `DIRECT_URL` de produção e `?sslmode=require`). Ela só acrescenta colunas que aceitam nulo: o código anterior continua funcionando com ela.

**Dietas por dia, fim do plano e orientações editáveis:** aplique a migration `0013_plan_days_and_end` antes do deploy, do mesmo jeito. Ela acrescenta `plans.ends_on` (aceita nulo) e troca a função da trigger dos planos: no publicado passam a mudar só as orientações gerais e a data de fim. O código anterior continua funcionando com ela. Depois que alguém publicar um plano com mais de uma dieta, não volte para uma versão anterior do app: ela mostraria todas as dietas juntas e as apagaria ao salvar um rascunho.

**Contratações, pagamentos e Pix:** aplique a migration `0014_care_and_pix` **antes** do deploy, do mesmo jeito (`?sslmode=require`). Ela só cria tabelas e tipos: o código anterior continua funcionando com ela. Sem ela, o código novo quebra a lista e a página de pacientes, o Início e a exportação.

**Editar plano e suplementação:** aplique a migration `0015_plan_supplements` antes do deploy, do mesmo jeito. Ela só troca a função da trigger dos planos: no publicado, a suplementação (texto) também passa a mudar. O código anterior continua funcionando com ela. Depois que alguém publicar um plano com suplementação, não volte o site à versão anterior: ela descarta esse campo.

**Anúncios no Meta:** no Gerenciador de Anúncios, em cada anúncio, campo "Parâmetros de URL" (seção Rastreamento), use:

```
utm_source=instagram&utm_medium=paid_social&utm_campaign={{campaign.name}}&utm_content={{ad.name}}
```

O destino é `https://nutrindo.app.br/`. Os nomes da campanha e do anúncio viram texto normalizado (`Campanha Dezembro` → `campanha_dezembro`). Se o anúncio também rodar no Facebook, troque `utm_source=instagram` por `utm_source={{site_source_name}}` (`ig`, `fb`, `msg`, `an`).

**Consultas do funil:** `packages/db/queries/funil.sql`. Cole no SQL Editor do Supabase e edite só o bloco `params` do início: o período e as contas de teste a excluir (lista de e-mails e de domínios). Uma linha por origem e campanha, mais o total: cadastros, confirmações, com 1º paciente, com 1º plano publicado, com paciente que abriu o plano (`plan_reads`), assinantes, trocas de faixa e a taxa entre os passos. As contas entram pela data de criação no período (coorte) e cada passo conta até hoje. Os números não batem um a um com os eventos da Vercel: "assinantes" conta nutricionistas (o evento `assinatura_paga` conta assinaturas) e "trocas de faixa" conta só as subidas pagas aplicadas (o evento `faixa_alterada` também conta a troca agendada que passou a valer).

## Scripts

| Comando | O que faz |
|---|---|
| `pnpm dev` | Sobe o app web em modo desenvolvimento (para conferir, prefira `pnpm build` + `pnpm --filter @nutrindo/web start -p 3200`) |
| `pnpm build` | Build de produção |
| `pnpm typecheck` | Checagem de tipos em todos os pacotes |
| `pnpm lint` | ESLint |
| `pnpm test` | Testes (Vitest nos pacotes; no `apps/web`, o executor do Node) |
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
- **Variáveis:** as mesmas do `.env.example`, exceto `DIRECT_URL` e `SUPABASE_SECRET_KEY`. Inclui `MP_ACCESS_TOKEN`, `NEXT_PUBLIC_MP_PUBLIC_KEY`, `MP_WEBHOOK_SECRET` e `CRON_SECRET`
- **Região das functions:** `gru1` (São Paulo), perto do banco
- **Cron:** `apps/web/vercel.json` registra `/api/cron/assinaturas` uma vez por dia (09:00 UTC, 06:00 em São Paulo). A Vercel envia `CRON_SECRET` no header `Authorization`

### Domínio nutrindo.app.br

O endereço canônico é `https://nutrindo.app.br`; `www.nutrindo.app.br` redireciona para ele pelo `next.config.ts`. Fora do código:

1. **Banco, antes do deploy:** aplique a migration `0008` (tabelas `subscriptions` e `plan_changes`) no banco de produção com `pnpm db:migrate` apontando para ele. Sem ela, o código novo quebra o cadastro, a importação e a reativação de pacientes e a leitura do plano em todo o app. **Aviso:** as contas existentes começam na faixa gratuita (até 10 pacientes ativos). Quem já tem mais de 10 pacientes ativos não perde nada, mas deixa de cadastrar e reativar pacientes até assinar uma faixa paga. Confira quem é afetado antes: `select nutritionist_id, count(*) from patients where active group by 1 having count(*) > 10`. As migrations `0009` e `0010` (cartão na tela: sai o `init_point`, entram o meio e o Pix da troca) e a `0011` (`plan_changes.mp_payment_id` vira `mp_order_id`) também vão antes do deploy do código que as usa.
2. **Vercel** (projeto existente): em Settings > Domains, adicione `nutrindo.app.br` e `www.nutrindo.app.br`, os dois no deploy de produção. Não configure outro redirect na Vercel. Em Settings > Environment Variables (Production), defina `APP_URL=https://nutrindo.app.br`, `EMAIL_FROM`, `MP_ACCESS_TOKEN`, `NEXT_PUBLIC_MP_PUBLIC_KEY`, `MP_WEBHOOK_SECRET` e `CRON_SECRET`, e faça um novo deploy (depois do passo 1).
3. **Registro.br:** na zona DNS de `nutrindo.app.br`, crie os registros que a Vercel mostrar em Domains (A no domínio raiz e CNAME no `www`), ou troque os servidores DNS pelos da Vercel. Se o e-mail sair de `@nutrindo.app.br`, crie também os registros SPF e DKIM do provedor de SMTP onde o DNS estiver.
4. **Supabase:** em Authentication > URL Configuration, Site URL `https://nutrindo.app.br` e Redirect URLs `https://nutrindo.app.br/**`.
5. **Mercado Pago:** a URL do webhook `https://nutrindo.app.br/api/webhooks/mercado-pago`, com os eventos "Planos e assinaturas" e "Order (Mercado Pago)" (veja "Assinatura").
6. **Google OAuth**, se ligado: `https://nutrindo.app.br` nas origens autorizadas. O redirect continua sendo o do Supabase.
7. **Cron:** depois do deploy, confira em Settings > Cron Jobs que `/api/cron/assinaturas` aparece.

## Segurança

Dados de saúde são sensíveis (LGPD). Todas as tabelas têm RLS ligado e nenhuma policy, então a Data API do Supabase não expõe nada; o acesso passa pela API tRPC, que valida o usuário (cookie no web, `Authorization: Bearer` no mobile).
