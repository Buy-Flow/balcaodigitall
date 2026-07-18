import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Slugs reservados: rotas do app, marcas, palavras de plataforma.
const RESERVED_SLUGS = new Set([
  "admin", "api", "app", "auth", "www", "root", "sistema", "system",
  "loja", "lojas", "store", "stores", "shop", "shops",
  "quero-bis", // dono da plataforma
  "plataforma", "platform", "painel", "dashboard",
  "cadastrar", "cadastrar-loja", "criar", "novo",
  "login", "signup", "signin", "logout", "conta", "account",
  "pro", "premium", "gratis", "free", "founder",
  "pdv", "cozinha", "kitchen", "rush", "motoboy", "entregador",
  "pagamento", "checkout", "carrinho", "cart",
  "help", "ajuda", "suporte", "support", "contato", "contact",
  "blog", "docs", "about", "sobre", "terms", "termos", "privacy",
  "webhook", "webhooks", "cron", "public", "static", "assets",
]);

const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,49}$/;

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Mínimo de 3 caracteres")
  .max(50, "Máximo de 50 caracteres")
  .regex(SLUG_REGEX, "Só letras minúsculas, números e hífen");

export const checkSlugAvailable = createServerFn({ method: "POST" })
  .inputValidator((input: { slug: string }) =>
    z.object({ slug: slugSchema }).parse(input),
  )
  .handler(async ({ data }) => {
    if (RESERVED_SLUGS.has(data.slug)) {
      return { available: false, reason: "reserved" as const };
    }
    // Usa cliente publishable server-side pra respeitar RLS pública de stores ativas,
    // mas queremos checar TODAS as lojas (mesmo pending/suspended).
    // Solução: server fn com service role pra checar existência, sem devolver dados.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existing, error } = await supabaseAdmin
      .from("stores")
      .select("id")
      .eq("slug", data.slug)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return { available: !existing, reason: existing ? ("taken" as const) : null };
  });

const createStoreSchema = z.object({
  name: z.string().trim().min(2).max(60),
  slug: slugSchema,
  city: z.string().trim().max(80).optional().or(z.literal("")),
  tagline: z.string().trim().max(120).optional().or(z.literal("")),
  plan: z.enum(["free", "pro", "premium"]),
  contact: z.object({
    whatsapp: z.string().regex(/^\d{10,11}$/),
    cep: z.string().regex(/^\d{8}$/),
    street: z.string().trim().min(2).max(120),
    number: z.string().trim().min(1).max(10),
    complement: z.string().trim().max(60).optional().or(z.literal("")),
    neighborhood: z.string().trim().min(2).max(80),
    city: z.string().trim().min(2).max(80),
    state: z.string().trim().length(2),
  }),
});

export const createStore = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => createStoreSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { userId } = context;

    if (RESERVED_SLUGS.has(data.slug)) {
      throw new Error("Este endereço está reservado. Escolha outro.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Re-check slug atomically (guards against race between step 1 check and finalize).
    const { data: taken, error: takenErr } = await supabaseAdmin
      .from("stores")
      .select("id")
      .eq("slug", data.slug)
      .maybeSingle();
    if (takenErr) throw new Error(takenErr.message);
    if (taken) throw new Error("Esse endereço acabou de ser usado. Escolha outro.");

    // Bloqueia múltiplas lojas do mesmo dono pelo mesmo funil.
    const { data: existingOwner, error: ownerErr } = await supabaseAdmin
      .from("stores")
      .select("id, slug")
      .eq("owner_user_id", userId)
      .maybeSingle();
    if (ownerErr) throw new Error(ownerErr.message);
    if (existingOwner) {
      return { storeId: existingOwner.id, slug: existingOwner.slug, alreadyExisted: true as const };
    }

    const cityFinal = (data.city && data.city.length > 0 ? data.city : data.contact.city).slice(0, 80);

    const { data: store, error: insertErr } = await supabaseAdmin
      .from("stores")
      .insert({
        name: data.name,
        slug: data.slug,
        tagline: data.tagline || null,
        city: cityFinal,
        plan: data.plan,
        status: "active",
        owner_user_id: userId,
        activated_at: new Date().toISOString(),
        monthly_fee_brl: data.plan === "pro" ? 99 : data.plan === "premium" ? 199 : 0,
      })
      .select("id, slug")
      .single();
    if (insertErr) throw new Error(insertErr.message);

    const { error: memberErr } = await supabaseAdmin
      .from("store_members")
      .insert({
        store_id: store.id,
        user_id: userId,
        role: "owner",
        accepted_at: new Date().toISOString(),
      });
    if (memberErr) {
      // Rollback manual — sem membership, a loja é inacessível ao dono.
      await supabaseAdmin.from("stores").delete().eq("id", store.id);
      throw new Error(memberErr.message);
    }

    return { storeId: store.id, slug: store.slug, alreadyExisted: false as const };
  });
