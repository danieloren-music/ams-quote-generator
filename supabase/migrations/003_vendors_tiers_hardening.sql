-- =====================================================================
-- שדרוג v0.5: ספק מהקובץ, מדרגות ברירת מחדל, והקשחת RLS
-- להרצה פעם אחת ב-Supabase SQL Editor על מסד קיים (בטוח להרצה חוזרת).
-- =====================================================================

-- 1. שם הספק מקובץ ה-BOM (משמש לשליחה לפי ספק ולחיפוש פרטי קשר)
alter table bom_items add column if not exists vendor_name text check (char_length(vendor_name) <= 120);
create index if not exists bom_items_vendor_idx on bom_items (project_id, vendor_name);

-- העברת שם הספק שנשמר עד היום בהערות ("ספק בקובץ: X") לעמודה החדשה
update bom_items
set vendor_name = left(trim(substring(notes from 'ספק בקובץ: ([^\n]+)')), 120)
where vendor_name is null and notes like '%ספק בקובץ: %';

-- 2. מדרגות כמות ברירת מחדל לפרויקט חדש
alter table user_settings add column if not exists default_tiers int[] not null default '{5,10,20,40,80}';

-- 3. הקשחת RLS: אי אפשר לקשר רשומה שלך לרשומה של משתמש אחר או לפרויקט אחר (גם אם יודעים UUID)
drop policy if exists "own rows" on bom_items;
create policy "own rows" on bom_items for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
    and exists (select 1 from projects p where p.id = bom_items.project_id and p.user_id = auth.uid())
    and (category_id is null or exists (select 1 from categories c where c.id = bom_items.category_id and c.user_id = auth.uid())));

drop policy if exists "own rows" on rfqs;
create policy "own rows" on rfqs for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
    and exists (select 1 from projects p where p.id = rfqs.project_id and p.user_id = auth.uid())
    and (supplier_id is null or exists (select 1 from suppliers s where s.id = rfqs.supplier_id and s.user_id = auth.uid()))
    and (category_id is null or exists (select 1 from categories c where c.id = rfqs.category_id and c.user_id = auth.uid())));

drop policy if exists "own rows" on rfq_items;
create policy "own rows" on rfq_items for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
    and exists (select 1 from rfqs r where r.id = rfq_items.rfq_id and r.project_id = rfq_items.project_id and r.user_id = auth.uid())
    and exists (select 1 from bom_items b where b.id = rfq_items.bom_item_id and b.project_id = rfq_items.project_id and b.user_id = auth.uid()));

drop policy if exists "own rows" on supplier_responses;
create policy "own rows" on supplier_responses for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
    and exists (select 1 from projects p where p.id = supplier_responses.project_id and p.user_id = auth.uid())
    and (rfq_id is null or exists (select 1 from rfqs r where r.id = supplier_responses.rfq_id and r.project_id = supplier_responses.project_id and r.user_id = auth.uid())));

drop policy if exists "own rows" on quotes;
create policy "own rows" on quotes for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
    and exists (select 1 from bom_items b where b.id = quotes.bom_item_id and b.project_id = quotes.project_id and b.user_id = auth.uid())
    and (supplier_id is null or exists (select 1 from suppliers s where s.id = quotes.supplier_id and s.user_id = auth.uid()))
    and (response_id is null or exists (select 1 from supplier_responses r where r.id = quotes.response_id and r.project_id = quotes.project_id and r.user_id = auth.uid())));

-- 4. הפונקציה שיוצרת קטגוריות ברירת מחדל נקראת רק ע"י משתמש מחובר
revoke execute on function seed_defaults() from public, anon;
grant execute on function seed_defaults() to authenticated;
