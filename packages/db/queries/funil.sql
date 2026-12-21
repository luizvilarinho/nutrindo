-- Funil de aquisição das nutricionistas, por origem (utm_source) e campanha (utm_campaign).
-- Para colar no SQL Editor do Supabase (roda como postgres, que lê auth.users). Só leitura.
--
-- Coorte: contas criadas no período (auth.users.created_at). Cada passo conta quantas DESSAS contas chegaram até
-- ali, em qualquer data até agora. A linha "(total)" soma todas as origens.
-- Origem: conta confirmada usa só a gravada no onboarding (nutritionists.utm_*); antes dele, a que foi junto do
-- cadastro por e-mail (user_metadata.signup.origin), normalizada como na API (o usuário pode editar esse campo).
-- Sem nenhuma: "direto" (inclui as contas anteriores à captura e as de origem descartada no onboarding).
-- "assinantes" conta nutricionistas; o evento assinatura_paga da Vercel conta assinaturas (recontratar dispara de novo).
-- "trocas_de_faixa" conta só as subidas pagas aplicadas; o evento faixa_alterada também conta a troca agendada que
-- passou a valer (subida sem cobrança e descida).
--
-- Edite só o bloco "params": período (fuso de São Paulo), e-mails e domínios a excluir (contas de teste; maiúsculas
-- não importam). Conta sem e-mail entra sempre.

with params as (
  select
    timestamptz '2026-12-01 00:00 America/Sao_Paulo' as desde,
    timestamptz '2027-01-01 00:00 America/Sao_Paulo' as ate,
    array['voce@exemplo.com']::text[] as emails_excluidos,
    array['nutrindo.test', 'exemplo.test']::text[] as dominios_excluidos
),

-- Contas de nutricionista: cadastro por e-mail como nutricionista (mesmo sem confirmar) ou onboarding feito como nutricionista (Google).
contas as (
  select
    u.id,
    n.user_id is not null as confirmou,
    coalesce(o.fonte, 'direto') as origem,
    coalesce(case when o.fonte is not null then o.campanha end, '(sem campanha)') as campanha
  from auth.users u
  left join public.nutritionists n on n.user_id = u.id
  cross join params p
  cross join lateral (
    select
      case when n.user_id is not null then n.utm_source
        else nullif(btrim(left(regexp_replace(lower(u.raw_user_meta_data #>> '{signup,origin,source}'), '[^a-z0-9_-]+', '_', 'g'), 64), '_-'), '')
      end as fonte,
      case when n.user_id is not null then n.utm_campaign
        else nullif(btrim(left(regexp_replace(lower(u.raw_user_meta_data #>> '{signup,origin,campaign}'), '[^a-z0-9_-]+', '_', 'g'), 64), '_-'), '')
      end as campanha
  ) o
  where u.created_at >= p.desde
    and u.created_at < p.ate
    and (n.user_id is not null or u.raw_user_meta_data #>> '{signup,area}' = 'nutritionist')
    and coalesce(lower(u.email), '') <> all (select lower(e) from unnest(p.emails_excluidos) e)
    and coalesce(split_part(lower(u.email), '@', 2), '') <> all (select lower(d) from unnest(p.dominios_excluidos) d)
),

passos as (
  select
    c.origem,
    c.campanha,
    c.confirmou,
    exists (select 1 from public.patients pa where pa.nutritionist_id = c.id) as primeiro_paciente,
    exists (select 1 from public.plans pl where pl.nutritionist_id = c.id and pl.published_at is not null) as primeiro_plano,
    exists (
      select 1 from public.plan_reads r join public.plans pl on pl.id = r.plan_id where pl.nutritionist_id = c.id
    ) as paciente_abriu_plano,
    -- Assinatura que chegou a ser paga: ativa, ou cancelada depois de ativa (só essa ganha paid_until).
    exists (
      select 1 from public.subscriptions s where s.nutritionist_id = c.id and (s.status = 'active' or s.paid_until is not null)
    ) as assinatura_paga,
    (select count(*) from public.plan_changes pc where pc.nutritionist_id = c.id and pc.status = 'applied') as trocas_de_faixa
  from contas c
),

funil as (
  select
    case when grouping(origem) = 1 then '(total)' else origem end as origem,
    case when grouping(campanha) = 1 then '' else campanha end as campanha,
    count(*) as cadastros,
    count(*) filter (where confirmou) as confirmacoes,
    count(*) filter (where primeiro_paciente) as com_paciente,
    count(*) filter (where primeiro_plano) as com_plano_publicado,
    count(*) filter (where paciente_abriu_plano) as com_paciente_que_abriu_o_plano,
    count(*) filter (where assinatura_paga) as assinantes,
    coalesce(sum(trocas_de_faixa), 0) as trocas_de_faixa
  from passos
  group by grouping sets ((origem, campanha), ())
)

select
  origem,
  campanha,
  cadastros,
  confirmacoes,
  round(100.0 * confirmacoes / nullif(cadastros, 0), 1) as "% confirmou",
  com_paciente,
  round(100.0 * com_paciente / nullif(confirmacoes, 0), 1) as "% paciente/confirmou",
  com_plano_publicado,
  round(100.0 * com_plano_publicado / nullif(com_paciente, 0), 1) as "% plano/paciente",
  com_paciente_que_abriu_o_plano,
  round(100.0 * com_paciente_que_abriu_o_plano / nullif(com_plano_publicado, 0), 1) as "% abriu/plano",
  assinantes,
  round(100.0 * assinantes / nullif(confirmacoes, 0), 1) as "% assinou/confirmou",
  trocas_de_faixa
from funil
order by origem = '(total)', cadastros desc, origem, campanha;
