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
   ```
4. `pnpm db:migrate` cria as tabelas e `pnpm db:seed` importa a TACO (597 alimentos).
5. `pnpm dev` e abra http://localhost:3000

Endereços locais:

| Serviço | URL |
|---|---|
| Supabase Studio (banco, usuários) | http://127.0.0.1:54323 |
| Mailpit (e-mails do Auth) | http://127.0.0.1:54324 |
| API do Supabase | http://127.0.0.1:54321 |
| Postgres | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` |

`pnpm supabase:stop` desliga os containers e mantém os dados. Para apagar tudo: `pnpm exec supabase stop --no-backup`.

O schema do banco é gerenciado pelo Drizzle (`packages/db/drizzle`), não pela pasta `supabase/migrations`. A pasta `supabase/` guarda só a configuração do ambiente local.

### Produção

Crie um projeto no Supabase (região South America / São Paulo), preencha as variáveis com os dados dele (veja `apps/web/.env.example`) e rode `pnpm db:migrate` e `pnpm db:seed` apontando para ele.

## Scripts

| Comando | O que faz |
|---|---|
| `pnpm dev` | Sobe o app web em modo desenvolvimento |
| `pnpm build` | Build de produção |
| `pnpm typecheck` | Checagem de tipos em todos os pacotes |
| `pnpm lint` | ESLint |
| `pnpm test` | Testes (Vitest) |
| `pnpm db:generate` | Gera migration a partir de `packages/db/src/schema.ts` |
| `pnpm db:migrate` | Aplica migrations no banco (usa `DIRECT_URL`) |
| `pnpm db:studio` | Abre o Drizzle Studio |
| `pnpm db:seed` | Importa a TACO na tabela `foods` (idempotente) |
| `pnpm supabase:start` | Sobe o Supabase local no Docker |
| `pnpm supabase:stop` | Desliga o Supabase local |
| `pnpm supabase:status` | Mostra URLs e chaves do Supabase local |

## Deploy na Vercel

- **Root Directory:** `apps/web` (a Vercel detecta o monorepo pnpm/Turborepo)
- **Variáveis:** as mesmas do `.env.example`, exceto `DIRECT_URL`
- **Região das functions:** `gru1` (São Paulo), perto do banco

## Segurança

Dados de saúde são sensíveis (LGPD). Todas as tabelas têm RLS ligado e nenhuma policy, então a Data API do Supabase não expõe nada; o acesso passa pela API tRPC, que valida o usuário (cookie no web, `Authorization: Bearer` no mobile).
