import { createContext, useContext, type ReactNode } from "react";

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
