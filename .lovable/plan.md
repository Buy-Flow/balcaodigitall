## ENTENDIDO

Antes da Fase 1, três decisões arquiteturais que ainda ficaram em aberto — vou assumir a recomendação e você me corrige na aprovação:

1. **Pagamentos por loja** → cada loja usa a sua própria conta Asaas (loja recebe direto do cliente). Você cobra mensalidade + 1% como fatura separada (Fase 5). Evita split/subcontas Asaas com KYC — MVP viável em dias.
2. **Subdomínios `loja.meusite.com`** → hoje Lovable conecta domínio por domínio. Para "todos" você precisa **wildcard DNS + Cloudflare na frente**. Enquanto isso não estiver, Fase 4 entrega fallback `meusite.com/loja` que já funciona sem infra extra. Vira upgrade quando tiver ≥5 lojas.
3. **Storage** → um bucket, prefixo `{store_id}/` por loja, policies por prefixo. Mais simples que 1 bucket por loja.

---

## Fase 1 — Fundação Multi-Tenant (schema + RLS)

### Objetivo
Preparar o banco para múltiplas lojas **sem quebrar a UI atual**. Ao fim: existe a tabela `stores` com sua loja migrada como #1, toda tabela operacional tem `store_id NOT NULL`, RLS isola dados automaticamente. Zero mudança de código de UI (isso é Fase 3).

### Novas tabelas

**`stores`** — a loja em si.
Campos: `id`, `slug` (único, público), `name`, `tagline`, `city`, `logo_url`, `plan` (`free|pro|premium|founder`), `status` (`pending|active|suspended|deleted`), `owner_user_id` (FK auth.users), `asaas_api_key` (chave da loja p/ cobrar clientes dela), `platform_asaas_customer_id` (loja como cliente da plataforma), `monthly_fee_brl` (default 0), `commission_pct` (default 1.00), `activated_at`, `suspended_at`, timestamps.

**`store_members`** — usuário × loja × papel dentro da loja.
Campos: `store_id`, `user_id`, `role` (`owner|manager|staff|cashier|waiter|delivery`), `invited_by`, `accepted_at`, timestamps. UNIQUE(store_id, user_id).

**Novo enum `platform_role`**: `super_admin`, `platform_support` — vive em `user_roles` (papéis GLOBAIS da plataforma, não da loja).

### Coluna `store_id uuid NOT NULL` adicionada em

Operacionais/config:
`products, categories, combos, product_recipes, product_badges, product_templates, media_library, inventory_items, inventory_movements, restaurant_tables, floor_plan_walls, couriers, waiters, print_printers, print_jobs, print_settings, cash_sessions, cash_close_reports, cash_close_settings, cash_movements, pwa_settings, skeleton_settings, sla_settings, sound_alert_settings, sound_alerts, prep_forecast_settings, proof_of_delivery_settings, vip_ranking_settings, whatsapp_ai_settings, whatsapp_ai_logs, whatsapp_conversations, whatsapp_messages, whatsapp_ingest_logs, daily_insight_settings, daily_insights, ai_insights, ai_campaigns, ai_growth_chat, ai_growth_threads, ai_conversation_memory, copilot_actions, copilot_messages, copilot_threads, competitor_analyses, automation_runs, route_optimization_settings, route_optimizations, review_settings, reviews, review_helpful_votes, loyalty, loyalty_coupons, loyalty_tiers, promo_coupons, promo_coupon_redemptions, birthday_gifts, birthday_settings, referral_settings, referral_events, referral_codes, push_subscriptions, push_campaigns, push_automations, push_deliveries, winback_settings, winback_sends, site_popups, orders, order_items, abandoned_carts, shared_carts, favorites, courier_locations, delivery_offers`.

**`site_settings` (hoje 1 linha) vira `store_settings`** — 1 linha por loja. Migração renomeia e preenche `store_id`.

### Tabelas que **NÃO** ganham `store_id` (globais)
- `profiles`, `user_addresses` — cliente é da plataforma, pode comprar em várias lojas
- `user_roles` — papéis GLOBAIS da plataforma (super_admin)
- `asaas_webhook_events` — roteador por `externalReference`, decide store depois
- `pending_role_grants`, `user_role_audit` — auditoria de plataforma

### RLS padrão

Novas helper functions SECURITY DEFINER:
- `public.current_store_ids()` → array de lojas em que `auth.uid()` é membro
- `public.is_store_member(store uuid, min_role text default 'staff')` → boolean
- `public.is_platform_admin()` → boolean (super_admin)

