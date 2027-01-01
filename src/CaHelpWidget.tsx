import { FormEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, BookOpen, Check, Copy, ExternalLink, MessageCircleQuestion, Plus, X } from 'lucide-react';
import { api } from './api';

interface HelpCitation {
  title: string;
  url: string;
  category?: string;
  snippet?: string;
}

interface HelpAskResponse {
  answer: string;
  source: string;
  citations: HelpCitation[];
  remaining_today: number;
  support_mailto: string;
}

interface HelpPopularResponse {
  questions: string[];
  remaining_today: number;
  docs_indexed: boolean;
  support_mailto: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citations?: HelpCitation[];
}

const STORAGE_KEY = 'glyteone_ca_help_chat_v1';
const MAX_SAVED = 40;

const DEFAULT_CA_QUESTIONS = [
  'How do I invite or link a client business to my CA firm?',
  'How does the GST compliance matrix work?',
  'How do I request documents from a client?',
  "How do I open a client's Books workspace from the CA portal?",
  'How do CA team members and client assignments work?',
  'How does the CA Partner referral program work?',
];

function loadSaved(): ChatMessage[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-MAX_SAVED) : [];
  } catch {
    return [];
  }
}

function saveMessages(messages: ChatMessage[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-MAX_SAVED)));
  } catch {
    // Ignore storage errors
  }
}

