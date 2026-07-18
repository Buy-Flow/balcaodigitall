import { createFileRoute, notFound } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { StoreProvider } from "@/lib/store-context";
import { Content } from "./index";
import {
  productsQueryOptions,
  categoriesQueryOptions,
  siteSettingsQueryOptions,
} from "@/lib/menu-data";

type StoreLite = { id: string; slug: string; name: string; tagline: string | null };

export const Route = createFileRoute("/loja/$slug")({
  loader: async ({ params, context }) => {
    const { data, error } = await supabase
      .from("stores")
      .select("id, slug, name, tagline, status")
      .eq("slug", params.slug)
      .maybeSingle();

    if (error) throw error;
    if (!data || data.status !== "active") throw notFound();

    // Prefetch (não bloqueante) — o React Query resolve em paralelo.
    void context.queryClient.prefetchQuery(productsQueryOptions(data.id));
    void context.queryClient.prefetchQuery(categoriesQueryOptions(data.id));
    void context.queryClient.prefetchQuery(siteSettingsQueryOptions(data.id));

    return {
      store: {
        id: data.id,
        slug: data.slug,
        name: data.name,
        tagline: data.tagline,
      } satisfies StoreLite,
    };
  },

  head: ({ loaderData }) => {
    const store = loaderData?.store;
    const title = store ? `${store.name} — Cardápio Digital` : "Loja";
    const description =
      store?.tagline || `Peça direto pelo cardápio digital de ${store?.name ?? "nossa loja"}.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },

  errorComponent: ({ error }) => (
    <div className="min-h-screen flex items-center justify-center p-6 text-center">
      <div>
        <h1 className="text-2xl font-bold mb-2">Erro ao carregar a loja</h1>
        <p className="text-muted-foreground">{error.message}</p>
      </div>
    </div>
  ),

  notFoundComponent: () => (
    <div className="min-h-screen flex items-center justify-center p-6 text-center bg-background">
      <div className="max-w-md">
        <div className="text-6xl mb-4">🏪</div>
        <h1 className="text-3xl font-extrabold mb-2">Loja não encontrada</h1>
        <p className="text-muted-foreground">
          A loja que você procurou não existe ou foi desativada.
        </p>
      </div>
    </div>
  ),

  component: LojaBySlug,
});

function LojaBySlug() {
  const { store } = Route.useLoaderData();
  return (
    <StoreProvider storeId={store.id} slug={store.slug} name={store.name}>
      <Content />
    </StoreProvider>
  );
}
