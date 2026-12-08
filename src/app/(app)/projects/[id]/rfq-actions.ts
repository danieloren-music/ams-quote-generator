'use server';

import { z } from 'zod';
import { action, must, UserError, type Ctx } from '@/lib/action';
import { cleanHeader, cleanRfqBody, fillTemplate, newRefCode } from '@/lib/email';

const id = z.string().uuid();

const createSchema = z.object({
  category_id: id.nullable(),                       // null = שליחה לפי ספק מהקובץ (בלי קטגוריה)
  assignments: z.array(z.object({
    supplier_id: id,
    item_ids: z.array(id).min(1, 'יש לבחור לפחות פריט אחד').max(5000),
  })).min(1, 'יש לבחור לפחות ספק אחד').max(20),
  emails: z.record(id, z.array(z.string().email()).max(10)),
  subject: z.string().trim().min(1).max(250),
  body: z.string().trim().min(1).max(5000),
});

export interface OutlookDraft { rfq_id: string; ref_code: string; to: string[]; subject: string; body: string }
export interface RfqResult extends OutlookDraft { supplier: string; error?: string }

type ItemRow = { id: string; item: string; revision: string | null; description: string | null; mpn: string | null; manufacturer: string | null; total_qty: number };

export async function createRfqs(projectId: string, input: z.infer<typeof createSchema>) {
  return action(async ({ supabase }): Promise<RfqResult[]> => {
    id.parse(projectId);
    const v = createSchema.parse(input);
    const supplierIds = v.assignments.map((a) => a.supplier_id);
    if (new Set(supplierIds).size !== supplierIds.length) throw new UserError('ספק מופיע יותר מפעם אחת');

    const project = must(await supabase.from('projects').select('name,tiers').eq('id', projectId).single());
    const category = v.category_id ? must(await supabase.from('categories').select('name').eq('id', v.category_id).single()) : null;
    const settings = (await supabase.from('user_settings').select('email_signature').maybeSingle()).data;

    const sel = v.category_id ? 'id,name,supplier_contacts(email),supplier_categories!inner(category_id)' : 'id,name,supplier_contacts(email)';
    let sq = supabase.from('suppliers').select(sel).in('id', supplierIds);
    if (v.category_id) sq = sq.eq('supplier_categories.category_id', v.category_id);
    const suppliers = must(await sq) as unknown as { id: string; name: string; supplier_contacts: { email: string }[] }[];
    if (suppliers.length !== supplierIds.length) throw new UserError(v.category_id ? 'אחד הספקים שנבחרו אינו משויך לקטגוריה הזו' : 'ספק לא נמצא');

    // פריטים בחבילות של 100 (מגבלת אורך URL), רק פריטים של הפרויקט שדורשים הצעת מחיר
    const allIds = [...new Set(v.assignments.flatMap((a) => a.item_ids))];
    const items: ItemRow[] = [];
    for (let i = 0; i < allIds.length; i += 100) {
      let iq = supabase.from('bom_items').select('id,item,revision,description,mpn,manufacturer,total_qty')
        .eq('project_id', projectId).eq('sourcing', 'rfq').in('id', allIds.slice(i, i + 100));
      if (v.category_id) iq = iq.eq('category_id', v.category_id);
      items.push(...(must(await iq) as unknown as ItemRow[]));
    }
    const byId = new Map(items.map((i) => [i.id, i]));
    if (!byId.size) throw new UserError('לא נמצאו פריטים שדורשים הצעת מחיר');

    const results: RfqResult[] = [];

    for (const a of v.assignments) {
      const s = suppliers.find((x) => x.id === a.supplier_id)!;
      const its = a.item_ids.map((x) => byId.get(x)).filter((x): x is ItemRow => !!x);
      if (!its.length) { results.push({ rfq_id: '', ref_code: '', supplier: s.name, to: [], subject: '', body: '', error: 'אין פריטים לשליחה לספק זה' }); continue; }
      // נמענים: רק כתובות ששמורות אצל הספק (מונע שימוש במערכת כממסר ספאם)
      const allowed = new Set(s.supplier_contacts.map((c) => c.email.toLowerCase()));
      const to = (v.emails[s.id] ?? []).filter((e) => allowed.has(e.toLowerCase()));
      if (!to.length) { results.push({ rfq_id: '', ref_code: '', supplier: s.name, to: [], subject: '', body: '', error: 'לספק אין כתובת מייל שנבחרה' }); continue; }

      let rfq: { id: string } | null = null;
      let ref = '';
      let subject = '';
      let body = '';
      for (let attempt = 0; attempt < 3 && !rfq; attempt++) {
        ref = newRefCode();
        const vars = { supplier: s.name, project: project.name, category: category?.name ?? 'General', ref, tiers: (project.tiers as number[]).join(', ') };
        subject = cleanHeader(fillTemplate(v.subject, vars));
        if (!subject.includes(ref)) subject = cleanHeader(`${subject} [${ref}]`);
        body = cleanRfqBody(fillTemplate(v.body, vars)) + (settings?.email_signature ? `\n\n${settings.email_signature}` : '');
        const r = await supabase.from('rfqs').insert({ project_id: projectId, supplier_id: s.id, category_id: v.category_id, ref_code: ref, subject, body, to_emails: to, status: 'draft' }).select('id').single();
        if (r.error?.code === '23505') continue;
        rfq = must(r) as { id: string };
      }
      if (!rfq) throw new UserError('יצירת קוד בקשה נכשלה');
      try {
        for (let i = 0; i < its.length; i += 500) {
          must(await supabase.from('rfq_items').insert(its.slice(i, i + 500).map((x) => ({ rfq_id: rfq!.id, bom_item_id: x.id, project_id: projectId }))));
        }
      } catch (e) {
        await supabase.from('rfqs').delete().eq('id', rfq.id); // לא משאירים בקשה ריקה
        throw e;
      }

      results.push({ rfq_id: rfq.id, ref_code: ref, supplier: s.name, to, subject, body });
    }
    return results;
  });
}

