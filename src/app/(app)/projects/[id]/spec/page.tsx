import { createClient } from '@/lib/supabase/server';
import { fetchAllItems, fetchAllOccurrences } from '@/lib/fetch-all';
import type { BomItem, BomOccurrence, Category } from '@/lib/types';
import SpecClient from './SpecClient';

export default async function SpecPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const [items, occurrences, { data: files }, { data: cats }] = await Promise.all([
    fetchAllItems<BomItem>(supabase, id),
    fetchAllOccurrences<BomOccurrence>(supabase, id),
    supabase.from('bom_files').select('id,file_name,size_bytes,created_at').eq('project_id', id).order('created_at', { ascending: false }),
    supabase.from('categories').select('id,name,color,burden_group,requires_rfq,sort').order('sort').order('name'),
  ]);
  return <SpecClient projectId={id} items={items} occurrences={occurrences} files={files ?? []} categories={(cats ?? []) as Category[]} />;
}
