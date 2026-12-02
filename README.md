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
4. `pnpm db:migrate` cria as tabelas, `pnpm db:seed` importa a TACO (597 alimentos) com os nomes amigáveis e as medidas caseiras de referência, e `pnpm db:seed:dev` cria as contas e o cenário de demonstração (veja "Contas de teste").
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
| Nutricionista principal | `nutri@nutrindo.test` | 48 pacientes (46 ativos), planos publicados, arquivados e rascunhos, 7 modelos, 4 alimentos próprios com medida própria, check-ins |
| Segunda nutricionista | `nutri2@nutrindo.test` | 2 pacientes e 1 modelo (para conferir que uma nutricionista não vê os dados da outra) |
| Paciente (Marina) | `marina@nutrindo.test` | Vínculo aceito com a principal, atendimento remoto (LGPD e TCLE), plano vigente, rascunho em edição e check-ins |
| Paciente (Rafael) | `rafael@nutrindo.test` | Vínculo aceito, plano publicado ainda não lido |
| Paciente (Tiago) | `tiago@nutrindo.test` | Vínculo aceito, sem plano |
| Paciente sem nutricionista | `paciente@nutrindo.test` | Conta de paciente sem vínculo |

Os demais pacientes da principal não têm conta (e-mails `@exemplo.test`, que não existem). Convite de demonstração pendente (Beatriz, atendimento remoto): http://127.0.0.1:3200/convite/demo-beatriz — para aceitar, crie a conta com `beatriz@nutrindo.test` (o próximo `pnpm db:seed:dev` apaga essa conta).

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
| `pnpm db:seed:dev` | Recria as contas de teste e o cenário de demonstração (só no Supabase local) |
| `pnpm supabase:start` | Sobe o Supabase local no Docker |
| `pnpm supabase:stop` | Desliga o Supabase local |
| `pnpm supabase:status` | Mostra URLs e chaves do Supabase local |

## Deploy na Vercel

- **Root Directory:** `apps/web` (a Vercel detecta o monorepo pnpm/Turborepo)
- **Variáveis:** as mesmas do `.env.example`, exceto `DIRECT_URL` e `SUPABASE_SECRET_KEY`
- **Região das functions:** `gru1` (São Paulo), perto do banco

## Segurança

Dados de saúde são sensíveis (LGPD). Todas as tabelas têm RLS ligado e nenhuma policy, então a Data API do Supabase não expõe nada; o acesso passa pela API tRPC, que valida o usuário (cookie no web, `Authorization: Bearer` no mobile).
