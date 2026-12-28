import { useEffect, useRef, useState } from 'react';
import { Bot, Info, Loader2, Send, Trash2, User } from 'lucide-react';
import { apiFetch, getErrorMessage } from '../lib/api';
import { useToast } from '../lib/toast';
import { LoadingState } from './ui';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  category?: string;
  timestamp?: string;
}

export default function MedicalAssistant() {
  const { showToast } = useToast();
  const token = localStorage.getItem('token');

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<{ messages: ChatMessage[] }>('/chatbot/history', token).catch(() => ({
        messages: [],
      })),
      apiFetch<{ suggestions: string[] }>('/chatbot/suggestions', token).catch(() => ({
        suggestions: [],
      })),
    ])
      .then(([hist, sug]) => {
        setMessages(hist.messages || []);
        setSuggestions(sug.suggestions || []);
      })
      .finally(() => setLoadingHistory(false));
  }, [token]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim();
    if (!content || sending) return;

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    const updated: ChatMessage[] = [
      ...messages,
      { role: 'user', content, timestamp: nowTime },
    ];
    setMessages(updated);
    if (!textOverride) setInput('');
    setSending(true);

    try {
      const data = await apiFetch<{
        reply: string;
        category: string;
        timestamp: string;
        suggested_questions?: string[];
      }>('/chatbot/message', token, {
        method: 'POST',
        body: JSON.stringify({
          messages: updated.map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      setMessages([
        ...updated,
        {
          role: 'assistant',
          content: data.reply,
          category: data.category,
          timestamp: data.timestamp || nowTime,
        },
      ]);
      if (data.suggested_questions?.length) {
        setSuggestions(data.suggested_questions);
      }
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Chatbot request failed'), 'error');
      setMessages([
        ...updated,
        {
          role: 'assistant',
          content: 'Unable to reach the healthcare assistant right now. Please try again.',
          category: 'System',
          timestamp: nowTime,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const clearHistory = async () => {
    try {
      await apiFetch('/chatbot/history', token, { method: 'DELETE' });
      setMessages([]);
      showToast('Chat history cleared', 'info');
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to clear history'), 'error');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Healthcare Assistant</h2>
          <p>Rule-based hospital FAQ, department guide, lab terminology, and wellness assistant.</p>
        </div>
        {messages.length > 0 && (
          <button className="btn btn-outline btn-sm" onClick={clearHistory}>
            <Trash2 size={14} /> Clear History
          </button>
        )}
      </div>

      {/* Safety Notice */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '10px 14px',
          borderRadius: 8,
          background: 'var(--teal-50)',
          border: '1px solid var(--teal-100)',
          color: 'var(--navy-900)',
          fontSize: 13,
          marginBottom: 16,
        }}
      >
        <Info size={16} color="var(--teal-700)" style={{ flexShrink: 0 }} />
        <span>
          This assistant provides general hospital and wellness information only. It does not
          diagnose diseases or prescribe medications. For emergencies, call <strong>108 / 112 / 911</strong>.
        </span>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', height: 560 }}>
        <div className="card-header" style={{ background: 'var(--navy-900)', color: 'white' }}>
          <div className="card-title" style={{ color: 'white' }}>
            <Bot size={18} color="#5eead4" /> MediSmart Assistant
          </div>
          <span className="badge badge-teal">Rule-Based KB</span>
        </div>

        {/* Messages */}
        <div
          style={{
            flex: 1,
            padding: 20,
            overflowY: 'auto',
            background: 'var(--surface)',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          {loadingHistory ? (
            <LoadingState label="Loading chat history..." />
          ) : messages.length === 0 ? (
            <div style={{ margin: 'auto', textAlign: 'center', maxWidth: 520 }}>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 12,
                  background: 'var(--teal-50)',
                  color: 'var(--teal-700)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 12px',
                }}
              >
                <Bot size={24} />
              </div>
              <h3 style={{ fontSize: 16, marginBottom: 6 }}>Ask MediSmart Anything</h3>
              <p style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 16 }}>
                Select a suggested question below or type your own question.
              </p>
            </div>
          ) : (
            messages.map((m, idx) => {
              const isUser = m.role === 'user';
              const isEmergency = m.category === 'Emergency Guidance';
              return (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    justifyContent: isUser ? 'flex-end' : 'flex-start',
                    gap: 8,
                    alignItems: 'flex-end',
                  }}
                >
                  {!isUser && (
                    <div
                      className="user-avatar"
                      style={{
                        width: 30,
                        height: 30,
                        background: isEmergency ? 'var(--red)' : 'var(--navy-900)',
                      }}
                    >
                      <Bot size={15} />
                    </div>
                  )}
                  <div style={{ maxWidth: '75%' }}>
                    <div
                      style={{
                        padding: '10px 14px',
                        borderRadius: 12,
                        fontSize: 14,
                        lineHeight: 1.5,
                        background: isUser
                          ? 'var(--teal-600)'
                          : isEmergency
                            ? 'var(--red-pale)'
                            : 'var(--white)',
                        color: isUser ? 'white' : isEmergency ? '#991b1b' : 'var(--ink)',
                        border: isUser
                          ? 'none'
                          : isEmergency
                            ? '1px solid #fecaca'
                            : '1px solid var(--border)',
                      }}
                    >
                      {!isUser && m.category && (
                        <div
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                            marginBottom: 4,
                            color: isEmergency ? '#b91c1c' : 'var(--teal-700)',
                          }}
                        >
                          {m.category}
                        </div>
                      )}
                      {m.content}
                    </div>
                    {m.timestamp && (
                      <div
                        style={{
                          fontSize: 11,
                          color: 'var(--subtle)',
                          marginTop: 3,
                          textAlign: isUser ? 'right' : 'left',
                        }}
                      >
                        {m.timestamp}
                      </div>
                    )}
                  </div>
                  {isUser && (
                    <div
                      className="user-avatar"
                      style={{ width: 30, height: 30, background: 'var(--teal-700)' }}
                    >
                      <User size={15} />
                    </div>
                  )}
                </div>
              );
            })
          )}

          {sending && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                color: 'var(--muted)',
                fontSize: 13,
              }}
            >
              <Loader2 size={15} className="spin" /> Assistant is replying...
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* Suggested Questions */}
        {suggestions.length > 0 && (
          <div
            style={{
              padding: '10px 14px',
              borderTop: '1px solid var(--border)',
              background: 'var(--white)',
              display: 'flex',
              gap: 6,
              overflowX: 'auto',
            }}
          >
            {suggestions.map((q) => (
              <button
                key={q}
                type="button"
                className="btn btn-outline btn-sm"
                style={{ fontSize: 12, padding: '5px 10px' }}
                onClick={() => sendMessage(q)}
              >
                {q}
              </button>
            ))}
          </div>
        )}

        {/* Input */}
        <div
          style={{
            padding: 14,
            borderTop: '1px solid var(--border)',
            background: 'var(--white)',
            display: 'flex',
            gap: 10,
          }}
        >
          <input
            className="form-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => (e.key === 'Enter' ? sendMessage() : null)}
            placeholder="Ask about hospital hours, departments, booking, lab terms, or wellness..."
          />
          <button
            className="btn btn-teal"
            onClick={() => sendMessage()}
            disabled={sending || !input.trim()}
          >
            <Send size={16} /> Send
          </button>
        </div>
      </div>
    </div>
  );
}
