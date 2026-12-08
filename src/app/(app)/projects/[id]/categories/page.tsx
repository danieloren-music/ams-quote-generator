import { createClient } from '@/lib/supabase/server';
import { fetchAllItems, fetchAllOccurrences } from '@/lib/fetch-all';
import type { BomItem, BomOccurrence, Category } from '@/lib/types';
import CategoriesClient from './CategoriesClient';

export default async function CategoriesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const [items, occurrences, { data: cats }] = await Promise.all([
    fetchAllItems<BomItem>(supabase, id),
    fetchAllOccurrences<BomOccurrence>(supabase, id),
    supabase.from('categories').select('id,name,color,burden_group,requires_rfq,sort').order('sort').order('name'),
  ]);
  return <CategoriesClient projectId={id} items={items} occurrences={occurrences} categories={(cats ?? []) as Category[]} />;
}
