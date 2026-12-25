import React, { useEffect, useRef, useState } from 'react';
import { AdminTab } from '../types/barber';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface GeminiHelpAssistantProps {
  activeTab: AdminTab;
  shopName?: string;
}

const TAB_LABELS: Record<AdminTab, string> = {
  dashboard: 'Dashboard',
  'meu-dia': 'Meu Dia',
  agenda: 'Agenda',
  servicos: 'Serviços',
  equipe: 'Barbeiro',
  ausencias: 'Ausências',
  clientes: 'Clientes',
  financeiro: 'Financeiro',
  whatsapp: 'WhatsApp',
  empresas: 'Empresas & Acessos',
  configuracoes: 'Configurações',
};

const QUICK_PROMPTS: Record<AdminTab, string[]> = {
  dashboard: [
    'O que aparece no Dashboard?',
    'Como começar a usar o sistema hoje?',
    'Como compartilhar o link com clientes?',
  ],
  'meu-dia': [
    'Como finalizar um atendimento no Meu Dia?',
    'Como registrar que o cliente faltou?',
    'Onde vejo a comissão do dia?',
  ],
  agenda: [
    'Como criar um novo encaixe?',
    'Como evitar conflito de horário?',
    'Como alternar entre Diária e Semanal?',
  ],
  servicos: [
    'Como a duração afeta a agenda online?',
    'Como cadastrar um combo de corte e barba?',
    'Posso editar o preço sem alterar atendimentos antigos?',
  ],
  equipe: [
    'Como ajustar a jornada de um barbeiro?',
    'Como definir comissão por profissional?',
    'Como cadastrar um novo barbeiro?',
  ],
  ausencias: [
    'Como bloquear uma tarde inteira?',
    'Como cadastrar férias de um barbeiro?',
    'O cliente ainda vê o horário bloqueado?',
  ],
  clientes: [
    'Como os clientes entram na base?',
    'Como buscar um cliente pelo celular?',
    'Onde vejo o histórico de visitas?',
  ],
  financeiro: [
    'Como estornar uma conta a pagar?',
    'Como exportar um relatório CSV?',
    'Como funcionam os saldos bancários?',
  ],
  whatsapp: [
    'Como funcionam os lembretes do WhatsApp?',
    'Como personalizar a mensagem de confirmação?',
    'Como acompanhar o histórico de envios?',
  ],
  empresas: [
    'Como liberar um novo usuário Gmail?',
    'Qual a diferença entre Principal e Secundário?',
    'Como copiar o link exclusivo da empresa?',
  ],
  configuracoes: [
    'Como criar a paleta de cores pela logomarca?',
    'Como alternar entre modo claro e escuro?',
    'Onde mudo o nome e endereço da barbearia?',
  ],
};

function renderInlineBold(line: string): React.ReactNode[] {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function SafeMarkdownMessage({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 break-words">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;
        const bulletMatch = /^[-*•]\s+(.*)$/.exec(line);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span
                className="w-1.5 h-1.5 rounded-full mt-2 shrink-0"
                style={{ background: 'var(--brand-primary)' }}
              />
              <span>{renderInlineBold(bulletMatch[1])}</span>
            </div>
          );
        }
        const orderedMatch = /^(\d+)[.)]\s+(.*)$/.exec(line);
        if (orderedMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="font-bold brand-text shrink-0">{orderedMatch[1]}.</span>
              <span>{renderInlineBold(orderedMatch[2])}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineBold(line)}</p>;
      })}
    </div>
  );
}

function getAssistantEndpoint(): string {
  const configured = String(import.meta.env.VITE_ASSISTANT_API_URL || '').trim();
  if (configured) {
    const firstCandidate = configured.split(/[\s\])]+/)[0];
    try {
      const parsed = new URL(firstCandidate);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        const clean = `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
        if (clean.endsWith('/api/assistant/chat')) return clean;
        return `${clean}/api/assistant/chat`;
      }
    } catch {
      // fall through to same-origin default
    }
  }
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}api/assistant/chat`;
}

