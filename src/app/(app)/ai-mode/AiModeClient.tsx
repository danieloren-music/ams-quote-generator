'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type RefObject } from 'react';
import { Bot, Download, Globe2, LoaderCircle, Send, Sparkles, UserRound } from 'lucide-react';
import { beginActivity } from '@/lib/activity';
import { toast } from '@/lib/toast';

type Language = 'he' | 'en';
type Report = {
  title: string;
  summary: string;
  highlights: { label: string; value: string }[];
  sections: { heading: string; points: string[] }[];
  recommendations: string[];
};
type Message =
  | { id: string; role: 'user'; content: string }
  | { id: string; role: 'assistant'; report: Report; generatedAt: string; language: Language; isTyping: boolean };

const SUGGESTIONS: Record<Language, string[]> = {
  he: [
    'תן לי סטטוס עדכני לכל הפרויקטים',
    'אילו פרויקטים ממתינים לתשובות מספקים?',
    'איפה חסרים מחירים או סיווג לפריטי BOM?',
    'סכם את הדברים החשובים שכדאי לקדם השבוע',
  ],
  en: [
    'Give me a current status report for all projects',
    'Which projects are waiting for supplier responses?',
    'Where are BOM items still missing prices or categories?',
    'Summarize the most important actions for this week',
  ],
};

function reportText(report: Report) {
  return [
    report.title,
    report.summary,
    ...report.highlights.map((item) => `${item.label}: ${item.value}`),
    ...report.sections.flatMap((section) => [section.heading, ...section.points]),
    ...report.recommendations,
  ].join('\n');
}

function TypingReport({ message, scrollRef, onComplete }: {
  message: Extract<Message, { role: 'assistant' }>;
  scrollRef: RefObject<HTMLDivElement | null>;
  onComplete: (id: string) => void;
}) {
  const text = reportText(message.report);
  const [visible, setVisible] = useState(0);

  useEffect(() => {
    if (visible >= text.length) {
      const timer = window.setTimeout(() => onComplete(message.id), 350);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => setVisible((current) => Math.min(current + 3, text.length)), 20);
    return () => window.clearTimeout(timer);
  }, [message.id, onComplete, text.length, visible]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'auto' });
  }, [scrollRef, visible]);

  return (
    <div className="bomy-typing rounded-2xl border border-brand/20 bg-white p-5 shadow-sm" dir={message.language === 'he' ? 'rtl' : 'ltr'} role="status" aria-live="polite">
      <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-brand">
        <Sparkles size={14} /> {message.language === 'he' ? 'BOMY מכין את הדוח שלך' : 'BOMY is writing your report'}
      </p>
      <pre className="whitespace-pre-wrap font-sans text-sm leading-7 text-ink/80">{text.slice(0, visible)}<span className="bomy-caret" aria-hidden="true">▍</span></pre>
    </div>
  );
}