type SavedRfqMode = 'draft' | 'reminder';

async function prepareSavedRfq({ supabase }: Ctx, projectId: string, rfqId: string, mode: SavedRfqMode): Promise<OutlookDraft> {
  const rfq = must(await supabase.from('rfqs')
    .select('supplier_id,ref_code,subject,body,to_emails,status')
    .eq('id', rfqId).eq('project_id', projectId).single()) as {
      supplier_id: string | null; ref_code: string;
      subject: string; body: string; to_emails: string[]; status: string;
    };
  if (mode === 'draft' && rfq.status !== 'draft') throw new UserError('רק בקשת מחיר בטיוטה ניתנת לשליחה');
  if (mode === 'reminder' && rfq.status !== 'sent') throw new UserError('אפשר לשלוח תזכורת רק לבקשה שכבר נשלחה');
  if (!rfq.supplier_id) throw new UserError('לבקשת המחיר לא משויך ספק');

  const [supplier, contacts, links] = await Promise.all([
    supabase.from('suppliers').select('name').eq('id', rfq.supplier_id).single(),
    supabase.from('supplier_contacts').select('email').eq('supplier_id', rfq.supplier_id),
    supabase.from('rfq_items').select('bom_item_id').eq('rfq_id', rfqId).eq('project_id', projectId),
  ]);
  const s = must(supplier) as { name: string };
  const allowed = new Set((must(contacts) as { email: string }[]).map((c) => c.email.toLowerCase()));
  const to = rfq.to_emails ?? [];
  if (!to.length || to.some((email) => !allowed.has(email.toLowerCase()))) {
    throw new UserError('כתובות הנמען נשמרו בעבר אך אינן משויכות עוד לספק. עדכנו את אנשי הקשר וצרו בקשה חדשה');
  }
  if (!(must(links) as { bom_item_id: string }[]).length) throw new UserError('לבקשת המחיר אין פריטים מצורפים');

  const body = mode === 'reminder'
    ? `שלום ${s.name},\n\nנשמח לקבל עדכון לגבי הצעת המחיר עבור הפריטים המצורפים.\n\nתודה`
    : cleanRfqBody(rfq.body);
  return {
    rfq_id: rfqId,
    ref_code: rfq.ref_code,
    to,
    subject: mode === 'reminder' ? `תזכורת: ${rfq.subject}` : rfq.subject,
    body,
  };
}

export async function prepareDraftRfq(projectId: string, rfqId: string) {
  return action(async (ctx) => {
    id.parse(projectId); id.parse(rfqId);
    return prepareSavedRfq(ctx, projectId, rfqId, 'draft');
  });
}

export async function prepareRfqReminder(projectId: string, rfqId: string) {
  return action(async (ctx) => {
    id.parse(projectId); id.parse(rfqId);
    return prepareSavedRfq(ctx, projectId, rfqId, 'reminder');
  });
}

