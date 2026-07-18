import { createContext, useContext, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * Loja "mãe" — a loja original (Quero Bis) usada como fallback quando
 * nenhum StoreProvider está presente na árvore (rota "/" legada).
 * Assim mantemos a compatibilidade enquanto os storefronts multi-tenant
 * migram para /loja/$slug.
 */
export const MOTHER_STORE_ID = "564f1fa4-bf12-43b9-a26c-eaef4db6de1c";
export const MOTHER_STORE_SLUG = "quero-bis";

export type StoreContextValue = {
  storeId: string;
  slug: string;
  name?: string;
};

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProvider({
  storeId,
  slug,
  name,
  children,
}: StoreContextValue & { children: ReactNode }) {
  return (
    <StoreContext.Provider value={{ storeId, slug, name }}>
      {children}
    </StoreContext.Provider>
  );
}

/** Retorna o store_id resolvido pela URL ou, na ausência de provider, a loja mãe. */
export function useStoreId(): string {
  const ctx = useContext(StoreContext);
  return ctx?.storeId ?? MOTHER_STORE_ID;
}

export function useStoreContext(): StoreContextValue {
  const ctx = useContext(StoreContext);
  return ctx ?? { storeId: MOTHER_STORE_ID, slug: MOTHER_STORE_SLUG };
}

/**
 * Resolve a loja gerida pelo usuário autenticado (owner/manager/staff em `store_members`).
 * Usado no painel /admin para escopar todas as queries e mutações à loja correta.
 * Fallback para a loja mãe (super-admin da plataforma).
 */
export function useAdminStoreQuery() {
  return useQuery({
    queryKey: ["admin-store-id"],
    queryFn: async (): Promise<{ storeId: string; slug: string; name: string }> => {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) {
        return { storeId: MOTHER_STORE_ID, slug: MOTHER_STORE_SLUG, name: "Quero Bis" };
      }
      const { data: membership } = await supabase
        .from("store_members")
        .select("store_id, stores:stores(id, slug, name, status)")
        .eq("user_id", uid)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const store = (membership as any)?.stores;
      if (store?.id && store?.status === "active") {
        return {
          storeId: store.id as string,
          slug: (store.slug as string) ?? MOTHER_STORE_SLUG,
          name: (store.name as string) ?? "Loja",
        };
      }
      return { storeId: MOTHER_STORE_ID, slug: MOTHER_STORE_SLUG, name: "Quero Bis" };
    },
    staleTime: 5 * 60_000,
  });
}

/**
 * Wrapper que resolve a loja do admin e injeta no `StoreProvider`.
 * Deve envolver a árvore /admin dentro do layout autenticado.
 */
export function AdminStoreProvider({ children }: { children: ReactNode }) {
  const { data, isLoading } = useAdminStoreQuery();
  if (isLoading || !data) {
    // Fallback silencioso para a loja mãe enquanto resolve (evita flash).
    return (
      <StoreContext.Provider
        value={{ storeId: MOTHER_STORE_ID, slug: MOTHER_STORE_SLUG, name: "Quero Bis" }}
      >
        {children}
      </StoreContext.Provider>
    );
  }
  return (
    <StoreContext.Provider value={data}>
      {children}
    </StoreContext.Provider>
  );
}

