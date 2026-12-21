import React, { useEffect, useState } from 'react';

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
      className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="card-surface rounded-2xl max-w-md w-full p-6 sm:p-7 shadow-2xl brand-border fade-in space-y-5 max-h-[94vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl gold-gradient flex items-center justify-center font-bold">
              <i className="fa-solid fa-crown" />
            </div>
            <div>
              <h3 className="font-bold text-lg text-slate-900 dark:text-white">Área do Barbeiro</h3>
              <p className="text-xs text-slate-500 dark:text-gray-400">Acesso exclusivo do proprietário</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar login"
            className="text-slate-400 hover:text-slate-700 dark:text-gray-400 dark:hover:text-white p-1.5 cursor-pointer"
          >
            <i className="fa-solid fa-xmark text-lg" />
          </button>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={googleLoading}
            onClick={handleGoogleClick}
            className="w-full py-3.5 px-4 rounded-xl gold-gradient font-bold text-sm hover:brightness-110 transition flex items-center justify-center gap-2.5 shadow-lg cursor-pointer disabled:opacity-60"
          >
            <i className={googleLoading ? 'fa-solid fa-spinner fa-spin' : 'fa-brands fa-google'} />
            <span>
              {googleLoading ? 'Conectando...' : 'Entrar com Google (Nuvem)'}
            </span>
          </button>
          <p className="text-[11px] text-center text-slate-500 dark:text-gray-400">
            Você poderá escolher qualquer conta Google na janela de autenticação.
          </p>
          {googleError && (
            <p className="text-xs text-red-600 dark:text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg p-2.5 break-words leading-relaxed">
              {googleError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

