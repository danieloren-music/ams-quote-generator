-- Preserve every source BOM row separately from unique procurement items.
create table if not exists bom_occurrences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  project_id uuid not null references projects(id) on delete cascade,
  bom_file_id uuid not null references bom_files(id) on delete cascade,
  bom_item_id uuid references bom_items(id) on delete set null,
  source_row_index int not null,
  parent_row_index int,
  parent_item text,
  parent_description text,
  item text,
  row_type text not null check (row_type in ('item','alternate','unmapped')),
  revision text,
  description text,
  uom text,
  mpn text,
  manufacturer text,
  vendor_name text,
  level int,
  quantity numeric check (quantity >= 0),
  total_qty numeric check (total_qty >= 0),
  is_assembly boolean not null default false,
  created_at timestamptz not null default now(),
  unique (bom_file_id, source_row_index)
);

create index if not exists bom_occurrences_project_idx on bom_occurrences (project_id, source_row_index);

alter table bom_occurrences enable row level security;
drop policy if exists "own rows" on bom_occurrences;
create policy "own rows" on bom_occurrences for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
    and exists (select 1 from projects p where p.id = bom_occurrences.project_id and p.user_id = auth.uid())
    and exists (select 1 from bom_files f where f.id = bom_occurrences.bom_file_id and f.project_id = bom_occurrences.project_id and f.user_id = auth.uid())
    and (bom_item_id is null or exists (select 1 from bom_items b where b.id = bom_occurrences.bom_item_id and b.project_id = bom_occurrences.project_id and b.user_id = auth.uid())));
