// Shared helper: resolve the current tenant store id from an authenticated Supabase context.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getCurrentStoreId(supabase: any): Promise<number> {
  const { data, error } = await supabase.rpc("current_store_id");
  if (error) throw new Error(error.message);
  const id = Number(data);
  if (!id) throw new Error("Loja não encontrada para o usuário atual.");
  return id;
}