function renderInline(text: string, prefix: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    const key = `${prefix}-${i}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={key} className="ca-help-inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={key}>{part}</span>;
  });
}

function renderMarkdown(text: string): ReactNode[] {
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  let listType: 'ol' | 'ul' | null = null;
  let items: string[] = [];

  const flush = (idx: number) => {
    if (!listType || items.length === 0) return;
    if (listType === 'ol') {
      blocks.push(
        <ol key={`ol-${idx}`} className="ca-help-list">
          {items.map((it, i) => (
            <li key={i}>{renderInline(it, `ol-${idx}-${i}`)}</li>
          ))}
        </ol>,
      );
    } else {
      blocks.push(
        <ul key={`ul-${idx}`} className="ca-help-list">
          {items.map((it, i) => (
            <li key={i}>{renderInline(it, `ul-${idx}-${i}`)}</li>
          ))}
        </ul>,
      );
    }
    listType = null;
    items = [];
  };

  lines.forEach((raw, idx) => {
    const line = raw.trim();
    if (!line) {
      flush(idx);
      return;
    }
    const ol = line.match(/^\d+\.\s+(.+)$/);
    const ul = line.match(/^(?:[-*•])\s+(.+)$/);
    if (ol) {
      if (listType !== 'ol') flush(idx);
      listType = 'ol';
      items.push(ol[1]);
      return;
    }
    if (ul) {
      if (listType !== 'ul') flush(idx);
      listType = 'ul';
      items.push(ul[1]);
      return;
    }
    flush(idx);
    blocks.push(
      <p key={`p-${idx}`} className="ca-help-para">
        {renderInline(line, `p-${idx}`)}
      </p>,
    );
  });
  flush(lines.length);
  return blocks;
}

export default function CaHelpWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    typeof window !== 'undefined' ? loadSaved() : [],
  );
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [questions, setQuestions] = useState<string[]>(DEFAULT_CA_QUESTIONS);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    api
      .get<HelpPopularResponse>('/help/popular', { params: { workspace: 'ca' } })
      .then((res) => {
        if (Array.isArray(res.data?.questions) && res.data.questions.length > 0) {
          setQuestions(res.data.questions);
        }
        if (typeof res.data?.remaining_today === 'number') {
          setRemaining(res.data.remaining_today);
        }
      })
      .catch(() => {
        // Keep built-in CA starter questions
      });
  }, [open]);

  useEffect(() => {
    saveMessages(messages);
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, busy]);

  async function ask(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    setError('');
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text: q };
    const nextHistory = [...messages, userMsg].slice(-6).map((m) => ({
      role: m.role,
      text: m.text.slice(0, 600),
    }));
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setBusy(true);
    try {
      const res = await api.post<HelpAskResponse>('/help/ask', {
        question: q,
        workspace: 'ca',
        history: nextHistory,
      });
      const botMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: res.data?.answer || 'Sorry, I could not find an answer right now.',
        citations: res.data?.citations || [],
      };
      setMessages((prev) => [...prev, botMsg]);
      if (typeof res.data?.remaining_today === 'number') {
        setRemaining(res.data.remaining_today);
      }
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Could not reach GlyteOne Help Bot right now.');
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void ask(input);
  }

  function handleCopy(id: string, text: string) {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    });
  }

  function handleClear() {
    setMessages([]);
    setError('');
  }

  const modal = open ? (
    <div
      className="ca-help-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <section className="ca-help-modal" role="dialog" aria-modal="true" aria-label="GlyteOne Help Assistant">
        <header className="ca-help-header">
          <div className="ca-help-header__title">
            <MessageCircleQuestion size={20} />
            <div>
              <strong>GlyteOne Help Bot</strong>
              <span>CA Portal &amp; Books docs context</span>
            </div>
          </div>
          <div className="ca-help-header__actions">
            {messages.length > 0 && (
              <button type="button" className="ca-help-icon-btn" onClick={handleClear} title="New chat">
                <Plus size={16} /> New
              </button>
            )}
            <button type="button" className="ca-help-icon-btn" onClick={() => setOpen(false)} aria-label="Close help bot">
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="ca-help-body">
          {messages.length === 0 ? (
            <div className="ca-help-empty">
              <h3>Ask anything about your CA Practice or Books</h3>
              <p>I know you&apos;re in the <strong>CA Portal</strong> and also have full access to GlyteOne Books documentation.</p>
              <div className="ca-help-chips">
                {questions.map((q) => (
                  <button key={q} type="button" className="ca-help-chip" onClick={() => void ask(q)}>
                    <span>{q}</span>
                    <ArrowRight size={13} />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="ca-help-thread">
              {messages.map((m) => (
                <div key={m.id} className={`ca-help-msg ca-help-msg--${m.role}`}>
                  <div className="ca-help-bubble">
                    {m.role === 'user' ? <p className="ca-help-para">{m.text}</p> : renderMarkdown(m.text)}
                    {m.role === 'assistant' && m.citations && m.citations.length > 0 && (
                      <div className="ca-help-citations">
                        {m.citations.slice(0, 3).map((c, idx) => (
                          <a
                            key={`${m.id}-c-${idx}`}
                            href={c.url || '#'}
                            target="_blank"
                            rel="noreferrer"
                            className="ca-help-citation"
                          >
                            <BookOpen size={12} />
                            <span>{c.title}</span>
                            <ExternalLink size={11} />
                          </a>
                        ))}
                      </div>
                    )}
                    {m.role === 'assistant' && (
                      <div className="ca-help-msg-actions">
                        <button
                          type="button"
                          className="ca-help-mini-btn"
                          onClick={() => handleCopy(m.id, m.text)}
                        >
                          {copiedId === m.id ? <Check size={12} /> : <Copy size={12} />}
                          {copiedId === m.id ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {busy && (
                <div className="ca-help-msg ca-help-msg--assistant">
                  <div className="ca-help-bubble ca-help-typing">Thinking…</div>
                </div>
              )}
              <div ref={endRef} />
            </div>
          )}
          {error && <div className="ca-help-error">{error}</div>}
        </div>

        <form className="ca-help-composer" onSubmit={handleSubmit}>
          <input
            type="text"
            className="ca-help-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about client compliance, GST, document requests, or Books…"
            maxLength={300}
            disabled={busy}
          />
          <button type="submit" className="ca-help-send" disabled={busy || input.trim().length < 2}>
            <ArrowRight size={16} />
          </button>
        </form>
        <div className="ca-help-footer">
          Grounded to official GlyteOne docs · CA Portal mode
          {remaining !== null ? ` · ${remaining} left today` : ''}
        </div>
      </section>
    </div>
  ) : null;

  return (
    <>
      <button
        type="button"
        className="ca-help-fab"
        aria-label="Open Help Bot"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <MessageCircleQuestion size={20} />
        <span className="ca-help-fab__label">
          <strong>Help Bot</strong>
          <small>Ask GlyteOne</small>
        </span>
      </button>
      {modal && typeof document !== 'undefined' ? createPortal(modal, document.body) : null}
    </>
  );
}