export async function markRfqSent(projectId: string, rfqId: string) {
  return action(async ({ supabase }) => {
    id.parse(projectId); id.parse(rfqId);
    must(await supabase.from('rfqs').update({
      status: 'sent', sent_via: 'manual', sent_at: new Date().toISOString(),
    }).eq('id', rfqId).eq('project_id', projectId).eq('status', 'draft').select('id').single());
  });
}

export async function deleteRfq(projectId: string, rfqId: string, confirm: string) {
  return action(async ({ supabase }) => {
    id.parse(projectId); id.parse(rfqId);
    const r = must(await supabase.from('rfqs').select('ref_code').eq('id', rfqId).eq('project_id', projectId).single());
    if (r.ref_code !== confirm.trim()) throw new UserError('טקסט האישור שגוי');
    must(await supabase.from('rfqs').delete().eq('id', rfqId));
  });
}

/* ---------- אישור תשובת ספק -> יצירת הצעות מחיר ---------- */
const line = z.object({
  bom_item_id: id,
  prices: z.record(z.string().regex(/^\d+$/), z.number().min(0).max(1e9)),
  pack_size: z.number().positive().max(1e9).nullable(),
  moq: z.number().min(0).max(1e9).nullable(),
  lead_time_days: z.number().int().min(0).max(3650).nullable(),
  currency: z.enum(['USD', 'ILS', 'EUR']),
  notes: z.string().max(1000).nullable(),
});

export async function applyResponse(projectId: string, responseId: string, lines: z.infer<typeof line>[]) {
  return action(async ({ supabase }) => {
    id.parse(projectId); id.parse(responseId);
    const ls = z.array(line).min(1, 'לא נבחרו שורות').max(2000).parse(lines);
    const resp = must(await supabase.from('supplier_responses').select('id,rfq_id,status').eq('id', responseId).eq('project_id', projectId).single());
    if (resp.status === 'applied') throw new UserError('התשובה כבר הוחלה');
    const rfq = resp.rfq_id ? must(await supabase.from('rfqs').select('supplier_id').eq('id', resp.rfq_id).eq('project_id', projectId).single()) : null;
    if (resp.rfq_id) {
      const links = must(await supabase.from('rfq_items').select('bom_item_id').eq('rfq_id', resp.rfq_id).eq('project_id', projectId)) ?? [];
      const allowedItems = new Set(links.map((x: { bom_item_id: string }) => x.bom_item_id));
      if (ls.some((l) => !allowedItems.has(l.bom_item_id))) {
        throw new UserError('ניתן להחיל הצעות מחיר רק על פריטים הכלולים בבקשת המחיר');
      }
    }

    const itemIds = [...new Set(ls.map((l) => l.bom_item_id))];
    const taken = new Set<string>();
    for (let i = 0; i < itemIds.length; i += 100) {
      const has = must(await supabase.from('quotes').select('bom_item_id').eq('project_id', projectId).eq('selected', true).in('bom_item_id', itemIds.slice(i, i + 100))) ?? [];
      has.forEach((q: { bom_item_id: string }) => taken.add(q.bom_item_id));
    }
    const rows = ls.map((l) => {
      const selected = !taken.has(l.bom_item_id);
      if (selected) taken.add(l.bom_item_id);
      return { project_id: projectId, bom_item_id: l.bom_item_id, supplier_id: rfq?.supplier_id ?? null, response_id: responseId, prices: l.prices, pack_size: l.pack_size, moq: l.moq, lead_time_days: l.lead_time_days, currency: l.currency, notes: l.notes, selected };
    });
    must(await supabase.from('quotes').insert(rows));
    must(await supabase.from('supplier_responses').update({ status: 'applied' }).eq('id', responseId));
    if (resp.rfq_id) must(await supabase.from('rfqs').update({ status: 'replied', replied_at: new Date().toISOString() }).eq('id', resp.rfq_id));
    return rows.length;
  });
}

export async function deleteResponse(projectId: string, responseId: string) {
  return action(async ({ supabase }) => {
    id.parse(projectId); id.parse(responseId);
    const r = must(await supabase.from('supplier_responses').select('storage_path').eq('id', responseId).eq('project_id', projectId).single());
    if (r.storage_path) await supabase.storage.from('supplier-responses').remove([r.storage_path]);
    must(await supabase.from('supplier_responses').delete().eq('id', responseId));
  });
}
