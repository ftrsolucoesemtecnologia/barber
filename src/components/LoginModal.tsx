import React, { useEffect, useState } from 'react';
import barberLoginHero from '../assets/images/barber_login_hero_1798390252045.jpg';

interface LoginModalProps {
  isOpen: boolean;
  adminUser?: string;
  adminPass?: string;
  onClose: () => void;
  onLoginSuccess?: (remember: boolean) => void;
  onProfileLogin?: (params: {
    role: 'proprietario';
    username: string;
    password: string;
    remember: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  onGoogleLogin: () => Promise<{ ok: boolean; error?: string }>;
}

export function LoginModal({ isOpen, onClose, onGoogleLogin }: LoginModalProps) {
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setGoogleError(null);
      setGoogleLoading(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !googleLoading) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, googleLoading, onClose]);

  if (!isOpen) return null;

  const handleGoogleClick = async () => {
    setGoogleError(null);
    setGoogleLoading(true);
    try {
      const res = await onGoogleLogin();
      if (!res.ok) {
        setGoogleError(res.error || 'Não foi possível entrar com sua conta Google.');
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div
      id="login-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="barber-login-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !googleLoading) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
    >
      <div className="relative w-full max-w-[960px] rounded-[24px] overflow-hidden shadow-2xl bg-white text-slate-900 grid grid-cols-1 md:grid-cols-2 md:min-h-[540px] max-h-[94vh] overflow-y-auto md:overflow-hidden fade-in">
        {/* Left Visual Brand Panel */}
        <div className="relative h-56 sm:h-64 md:h-auto md:min-h-[540px] w-full overflow-hidden bg-slate-900">
          <img
            src={barberLoginHero}
            alt="Fachada moderna da barbearia Barber"
            className="w-full h-full object-cover object-top select-none"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/45 via-45% to-transparent pointer-events-none" />

          <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7 md:p-8 flex flex-col items-start gap-2.5">
            <div className="inline-flex items-center gap-2 rounded-full bg-emerald-950/55 border border-emerald-400/45 backdrop-blur-md px-3.5 py-1.5 text-[11px] sm:text-xs font-medium text-emerald-100 shadow-sm">
              <svg
                className="w-3.5 h-3.5 text-emerald-300 shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
              </svg>
              <span>Sincronização em Tempo Real na Nuvem</span>
            </div>

            <div className="space-y-1">
              <h2 className="text-3xl sm:text-[34px] font-extrabold tracking-tight leading-tight drop-shadow-sm">
                <span className="text-white">Barber</span>{' '}
                <span className="text-emerald-400">Gestão</span>
              </h2>
              <p className="text-sm sm:text-[15px] text-slate-200 font-medium leading-snug drop-shadow-sm">
                Controle Inteligente de Agenda e Barbearia
              </p>
            </div>
          </div>
        </div>

        {/* Right Cloud Sign-In Panel */}
        <div className="relative bg-white text-slate-900 flex flex-col justify-center px-6 py-8 sm:px-10 sm:py-10 md:px-11 md:py-12">
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar login"
            className="absolute top-4 right-4 w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            <svg
              className="w-5 h-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>

          <div className="w-full max-w-sm mx-auto flex flex-col gap-6">
            {/* Header */}
            <div className="flex items-start gap-3.5 pr-6">
              <div className="w-12 h-12 rounded-xl overflow-hidden border border-slate-200 shadow-sm shrink-0 bg-slate-100">
                <img
                  src={barberLoginHero}
                  alt="Logo Barber"
                  className="w-full h-full object-cover object-[35%_22%] scale-[1.35]"
                />
              </div>
              <div className="min-w-0">
                <h3
                  id="barber-login-title"
                  className="text-[22px] font-bold tracking-tight text-slate-900 leading-tight"
                >
                  Acesso na Nuvem
                </h3>
                <p className="mt-1 text-sm text-slate-500 leading-snug">
                  Entre com sua conta Google para sincronizar todos os dispositivos da barbearia
                </p>
              </div>
            </div>

            {/* Info Card */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-5 space-y-2">
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm sm:text-[15px]">
                <svg
                  className="w-[18px] h-[18px] text-emerald-600 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
                <span>Agenda, Atendimentos e Financeiro na Nuvem</span>
              </div>
              <p className="text-[13px] text-slate-600 leading-relaxed">
                Ao entrar com a mesma conta Google em outros celulares, tablets ou computadores,
                toda a movimentação da agenda e do financeiro atualiza ao vivo.
              </p>
            </div>

            {/* Google Sign-In CTA */}
            <div className="space-y-3">
              <button
                type="button"
                disabled={googleLoading}
                onClick={handleGoogleClick}
                className="w-full py-4 px-6 rounded-xl bg-gradient-to-r from-[#0F62FE] to-[#059669] hover:from-[#0b53dc] hover:to-[#047857] text-white font-bold text-base shadow-[0_10px_24px_-6px_rgba(15,98,254,0.45)] transition-all duration-150 flex items-center justify-center gap-3 cursor-pointer disabled:opacity-65 disabled:cursor-not-allowed active:scale-[0.99]"
              >
                {googleLoading ? (
                  <svg
                    className="w-5 h-5 animate-spin text-white"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="3.5"
                    />
                    <path
                      className="opacity-95"
                      fill="currentColor"
                      d="M4 12a8 8 0 0 1 8-8v3.5A4.5 4.5 0 0 0 7.5 12H4Z"
                    />
                  </svg>
                ) : (
                  <span className="font-extrabold text-[18px] leading-none">G</span>
                )}
                <span>{googleLoading ? 'Conectando...' : 'Entrar com Google'}</span>
              </button>

              {googleError && (
                <p
                  role="alert"
                  className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3 break-words leading-relaxed"
                >
                  {googleError}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