function ReportCard({ report, generatedAt, language }: { report: Report; generatedAt: string; language: Language }) {
  const isHebrew = language === 'he';
  return (
    <article className="bomy-report rounded-2xl border border-brand/15 bg-white p-5 shadow-sm sm:p-7" dir={isHebrew ? 'rtl' : 'ltr'}>
      <div className="bomy-pdf-brand">
        <img src="/ams-logo.jpg" alt="AMS" width="38" height="38" />
        <div>
          <p>AMS RFQ · BOMY Intelligence</p>
          <span>{isHebrew ? 'דוח תפעולי מבוסס נתוני מערכת' : 'Operational report based on system data'}</span>
          <span className="bomy-pdf-date" dir="auto">{isHebrew ? 'הופק: ' : 'Generated: '}{new Date(generatedAt).toLocaleString(isHebrew ? 'he-IL' : 'en-US')}</span>
        </div>
      </div>
      <div className="flex items-start gap-3">
        <div className="bomy-screen-only rounded-xl bg-brand p-2 text-white"><Sparkles size={18} /></div>
        <div className="min-w-0 flex-1">
          <p className="bomy-screen-only mb-1 text-xs font-semibold uppercase tracking-wide text-brand">{isHebrew ? 'דוח AI · AMS' : 'AI REPORT · AMS'}</p>
          <h2 className="text-xl font-bold">{report.title}</h2>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-ink/80">{report.summary}</p>
        </div>
      </div>
      {!!report.highlights.length && (
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {report.highlights.map((item, index) => (
            <div key={`${item.label}-${index}`} className="bomy-highlight rounded-xl border border-line bg-paper/50 p-3">
              <p className="text-xs text-ink/50">{item.label}</p>
              <p className="mt-1 text-sm font-bold">{item.value}</p>
            </div>
          ))}
        </div>
      )}
      <div className="mt-5 space-y-4">
        {report.sections.map((section, index) => (
          <section className="bomy-report-section" key={`${section.heading}-${index}`}>
            <h3 className="font-semibold">{section.heading}</h3>
            <ul className="mt-2 list-inside list-disc space-y-1.5 text-sm leading-6 text-ink/75">
              {section.points.map((point, pointIndex) => <li key={`${point}-${pointIndex}`}>{point}</li>)}
            </ul>
          </section>
        ))}
      </div>
      {!!report.recommendations.length && (
        <section className="bomy-recommendations mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <h3 className="font-semibold text-emerald-900">{isHebrew ? 'מה כדאי לעשות עכשיו' : 'Recommended next steps'}</h3>
          <ol className="mt-2 list-inside list-decimal space-y-1.5 text-sm leading-6 text-emerald-950/80">
            {report.recommendations.map((recommendation, index) => <li key={`${recommendation}-${index}`}>{recommendation}</li>)}
          </ol>
        </section>
      )}
      <p className="bomy-report-meta" dir="auto">
        {isHebrew ? 'הופק: ' : 'Generated: '}{new Date(generatedAt).toLocaleString(isHebrew ? 'he-IL' : 'en-US')}
      </p>
    </article>
  );
}

