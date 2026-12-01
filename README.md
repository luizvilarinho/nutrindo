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

## Primeiros passos

1. `pnpm install`
2. Crie um projeto no Supabase (região South America / São Paulo).
3. Copie `apps/web/.env.example` para `apps/web/.env.local` e preencha.
4. Aplique as migrations: `pnpm db:migrate`
5. `pnpm dev` e abra http://localhost:3000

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

## Deploy na Vercel

- **Root Directory:** `apps/web` (a Vercel detecta o monorepo pnpm/Turborepo)
- **Variáveis:** as mesmas do `.env.example`, exceto `DIRECT_URL`
- **Região das functions:** `gru1` (São Paulo), perto do banco

## Segurança

Dados de saúde são sensíveis (LGPD). Todas as tabelas têm RLS ligado e nenhuma policy, então a Data API do Supabase não expõe nada; o acesso passa pela API tRPC, que valida o usuário (cookie no web, `Authorization: Bearer` no mobile).
