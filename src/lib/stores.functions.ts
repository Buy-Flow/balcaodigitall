import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";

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
