export interface OutlookDraft {
  rfq_id: string;
  ref_code: string;
  to: string[];
  subject: string;
  body: string;
}

function rtlBody(body: string) {
  return body
    .split(/\r\n|\r|\n/)
    .map((line) => (line && /[\u0590-\u05FF]/.test(line) ? `\u200F\u202B${line}\u202C` : line))
    .join('\r\n');
}

export function openOutlookDraft(draft: OutlookDraft) {
  const attachment = document.createElement('a');
  attachment.href = `/api/rfqs/${encodeURIComponent(draft.rfq_id)}/attachment`;
  attachment.download = `${draft.ref_code}.xlsx`;
  attachment.hidden = true;
  document.body.append(attachment);
  attachment.click();
  attachment.remove();

  const recipients = draft.to
    .map((address) => encodeURIComponent(address).replace(/%40/gi, '@'))
    .join(',');
  const query = new URLSearchParams({
    subject: draft.subject,
    body: rtlBody(draft.body),
  }).toString().replace(/\+/g, '%20');
  window.location.href = `mailto:${recipients}?${query}`;
}