Policy padrão em toda tabela com `store_id`:
- **SELECT staff**: `is_store_member(store_id) OR is_platform_admin()`
- **INSERT/UPDATE/DELETE**: `is_store_member(store_id, 'manager')` conforme a operação
- **SELECT público** (só em `products, categories, combos, product_badges, store_settings, reviews`): `store_id IN (SELECT id FROM stores WHERE status='active')` — permite o storefront funcionar sem login

Toda `CREATE TABLE` e `ALTER TABLE` respeita: GRANT correto para `authenticated`, `anon` (só onde há policy pública), `service_role`.

### Migração de dados (política "só essencial" que você aprovou)

**Mantém e recebe `store_id` da store #1**:
produtos, categorias, combos, receitas, badges, templates, mídia, `site_settings→store_settings`, `loyalty_tiers, promo_coupons`, todos os `*_settings`, `restaurant_tables, floor_plan_walls, inventory_items, couriers, waiters, print_printers`, seu usuário admin como `store_members.role='owner'` e `user_roles.role='super_admin'`.

**Truncate (dados operacionais descartados)**:
`orders, order_items, abandoned_carts, shared_carts, favorites, reviews, review_helpful_votes, loyalty, loyalty_coupons, promo_coupon_redemptions, birthday_gifts, referral_events, referral_codes, inventory_movements, cash_sessions, cash_close_reports, cash_movements, print_jobs, whatsapp_*, push_subscriptions, push_deliveries, push_campaigns, push_automations, winback_sends, daily_insights, ai_*, copilot_*, automation_runs, competitor_analyses, delivery_offers, courier_locations, route_optimizations, sound_alerts, site_popups, asaas_webhook_events`.

Faço `pg_dump` das tabelas descartadas ANTES do truncate (backup .sql em `/tmp` para você baixar se der ruim).

### Impacto no código nesta fase
**Zero mudanças de UI.** A RLS filtra sozinha via `current_store_ids()`. Como você é membro da store #1, tudo continua funcionando como hoje. Server functions com `supabaseAdmin` seguem escrevendo — em Fase 3 ganham param `storeId` obrigatório.

### Entregáveis
1. **Uma migration SQL** (schema + helpers + RLS + grants + backfill + truncate seguros)
2. Testes rápidos: 2 lojas fictícias em staging comprovam isolamento
3. Sanity check: home, admin, checkout, PDV continuam funcionando pós-migration

### Riscos e mitigações
| Risco | Mitigação |
|---|---|
| RLS quebrar query em prod | Migration em transação; rollback automático se falhar |
| Perda de histórico | Backup .sql das tabelas truncadas antes de rodar |
| `site_settings` renomeado quebra imports | Migration cria VIEW `site_settings` como alias temporário até Fase 3 |
| Asaas hoje = 1 conta pra tudo | Fase 1 só reserva coluna `stores.asaas_api_key`. Migração real do fluxo Asaas é Fase 5 |
| Wildcard subdomain não pronto | Fase 4 usa path (`meusite.com/loja`) até você configurar Cloudflare |

### Roadmap depois desta fase (não faz parte da aprovação de agora)
- **Fase 2**: Auth por loja, convite de membros, super admin, fluxo de aprovação de lojas pendentes
- **Fase 3**: Painel refatorado com StoreContext, isolamento de queries/uploads
- **Fase 4**: Storefront público (path-fallback → subdomínio wildcard) + landing de captação de lojistas
- **Fase 5**: Billing — mensalidade Asaas + tracking de 1% comissão + painel financeiro Super Admin

### Análise crítica (Regra de Ouro)
- **Irreversível na prática**: depois que `store_id NOT NULL` estiver em 60+ tabelas, voltar a single-tenant é reescrever tudo. Confirme que a decisão está firme.
- **Prazo realista**: só a Fase 1 é ~1 dia de execução + ~2 dias validando queries e RLS. As 5 fases somadas são ~3–4 semanas de trabalho focado.
- **Auditoria visual**: nesta Fase 1 a UI não muda; a validação visual acontece garantindo que home, admin, checkout, PDV renderizam exatamente como hoje pós-migration (screenshot antes/depois).

---

**Aprove esta Fase 1** (e confirme/corrija as 3 assunções no topo) que eu gero a migration SQL completa na próxima rodada.