export function GeminiHelpAssistant({ activeTab, shopName }: GeminiHelpAssistantProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (open) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      const timer = setTimeout(() => inputRef.current?.focus(), 80);
      return () => clearTimeout(timer);
    }
  }, [open, messages, loading]);

  const sendQuestion = async (rawText: string) => {
    const cleanText = rawText.trim();
    if (!cleanText || loading) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: cleanText,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setErrorMsg('');
    setLoading(true);

    try {
      const response = await fetch(getAssistantEndpoint(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.slice(-12).map((m) => ({
            role: m.role,
            text: m.text,
          })),
          context: {
            activeTab,
            shopName: shopName || '',
          },
        }),
      });

      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        reply?: string;
        error?: string;
      } | null;

      if (!response.ok || !data?.ok || !data.reply) {
        if (response.status === 404 || response.status === 405) {
          setErrorMsg(
            'O servidor do Assistente FTR IA não está ativo nesta hospedagem. Hospedagens estáticas (como GitHub Pages) não executam a rota da IA — publique com servidor Node/Docker e a variável GEMINI_API_KEY configurada.'
          );
          return;
        }
        setErrorMsg(
          data?.error || 'Não foi possível obter resposta do Assistente FTR IA agora. Tente novamente.'
        );
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          role: 'assistant',
          text: data.reply as string,
        },
      ]);
    } catch {
      setErrorMsg('Falha de conexão com o servidor. Verifique sua internet e tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendQuestion(input);
    }
  };

  const currentPrompts = QUICK_PROMPTS[activeTab] || QUICK_PROMPTS.dashboard;
  const tabLabel = TAB_LABELS[activeTab] || 'Dashboard';

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 flex flex-col items-end gap-3 pointer-events-none">
      {open && (
        <div
          id="gemini-help-assistant-panel"
          role="dialog"
          aria-label="Assistente FTR IA para dúvidas"
          className="pointer-events-auto card-surface rounded-3xl w-[calc(100vw-2rem)] sm:w-[390px] h-[min(540px,calc(100vh-6.5rem))] shadow-2xl border brand-border bg-white/95 dark:bg-[#13151A]/95 backdrop-blur-xl flex flex-col overflow-hidden fade-in"
        >
          {/* Cabeçalho */}
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl gold-gradient flex items-center justify-center shadow-md shrink-0">
                <i className="fa-solid fa-wand-magic-sparkles text-sm" />
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-sm text-slate-900 dark:text-white leading-tight truncate">
                  Assistente FTR IA
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-gray-400 truncate">
                  Dúvidas sobre: <span className="brand-text font-semibold">{tabLabel}</span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  title="Nova conversa"
                  onClick={() => {
                    setMessages([]);
                    setErrorMsg('');
                  }}
                  className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white transition flex items-center justify-center cursor-pointer"
                >
                  <i className="fa-solid fa-rotate-left text-xs" />
                </button>
              )}
              <button
                type="button"
                title="Fechar assistente"
                onClick={() => setOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white transition flex items-center justify-center cursor-pointer"
              >
                <i className="fa-solid fa-xmark text-sm" />
              </button>
            </div>
          </div>

          {/* Área de mensagens */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
            {messages.length === 0 ? (
              <div className="space-y-4">
                <div className="rounded-2xl app-inset brand-border p-3.5 text-xs text-slate-700 dark:text-gray-200 leading-relaxed space-y-1">
                  <p className="font-bold text-slate-900 dark:text-white">
                    Olá! Como posso ajudar você hoje?
                  </p>
                  <p className="text-slate-500 dark:text-gray-400">
                    Tire qualquer dúvida sobre agenda, encaixes, serviços, equipe, financeiro, configurações ou portal do cliente.
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-gray-500 px-1">
                    Sugestões rápidas
                  </p>
                  <div className="flex flex-col gap-1.5">
                    {currentPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        disabled={loading}
                        onClick={() => void sendQuestion(prompt)}
                        className="text-left px-3.5 py-2.5 rounded-xl bg-slate-100/80 hover:bg-slate-200/80 dark:bg-white/5 dark:hover:bg-white/10 border border-slate-200/80 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-gray-200 transition flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span>{prompt}</span>
                        <i className="fa-solid fa-arrow-right text-[10px] brand-text shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed ${
                      msg.role === 'user'
                        ? 'gold-gradient font-medium shadow-sm rounded-br-md'
                        : 'app-inset border border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-gray-200 rounded-bl-md'
                    }`}
                  >
                    {msg.role === 'user' ? (
                      <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                    ) : (
                      <SafeMarkdownMessage text={msg.text} />
                    )}
                  </div>
                </div>
              ))
            )}

            {loading && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-bl-md app-inset border border-slate-200/80 dark:border-white/10 px-4 py-3 text-xs text-slate-500 dark:text-gray-400 flex items-center gap-2">
                  <i className="fa-solid fa-spinner fa-spin brand-text" />
                  <span>Pensando...</span>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-400 flex items-start gap-2">
                <i className="fa-solid fa-circle-exclamation mt-0.5 shrink-0" />
                <span className="break-words">{errorMsg}</span>
              </div>
            )}

            <div ref={listEndRef} />
          </div>

          {/* Campo de envio */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion(input);
            }}
            className="p-3 border-t border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-black/20 shrink-0"
          >
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                rows={1}
                maxLength={1500}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Digite sua dúvida..."
                className="flex-1 resize-none max-h-24 app-inset rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-white brand-focus"
              />
              <button
                id="btn-send-gemini-help"
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Enviar pergunta"
                className="w-10 h-10 rounded-xl gold-gradient flex items-center justify-center shadow-md hover:brightness-110 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
              >
                <i className="fa-solid fa-paper-plane text-xs" />
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Botão flutuante */}
      <button
        id="btn-toggle-gemini-assistant"
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={open ? 'Fechar Assistente FTR IA' : 'Abrir Assistente FTR IA para dúvidas'}
        className="pointer-events-auto h-12 px-4 sm:px-5 rounded-full gold-gradient font-bold text-xs sm:text-sm shadow-xl hover:brightness-110 active:scale-95 transition flex items-center gap-2 cursor-pointer"
      >
        <i className={`fa-solid ${open ? 'fa-xmark' : 'fa-wand-magic-sparkles'}`} />
        <span className="hidden sm:inline">{open ? 'Fechar IA' : 'Tirar Dúvidas'}</span>
      </button>
    </div>
  );
}