export default function AiModeClient() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [prompt, setPrompt] = useState('');
  const [pending, setPending] = useState(false);
  const [language, setLanguage] = useState<Language>('he');
  const conversationRef = useRef<HTMLDivElement>(null);

  const finishTyping = useCallback((id: string) => {
    setMessages((current) => current.map((message) =>
      message.id === id && message.role === 'assistant' ? { ...message, isTyping: false } : message));
  }, []);

  useEffect(() => {
    conversationRef.current?.scrollTo({ top: conversationRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, pending]);

  async function sendPrompt(value: string) {
    const question = value.trim();
    if (!question || pending) return;

    const context = messages.slice(-8).map((message) => ({
      role: message.role,
      content: message.role === 'user' ? message.content : reportText(message.report).slice(0, 2000),
    }));
    setMessages((current) => [...current, { id: crypto.randomUUID(), role: 'user', content: question }]);
    setPrompt('');
    setPending(true);
    const finishActivity = beginActivity();
    try {
      const response = await fetch('/api/ai-mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: question, history: context, language }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || (language === 'he' ? 'הפקת הדוח נכשלה' : 'Report generation failed'));
      setMessages((current) => [...current, {
        id: crypto.randomUUID(),
        role: 'assistant',
        report: result.report as Report,
        generatedAt: result.generatedAt as string,
        language,
        isTyping: true,
      }]);
    } catch (error) {
      toast(error instanceof Error ? error.message : (language === 'he' ? 'הפקת הדוח נכשלה. נסו שוב.' : 'Report generation failed. Please try again.'), 'error');
    } finally {
      finishActivity();
      setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendPrompt(prompt);
  }

  function handlePromptKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendPrompt(prompt);
    }
  }

  function exportPdf() {
    const latestReport = [...messages].reverse().find((message) => message.role === 'assistant' && !message.isTyping);
    const originalTitle = document.title;
    if (latestReport?.role === 'assistant') {
      const safeTitle = latestReport.report.title.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80);
      document.title = `${safeTitle || 'BOMY Report'} - AMS`;
    }
    window.print();
    document.title = originalTitle;
  }

  const isHebrew = language === 'he';
  const hasReadyReport = messages.some((message) => message.role === 'assistant' && !message.isTyping);

  return (
    <div className="bomy-page flex h-full min-h-0 flex-col bg-[#f7fafc]" dir={isHebrew ? 'rtl' : 'ltr'}>
      <header className="bomy-topbar relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line bg-white/95 px-4 py-3 shadow-sm backdrop-blur sm:px-6">
        <div className="flex items-center gap-3">
          <div className="relative flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-brand to-[#174467] text-white shadow-md">
            <Bot size={23} />
            <span className="bomy-live-dot" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold leading-tight tracking-wide">BOMY</h1>
            <p className="text-[11px] text-ink/55">{isHebrew ? 'שותף AI להנדסה, אופטיקה ורכש' : 'AI copilot for engineering, optics & procurement'}</p>
          </div>
          <span className="ms-2 hidden items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700 sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Gemini
          </span>
        </div>
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="bomy-language">{isHebrew ? 'שפת הדוח' : 'Report language'}</label>
          <span className="hidden text-xs text-ink/50 sm:inline">{isHebrew ? 'שפת הדוח' : 'Report language'}</span>
          <div className="flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5">
            <Globe2 size={15} className="text-brand" />
            <select id="bomy-language" className="h-9 bg-transparent text-sm outline-none" value={language} onChange={(event) => setLanguage(event.target.value as Language)}>
              <option value="he">עברית</option>
              <option value="en">English</option>
            </select>
          </div>
          <button type="button" className="btn-ghost btn-sm" title={isHebrew ? 'בחרו "שמירה כ-PDF" בחלון שייפתח' : 'Choose "Save as PDF" in the print dialog'} disabled={!hasReadyReport || pending} onClick={exportPdf}>
            <Download size={15} /> <span className="hidden sm:inline">{isHebrew ? 'ייצוא PDF' : 'Export PDF'}</span>
          </button>
        </div>
      </header>

      <main ref={conversationRef} className="bomy-conversation relative min-h-0 flex-1 overflow-y-auto px-3 py-5 sm:px-6 sm:py-7">
        {messages.length === 0 ? (
          <div className="bomy-welcome mx-auto flex min-h-full max-w-5xl flex-col items-center justify-center py-4 text-center">
            <div className="bomy-optics-scene relative mb-5 flex h-36 w-36 items-center justify-center sm:h-44 sm:w-44" aria-hidden="true">
              <span className="bomy-optics-ring bomy-ring-outer" />
              <span className="bomy-optics-ring bomy-ring-inner" />
              <span className="bomy-optics-sweep" />
              <span className="bomy-optics-lens"><Sparkles size={28} /></span>
              <span className="bomy-optics-cross bomy-cross-x" />
              <span className="bomy-optics-cross bomy-cross-y" />
            </div>
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-brand/10 bg-white px-3 py-1 text-[11px] font-semibold tracking-wide text-brand shadow-sm">
              <span className="bomy-live-dot" /> AMS ENGINEERING INTELLIGENCE
            </div>
            <h2 className="text-3xl font-extrabold tracking-tight text-navy sm:text-4xl">{isHebrew ? 'נעים להכיר, אני BOMY' : 'Meet BOMY'}</h2>
            <p className="mt-3 max-w-xl text-sm leading-7 text-ink/60 sm:text-base">
              {isHebrew
                ? 'אני מנתח את תיק הפרויקטים, ה-BOM ובקשות הספקים שלך. שאל שאלה, בקש דוח, ובוא נהפוך נתונים להחלטות.'
                : 'I analyze your projects, BOMs and supplier requests. Ask a question, get a clear report, and turn engineering data into decisions.'}
            </p>
            <div className="mt-7 grid w-full max-w-4xl gap-2.5 sm:grid-cols-2">
              {SUGGESTIONS[language].map((suggestion, index) => (
                <button key={suggestion} type="button" disabled={pending} onClick={() => void sendPrompt(suggestion)}
                  className="bomy-suggestion group flex min-h-14 items-center gap-3 rounded-xl border border-line bg-white px-4 py-3 text-start text-sm transition hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-md disabled:opacity-50">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-xs font-bold text-brand">{String(index + 1).padStart(2, '0')}</span>
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto flex max-w-5xl flex-col gap-5">
            {messages.map((message) => message.role === 'user' ? (
              <div key={message.id} className="bomy-screen-only flex items-start justify-end gap-2">
                <div className="max-w-[85%] rounded-2xl bg-brand px-4 py-3 text-sm leading-6 text-white shadow-sm">{message.content}</div>
                <span className="mt-1 rounded-full bg-white p-2 text-ink/45 shadow-sm"><UserRound size={16} /></span>
              </div>
            ) : message.isTyping ? (
              <TypingReport key={message.id} message={message} scrollRef={conversationRef} onComplete={finishTyping} />
            ) : (
              <ReportCard key={message.id} report={message.report} generatedAt={message.generatedAt} language={message.language} />
            ))}
            {pending && (
              <div className="bomy-screen-only flex items-center gap-3 self-start rounded-xl border border-brand/10 bg-white px-4 py-3 text-sm text-ink/60 shadow-sm" role="status">
                <LoaderCircle size={17} className="animate-spin text-brand" />
                {isHebrew ? 'בודק את הנתונים ומנסח תשובה…' : 'Reviewing your data and preparing an answer…'}
              </div>
            )}
            {hasReadyReport && !pending && (
              <div className="bomy-screen-only rounded-2xl border border-line bg-white p-4 shadow-sm">
                <p className="mb-3 text-sm font-semibold">{isHebrew ? 'אפשר להמשיך ולשאול' : 'Keep exploring'}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {SUGGESTIONS[language].map((suggestion) => (
                    <button key={suggestion} type="button" disabled={pending} onClick={() => void sendPrompt(suggestion)}
                      className="rounded-lg border border-line px-3 py-2 text-start text-sm transition hover:border-brand/40 hover:bg-brand-soft disabled:opacity-50">
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="bomy-composer shrink-0 border-t border-line bg-white/95 px-3 py-3 backdrop-blur sm:px-6 sm:py-4">
        <form className="mx-auto max-w-5xl" onSubmit={submit}>
          <label className="sr-only" htmlFor="bomy-prompt">{isHebrew ? 'כתבו הודעה ל-BOMY' : 'Message BOMY'}</label>
          <div className="flex items-end gap-2 rounded-2xl border border-line bg-white p-2 shadow-[0_6px_28px_rgba(16,45,68,0.08)] transition focus-within:border-brand/50 focus-within:ring-2 focus-within:ring-brand/10">
            <textarea id="bomy-prompt" className="max-h-36 min-h-11 flex-1 resize-none border-0 bg-transparent px-3 py-2 text-sm leading-6 outline-none placeholder:text-ink/35"
              placeholder={isHebrew ? 'כתבו ל-BOMY… (Enter לשליחה)' : 'Message BOMY… (Enter to send)'} value={prompt}
              onChange={(event) => setPrompt(event.target.value)} onKeyDown={handlePromptKeyDown} disabled={pending} rows={1} maxLength={1500} />
            <button type="submit" className="bomy-send-button flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand text-white shadow-sm transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-40"
              disabled={pending || !prompt.trim()} aria-label={pending ? (isHebrew ? 'מכין תשובה' : 'Preparing answer') : (isHebrew ? 'שליחה' : 'Send')}>
              {pending ? <LoaderCircle size={18} className="animate-spin" /> : <Send size={17} />}
            </button>
          </div>
          <p className="bomy-screen-only mt-2 text-center text-[10px] text-ink/40">
            {isHebrew ? 'Enter לשליחה · Shift+Enter לשורה חדשה · התשובות מבוססות על הנתונים בחשבון שלך' : 'Enter to send · Shift+Enter for a new line · Answers use data from your account'}
          </p>
        </form>
      </footer>
    </div>
  );
}
