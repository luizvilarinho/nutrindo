"use client";

import type { Food, FoodSource } from "@nutrindo/core";
import { keepPreviousData, useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { useTRPC } from "@/trpc/client";

export type FoodCatalogFilter = {
  query?: string;
  source?: FoodSource;
  /** `undefined` = todos; `null` = só sem grupo. */
  group?: string | null;
};

/** Catálogo em páginas de 50 ("Carregar mais"). Ao trocar o filtro, mantém a lista anterior até a nova chegar. */
export function useFoodCatalog(filter: FoodCatalogFilter) {
  const trpc = useTRPC();
  return useInfiniteQuery(
    trpc.foods.catalog.infiniteQueryOptions(
      { ...filter, limit: 50 },
      { getNextPageParam: (last) => last.nextCursor, placeholderData: keepPreviousData },
    ),
  );
}

/** Contagens do catálogo e grupos (TACO + os dos alimentos próprios). */
export function useFoodOverview() {
  const trpc = useTRPC();
  return useQuery(trpc.foods.overview.queryOptions());
}

/** Alimento com medidas e os planos que o usam (`null` = não busca). */
export function useFood(id: string | null) {
  const trpc = useTRPC();
  return useQuery(trpc.foods.get.queryOptions({ id: id ?? "" }, { enabled: Boolean(id) }));
}

/** Máximo de resultados da busca do construtor. */
export const FOOD_SEARCH_LIMIT = 8;

/** Busca do construtor (a partir de 2 letras). */
export function useFoodSearch(query: string) {
  const trpc = useTRPC();
  const q = query.trim().slice(0, 100);
  return useQuery(trpc.foods.search.queryOptions({ query: q, limit: FOOD_SEARCH_LIMIT }, { enabled: q.length >= 2, placeholderData: keepPreviousData }));
}

/** Alimentos usados por último nos planos. */
export function useRecentFoods() {
  const trpc = useTRPC();
  return useQuery(trpc.foods.recent.queryOptions());
}

/** Ids por consulta de `byIds` (a URL do GET fica curta). */
const IDS_PER_QUERY = 100;

/**
 * Mapa id → alimento para os ids de um ou mais documentos (rascunho, versão ou modelo). Alimento
 * excluído não volta: o item mostra "alimento removido". Enquanto busca ids novos, mantém o mapa anterior.
 */
export function useFoodsMap(ids: string[]) {
  const trpc = useTRPC();
  const key = Array.from(new Set(ids)).sort();
  const chunks: string[][] = [];
  for (let i = 0; i < key.length; i += IDS_PER_QUERY) chunks.push(key.slice(i, i + IDS_PER_QUERY));
  const { stamp, ...result } = useQueries({
    queries: chunks.map((chunk) => trpc.foods.byIds.queryOptions({ ids: chunk })),
    combine: combineFoods,
  });
  // O `keepPreviousData` não vale em `useQueries` quando os ids mudam (é outra consulta): o mapa fica guardado aqui.
  const version = `${stamp}:${key.join()}`;
  const [kept, setKept] = useState({ version: "", map: result.map });
  if (!result.isPending && kept.version !== version) setKept({ version, map: result.map });
  return result.isPending ? { ...result, map: kept.map } : result;
}

/** Fora do componente: com referência estável, o React Query só recombina quando os dados mudam. */
function combineFoods(results: UseQueryResult<Food[], unknown>[]) {
  return {
    stamp: results.map((r) => r.dataUpdatedAt).join(),
    map: new Map<string, Food>(results.flatMap((r) => r.data ?? []).map((f) => [f.id, f])),
    isPending: results.some((r) => r.isPending),
    isError: results.some((r) => r.isError),
    refetch: () => Promise.all(results.map((r) => r.refetch())),
  };
}

/** Alimentos e medidas mudam o catálogo e podem reescrever rascunhos. */
function useInvalidateFoods() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: trpc.foods.pathKey() }),
      queryClient.invalidateQueries({ queryKey: trpc.plans.pathKey() }),
    ]);
}

export function useCreateOwnFood() {
  const trpc = useTRPC();
  const onSuccess = useInvalidateFoods();
  return useMutation(trpc.foods.createOwn.mutationOptions({ onSuccess }));
}

export function useUpdateOwnFood() {
  const trpc = useTRPC();
  const onSuccess = useInvalidateFoods();
  return useMutation(trpc.foods.updateOwn.mutationOptions({ onSuccess }));
}

export function useDeleteOwnFood() {
  const trpc = useTRPC();
  const onSuccess = useInvalidateFoods();
  return useMutation(trpc.foods.deleteOwn.mutationOptions({ onSuccess }));
}

export function useAddMeasure() {
  const trpc = useTRPC();
  const onSuccess = useInvalidateFoods();
  return useMutation(trpc.foods.measures.add.mutationOptions({ onSuccess }));
}

export function useUpdateMeasure() {
  const trpc = useTRPC();
  const onSuccess = useInvalidateFoods();
  return useMutation(trpc.foods.measures.update.mutationOptions({ onSuccess }));
}

export function useReviewMeasure() {
  const trpc = useTRPC();
  const onSuccess = useInvalidateFoods();
  return useMutation(trpc.foods.measures.review.mutationOptions({ onSuccess }));
}

export function useRemoveMeasure() {
  const trpc = useTRPC();
  const onSuccess = useInvalidateFoods();
  return useMutation(trpc.foods.measures.remove.mutationOptions({ onSuccess }));
}
