'use server';

import { z } from 'zod';
import { action, must } from '@/lib/action';
import { vendorKey } from '@/lib/vendors';

const id = z.string().uuid();

const entry = z.object({
  vendor_name: z.string().trim().min(1).max(120),        // השם כפי שמופיע ב-BOM
  supplier_name: z.string().trim().min(1).max(120),      // השם לשמירה בספקים
  phone: z.string().trim().max(40).nullable(),
  website: z.string().trim().max(200).nullable(),
  contacts: z.array(z.object({
    email: z.string().trim().toLowerCase().email().max(200),
    name: z.string().trim().max(120).nullable(),
  })).max(5),
});

/**
 * שומר פרטי ספקים שאושרו ע"י המשתמש (אחרי חיפוש AI): יוצר ספק או מעדכן קיים (לפי שם מנורמל),
 * מוסיף כתובות מייל חדשות, ומשייך את הספק לקטגוריות של הפריטים שלו בפרויקט.
 */
export async function saveVendorContacts(projectId: string, input: z.infer<typeof entry>[]) {
  return action(async ({ supabase }) => {
    id.parse(projectId);
    const list = z.array(entry).min(1).max(30).parse(input);

    const existing = (must(await supabase.from('suppliers').select('id,name,phone,notes,supplier_contacts(email)')) ?? []) as unknown as
      { id: string; name: string; phone: string | null; notes: string | null; supplier_contacts: { email: string }[] }[];
    const byKey = new Map(existing.map((s) => [vendorKey(s.name), s]));
    let created = 0, updated = 0;

    for (const e of list) {
      let sup = byKey.get(vendorKey(e.supplier_name)) ?? byKey.get(vendorKey(e.vendor_name));
      if (!sup) {
        const row = must(await supabase.from('suppliers').insert({
          name: e.supplier_name, phone: e.phone || null, notes: e.website ? `אתר: ${e.website}` : null,
        }).select('id,name,phone,notes').single()) as { id: string; name: string; phone: string | null; notes: string | null };
        sup = { ...row, supplier_contacts: [] };
        byKey.set(vendorKey(row.name), sup);
        created++;
      } else {
        const patch: Record<string, string> = {};
        if (!sup.phone && e.phone) patch.phone = e.phone;
        if (!sup.notes && e.website) patch.notes = `אתר: ${e.website}`;
        if (Object.keys(patch).length) must(await supabase.from('suppliers').update(patch).eq('id', sup.id));
        updated++;
      }

      const have = new Set(sup.supplier_contacts.map((c) => c.email.toLowerCase()));
      const fresh = e.contacts.filter((c) => !have.has(c.email));
      if (fresh.length) must(await supabase.from('supplier_contacts').insert(fresh.map((c) => ({ supplier_id: sup!.id, email: c.email, name: c.name || null }))));

      // קטגוריות: לפי הפריטים של הספק בפרויקט, כדי שיופיע גם בשליחה לפי קטגוריה
      const items = (must(await supabase.from('bom_items').select('category_id').eq('project_id', projectId).eq('vendor_name', e.vendor_name).not('category_id', 'is', null).limit(5000)) ?? []) as { category_id: string }[];
      const cats = [...new Set(items.map((i) => i.category_id))];
      if (cats.length) {
        must(await supabase.from('supplier_categories').upsert(cats.map((category_id) => ({ supplier_id: sup!.id, category_id })), { onConflict: 'supplier_id,category_id', ignoreDuplicates: true }));
      }
    }
    return { created, updated };
  });
}
