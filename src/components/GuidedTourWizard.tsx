import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ConfirmationResult, RecaptchaVerifier } from 'firebase/auth';
import { AdminTab } from '../types/barber';
import { formatPhoneInput, normalizePhoneDigits } from '../data/defaultState';
import {
  confirmPhoneVerificationCode,
  isFirebasePhoneMatched,
  mapPhoneAuthError,
  sendPhoneVerificationSms,
} from '../firebase';

export function getEmailOnboardingStorageKey(email?: string | null): string {
  const clean = String(email || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._%+-@]/g, '_');
  return `barberapp_onboarding_email_v1_${clean || 'default'}`;
}

export interface TourFieldStep {
  tab: AdminTab;
  navSelector: string;
  actionSelector?: string;
  actionLabel: string;
  title: string;
  subtitle: string;
  description: string;
  fields: { label: string; tip: string }[];
}

export const BARBERAPP_FIELD_TOUR_STEPS: TourFieldStep[] = [
  {
    tab: 'dashboard',
    navSelector: '[data-tab="dashboard"]',
    actionLabel: 'Menu Dashboard',
    title: '1. Painel Geral (Dashboard)',
    subtitle: 'Visão rápida do dia e do mês',
    description:
      'Aqui você acompanha em tempo real quantos clientes estão agendados para hoje, o faturamento do dia e o resumo de comissões da equipe.',
    fields: [
      { label: 'Agendamentos Hoje', tip: 'Total de atendimentos previstos para a data atual.' },
      { label: 'Faturamento Hoje', tip: 'Soma automática dos serviços concluídos e recebidos.' },
    ],
  },
  {
    tab: 'meu-dia',
    navSelector: '[data-tab="meu-dia"]',
    actionLabel: 'Menu Meu Dia',
    title: '2. Meu Dia Operacional',
    subtitle: 'Controle rápido da cadeira em 1 clique',
    description:
      'Tela prática para o dia a dia: confirme a chegada do cliente, inicie o atendimento, finalize o pagamento ou registre falta sem perder tempo.',
    fields: [
      { label: 'Botões de Ação Rápida', tip: 'Cliente Chegou → Iniciar → Concluir e Receber.' },
    ],
  },
  {
    tab: 'agenda',
    navSelector: '[data-tab="agenda"]',
    actionSelector: '#btn-admin-new-booking',
    actionLabel: 'Botão + Novo Encaixe',
    title: '3. Agenda & + Novo Encaixe',
    subtitle: 'Colunas por barbeiro e proteção contra conflitos',
    description:
      'Veja todos os horários organizados em colunas por profissional ou na visão Semanal. Use o botão piscando em destaque para lançar um novo encaixe manual.',
    fields: [
      { label: 'Botão + Novo Encaixe', tip: 'Cria agendamentos e sugere horários livres compatíveis.' },
      { label: 'Diária · Semanal · Lista', tip: 'Alterne a visualização e filtre por profissional.' },
    ],
  },
  {
    tab: 'servicos',
    navSelector: '[data-tab="servicos"]',
    actionSelector: '#btn-tour-new-service',
    actionLabel: 'Botão + Novo Serviço',
    title: '4. Catálogo de Serviços & Duração',
    subtitle: 'A agenda calcula os horários pelos minutos do corte',
    description:
      'Clique no botão em destaque para cadastrar cortes e combos. A duração em minutos bloqueia automaticamente os horários certos para seus clientes.',
    fields: [
      { label: 'Nome e Valor (R$)', tip: 'Exibe o catálogo e o preço na tela de agendamento.' },
      { label: 'Duração (minutos)', tip: 'Impede que um serviço atropele o horário seguinte.' },
    ],
  },
  {
    tab: 'equipe',
    navSelector: '[data-tab="equipe"]',
    actionSelector: '#btn-tour-new-barber',
    actionLabel: 'Botão + Novo Barbeiro',
    title: '5. Equipe & Jornadas',
    subtitle: 'Cadastro simples de barbeiros e expediente',
    description:
      'Adicione cada profissional com Nome, Especialidade, Comissão, Celular e E-mail, e ajuste os dias e horários individuais clicando em Jornada.',
    fields: [
      { label: 'Dados Essenciais', tip: 'Nome, Especialidade, Comissão (%), Celular e E-mail.' },
      { label: 'Botão Jornada', tip: 'Define horários de abertura, almoço e folgas da semana.' },
    ],
  },
  {
    tab: 'ausencias',
    navSelector: '[data-tab="ausencias"]',
    actionSelector: '#btn-tour-new-absence',
    actionLabel: 'Botão + Cadastrar Ausência',
    title: '6. Ausências, Folgas e Férias',
    subtitle: 'Bloqueio automático na agenda online',
    description:
      'Vai viajar ou precisar fechar por algumas horas? Cadastre aqui e os horários indisponíveis desaparecem na hora para os clientes.',
    fields: [
      { label: 'Período ou Faixa de Horário', tip: 'Dia inteiro, Manhã, Tarde, Noite ou horário livre.' },
      { label: 'Motivo da Ausência', tip: 'Mantém o registro organizado para sua gestão.' },
    ],
  },
  {
    tab: 'clientes',
    navSelector: '[data-tab="clientes"]',
    actionSelector: '#btn-tour-new-client',
    actionLabel: 'Botão + Novo Cliente',
    title: '7. Base de Clientes',
    subtitle: 'Histórico automático pelo número de celular',
    description:
      'Todo cliente que agenda entra automaticamente nesta base com telefone, quantidade de visitas e última data atendida.',
    fields: [
      { label: 'Busca Rápida', tip: 'Encontre qualquer cliente por nome ou WhatsApp.' },
    ],
  },
  {
    tab: 'financeiro',
    navSelector: '[data-tab="financeiro"]',
    actionLabel: 'Menu Financeiro',
    title: '8. Financeiro, Comissões & Relatórios',
    subtitle: 'Controle completo de entradas, saídas e contas',
    description:
      'Acompanhe faturamento, ticket médio, comissões dos barbeiros, contas a pagar (com opção de Estorno), saldos bancários e exportação em CSV.',
    fields: [
      { label: 'Filtros e Relatórios CSV', tip: 'Exporte fechamentos por período, pagamento ou profissional.' },
      { label: 'Contas a Pagar & Estorno', tip: 'Dê baixa escolhendo o banco e estorne se precisar.' },
    ],
  },
  {
    tab: 'empresas',
    navSelector: '[data-tab="empresas"]',
    actionLabel: 'Menu Empresas & Acessos',
    title: '9. Empresas & Acessos',
    subtitle: 'Bancos isolados e liberação por Gmail',
    description:
      'Gerencie ambientes separados na nuvem, copie o link exclusivo da barbearia e libere os e-mails Google que podem acessar o painel.',
    fields: [
      { label: 'Usuários Gmail por Empresa', tip: 'Controle simples de quem acessa sua gestão.' },
    ],
  },
  {
    tab: 'configuracoes',
    navSelector: '[data-tab="configuracoes"]',
    actionLabel: 'Menu Configurações',
    title: '10. Configurações da Sua Barbearia',
    subtitle: 'Defina o nome da sua empresa quando estiver pronto!',
    description:
      'Assim que escolher o nome oficial da sua barbearia, venha aqui para atualizar Nome, Logomarca, Endereço e Horários de funcionamento.',
    fields: [
      { label: 'Nome & Marca da Empresa', tip: 'Aparece instantaneamente na página dos seus clientes.' },
    ],
  },
];

interface BarberAppOnboardingModalProps {
  isOpen: boolean;
  userEmail?: string | null;
  defaultShopName?: string | null;
  defaultOwnerName?: string | null;
  defaultPhone?: string | null;
  defaultPhoneVerified?: boolean;
  onCompleteRegistration: (data: {
    shopName: string;
    ownerName: string;
    phone: string;
    phoneVerified: boolean;
  }) => Promise<void> | void;
  onSkipAll: () => void;
  onStartSpotlightTour: () => void;
}

const RECAPTCHA_CONTAINER_ID = 'onb-recaptcha-container';
const SMS_RESEND_COOLDOWN_SEC = 45;

export function BarberAppOnboardingModal({
  isOpen,
  userEmail,
  defaultShopName,
  defaultOwnerName,
  defaultPhone,
  defaultPhoneVerified = false,
  onCompleteRegistration,
  onSkipAll,
  onStartSpotlightTour,
}: BarberAppOnboardingModalProps) {
  // 1: Cadastro Inicial (Nome da barbearia + Proprietário + Telefone/SMS) | 2: Boas-vindas ao BarberApp
  const [step, setStep] = useState<1 | 2>(1);
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [smsSent, setSmsSent] = useState(false);
  const [smsCode, setSmsCode] = useState('');
  const [sendingSms, setSendingSms] = useState(false);
  const [verifyingSms, setVerifyingSms] = useState(false);
  const [smsCooldown, setSmsCooldown] = useState(0);
  const [smsNotice, setSmsNotice] = useState<{
    tone: 'info' | 'warning' | 'error' | 'success';
    text: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const confirmationResultRef = useRef<ConfirmationResult | null>(null);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);
  const prevIsOpenRef = useRef<boolean>(false);

  const clearRecaptcha = useCallback(() => {
    if (recaptchaVerifierRef.current) {
      try {
        recaptchaVerifierRef.current.clear();
      } catch {
        // ignore cleanup errors
      }
      recaptchaVerifierRef.current = null;
    }
    const el = typeof document !== 'undefined' ? document.getElementById(RECAPTCHA_CONTAINER_ID) : null;
    if (el) {
      el.innerHTML = '';
    }
  }, []);

  useEffect(() => {
    const wasOpen = prevIsOpenRef.current;
    prevIsOpenRef.current = isOpen;

    if (isOpen && !wasOpen) {
      const initialPhone = defaultPhone ? formatPhoneInput(defaultPhone) : '';
      const alreadyMatched =
        Boolean(defaultPhoneVerified && normalizePhoneDigits(initialPhone).length >= 10) ||
        isFirebasePhoneMatched(initialPhone);
      setStep(1);
      setShopName(defaultShopName || '');
      setOwnerName(defaultOwnerName || '');
      setPhone(initialPhone);
      setPhoneVerified(alreadyMatched);
      setSmsSent(false);
      setSmsCode('');
      setSendingSms(false);
      setVerifyingSms(false);
      setSmsCooldown(0);
      setSmsNotice(null);
      setErrorMsg('');
      setSaving(false);
      confirmationResultRef.current = null;
    } else if (!isOpen && wasOpen) {
      clearRecaptcha();
      confirmationResultRef.current = null;
    }
  }, [isOpen, defaultShopName, defaultOwnerName, defaultPhone, defaultPhoneVerified, clearRecaptcha]);

  useEffect(() => {
    return () => {
      clearRecaptcha();
    };
  }, [clearRecaptcha]);

  useEffect(() => {
    if (smsCooldown <= 0) return;
    const timer = setInterval(() => {
      setSmsCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [smsCooldown]);

  if (!isOpen) return null;

  const firstName = ownerName.trim().split(/\s+/)[0] || '';
  const cleanPhoneDigits = normalizePhoneDigits(phone);
  const canSendSms = cleanPhoneDigits.length >= 10 && !sendingSms && !phoneVerified && smsCooldown === 0;

  const handlePhoneChange = (raw: string) => {
    const formatted = formatPhoneInput(raw);
    const nextDigits = normalizePhoneDigits(formatted);
    setPhone(formatted);
    if (errorMsg) setErrorMsg('');
    if (nextDigits !== cleanPhoneDigits) {
      setSmsSent(false);
      setSmsCode('');
      setSmsNotice(null);
      confirmationResultRef.current = null;
      setPhoneVerified(isFirebasePhoneMatched(formatted));
      clearRecaptcha();
    }
  };

  const handleSendSms = async () => {
    if (cleanPhoneDigits.length < 10) {
      setErrorMsg('Informe um telefone válido com DDD antes de enviar o SMS.');
      return;
    }
    if (isFirebasePhoneMatched(phone)) {
      setPhoneVerified(true);
      setSmsSent(false);
      setSmsNotice({ tone: 'success', text: 'Este telefone já está verificado na sua conta Google!' });
      return;
    }

    setErrorMsg('');
    setSmsNotice(null);
    setSendingSms(true);
    clearRecaptcha();
    try {
      const { confirmationResult, verifier } = await sendPhoneVerificationSms(
        phone,
        RECAPTCHA_CONTAINER_ID
      );
      confirmationResultRef.current = confirmationResult;
      recaptchaVerifierRef.current = verifier;
      setSmsSent(true);
      setSmsCode('');
      setSmsCooldown(SMS_RESEND_COOLDOWN_SEC);
      setSmsNotice({
        tone: 'info',
        text: `Enviamos um SMS com código de 6 dígitos para ${formatPhoneInput(phone)}. Digite o código abaixo para confirmar.`,
      });
    } catch (error) {
      const mapped = mapPhoneAuthError(error);
      clearRecaptcha();
      setSmsSent(false);
      setSmsNotice({
        tone: mapped.providerNotReady ? 'warning' : 'error',
        text: mapped.message,
      });
    } finally {
      setSendingSms(false);
    }
  };

  const handleConfirmSmsCode = async (): Promise<boolean> => {
    const digits = smsCode.replace(/\D/g, '');
    if (digits.length !== 6) {
      setSmsNotice({
        tone: 'error',
        text: 'Digite os 6 dígitos enviados por SMS.',
      });
      return false;
    }
    if (!confirmationResultRef.current) {
      setSmsNotice({
        tone: 'error',
        text: 'Solicite o envio do SMS antes de confirmar o código.',
      });
      return false;
    }

    setVerifyingSms(true);
    setErrorMsg('');
    try {
      await confirmPhoneVerificationCode(confirmationResultRef.current, digits);
      setPhoneVerified(true);
      setSmsSent(false);
      setSmsCode('');
      clearRecaptcha();
      setSmsNotice({
        tone: 'success',
        text: 'Telefone verificado por SMS com sucesso!',
      });
      return true;
    } catch (error) {
      const mapped = mapPhoneAuthError(error);
      setSmsNotice({
        tone: 'error',
        text: mapped.message,
      });
      return false;
    } finally {
      setVerifyingSms(false);
    }
  };

  const handleSubmitStep1 = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanShopName = shopName.trim();
    const cleanOwnerName = ownerName.trim();

    if (cleanShopName.length < 2) {
      setErrorMsg('Por favor, informe o nome da barbearia.');
      return;
    }
    if (cleanOwnerName.length < 2) {
      setErrorMsg('Por favor, informe o nome do proprietário.');
      return;
    }
    if (cleanPhoneDigits.length < 10) {
      setErrorMsg('Por favor, informe um telefone válido com DDD.');
      return;
    }

    let finalVerified = phoneVerified || isFirebasePhoneMatched(phone);
    if (!finalVerified && smsSent && smsCode.replace(/\D/g, '').length === 6) {
      const ok = await handleConfirmSmsCode();
      if (!ok) return;
      finalVerified = true;
    }

    setErrorMsg('');
    setSaving(true);
    try {
      await onCompleteRegistration({
        shopName: cleanShopName,
        ownerName: cleanOwnerName,
        phone: formatPhoneInput(phone),
        phoneVerified: finalVerified,
      });
      clearRecaptcha();
      setStep(2);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      id="modal-barberapp-onboarding"
      className="fixed inset-0 z-[75] bg-slate-900/65 dark:bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="card-surface rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl brand-border fade-in space-y-5 relative overflow-hidden my-auto">
        {/* Glow decorativo */}
        <div
          className="pointer-events-none absolute -top-24 -right-24 w-48 h-48 rounded-full blur-3xl opacity-25"
          style={{ background: 'var(--brand-primary)' }}
        />

        {/* Container invisível do reCAPTCHA do Firebase Phone Auth */}
        <div id={RECAPTCHA_CONTAINER_ID} className="hidden" />

        {/* Cabeçalho */}
        <div className="flex items-center justify-between gap-3 relative">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl gold-gradient flex items-center justify-center font-bold shadow-md shrink-0">
              <i className="fa-solid fa-scissors" />
            </div>
            <div>
              <span className="text-[11px] uppercase tracking-wider font-bold brand-text block">
                BarberApp · Primeiro Acesso ({step}/2)
              </span>
              <p className="text-xs text-slate-500 dark:text-gray-400">
                {step === 1 ? 'Dados da sua barbearia' : 'Tudo pronto para começar'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSkipAll}
            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-xs font-semibold text-slate-700 hover:text-slate-900 dark:text-gray-300 dark:hover:text-white transition cursor-pointer"
          >
            Pular
          </button>
        </div>

        {/* Barra de Progresso */}
        <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
          <div
            className="h-full gold-gradient transition-all duration-300"
            style={{ width: step === 1 ? '50%' : '100%' }}
          />
        </div>

        {/* ETAPA 1: NOME DA BARBEARIA + PROPRIETÁRIO + TELEFONE COM VERIFICAÇÃO SMS */}
        {step === 1 && (
          <form onSubmit={(e) => void handleSubmitStep1(e)} className="space-y-4 fade-in">
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                Que bom ter você por aqui!
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-gray-400 mt-1">
                Preencha os dados da sua barbearia para personalizar o <strong className="brand-text">BarberApp</strong> e confirme seu telefone por SMS.
              </p>
            </div>

            {userEmail && (
              <div className="px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center gap-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                <i className="fa-brands fa-google text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="truncate">
                  E-mail conectado: <strong className="text-slate-900 dark:text-white">{userEmail}</strong>
                </span>
              </div>
            )}

            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="onb-shop-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-gray-300 mb-1.5"
                >
                  Nome da barbearia *
                </label>
                <input
                  id="onb-shop-name"
                  type="text"
                  required
                  autoFocus
                  maxLength={120}
                  value={shopName}
                  onChange={(e) => {
                    setShopName(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="Ex.: Barbearia do João"
                  className="w-full app-inset rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white brand-focus"
                />
              </div>

              <div>
                <label
                  htmlFor="onb-owner-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-gray-300 mb-1.5"
                >
                  Nome do proprietário *
                </label>
                <input
                  id="onb-owner-name"
                  type="text"
                  required
                  maxLength={120}
                  value={ownerName}
                  onChange={(e) => {
                    setOwnerName(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="Digite o nome completo"
                  className="w-full app-inset rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white brand-focus"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="onb-owner-phone"
                    className="block text-xs font-semibold text-slate-700 dark:text-gray-300"
                  >
                    Telefone *
                  </label>
                  {phoneVerified && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                      <i className="fa-solid fa-circle-check" /> Verificado por SMS
                    </span>
                  )}
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="onb-owner-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => handlePhoneChange(e.target.value)}
                    placeholder="(38) 99999-9999"
                    className="flex-1 app-inset rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white brand-focus"
                  />
                  {!phoneVerified && (
                    <button
                      id="btn-send-sms-code"
                      type="button"
                      disabled={!canSendSms}
                      onClick={() => void handleSendSms()}
                      className="sm:w-36 px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white/10 dark:hover:bg-white/20 text-white text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                    >
                      <i className={`fa-solid ${sendingSms ? 'fa-spinner fa-spin' : 'fa-comment-sms'}`} />
                      <span>
                        {sendingSms
                          ? 'Enviando...'
                          : smsCooldown > 0
                            ? `Aguarde ${smsCooldown}s`
                            : smsSent
                              ? 'Reenviar SMS'
                              : 'Enviar SMS'}
                      </span>
                    </button>
                  )}
                </div>
                {!phoneVerified && !smsSent && !smsNotice && (
                  <p className="text-[11px] text-slate-500 dark:text-gray-400 mt-1.5">
                    Clique em <strong className="text-slate-700 dark:text-gray-200">Enviar SMS</strong> para receber um código verificador de 6 dígitos no celular.
                  </p>
                )}
              </div>

              {smsSent && !phoneVerified && (
                <div className="rounded-2xl app-inset brand-border p-4 space-y-3 fade-in">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="onb-sms-code"
                      className="text-xs font-bold text-slate-800 dark:text-white flex items-center gap-1.5"
                    >
                      <i className="fa-solid fa-shield-halved brand-text" />
                      Código verificador (6 dígitos)
                    </label>
                    <button
                      type="button"
                      disabled={smsCooldown > 0 || sendingSms}
                      onClick={() => void handleSendSms()}
                      className="text-[11px] font-semibold brand-text hover:underline disabled:opacity-50 disabled:no-underline cursor-pointer"
                    >
                      {smsCooldown > 0 ? `Reenviar em ${smsCooldown}s` : 'Reenviar código'}
                    </button>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      id="onb-sms-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={smsCode}
                      onChange={(e) => {
                        setSmsCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                        if (errorMsg) setErrorMsg('');
                      }}
                      placeholder="000000"
                      className="flex-1 bg-white dark:bg-black/40 border border-slate-300 dark:border-white/15 rounded-xl px-4 py-2.5 text-center font-mono text-lg font-bold tracking-[0.4em] text-slate-900 dark:text-white brand-focus"
                    />
                    <button
                      id="btn-confirm-sms-code"
                      type="button"
                      disabled={verifyingSms || smsCode.length !== 6}
                      onClick={() => void handleConfirmSmsCode()}
                      className="sm:w-36 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                    >
                      <i className={`fa-solid ${verifyingSms ? 'fa-spinner fa-spin' : 'fa-check'}`} />
                      <span>{verifyingSms ? 'Validando...' : 'Confirmar'}</span>
                    </button>
                  </div>
                </div>
              )}

              {smsNotice && (
                <div
                  className={`text-xs rounded-xl px-3.5 py-2.5 border leading-relaxed flex items-start gap-2 ${
                    smsNotice.tone === 'success'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : smsNotice.tone === 'warning'
                        ? 'bg-amber-500/10 border-amber-500/35 text-amber-800 dark:text-amber-200'
                        : smsNotice.tone === 'error'
                          ? 'bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-400'
                          : 'bg-sky-500/10 border-sky-500/30 text-sky-800 dark:text-sky-200'
                  }`}
                >
                  <i
                    className={`fa-solid mt-0.5 shrink-0 ${
                      smsNotice.tone === 'success'
                        ? 'fa-circle-check'
                        : smsNotice.tone === 'warning'
                          ? 'fa-triangle-exclamation'
                          : smsNotice.tone === 'error'
                            ? 'fa-circle-exclamation'
                            : 'fa-circle-info'
                    }`}
                  />
                  <span className="break-words">{smsNotice.text}</span>
                </div>
              )}
            </div>

            {errorMsg && (
              <p className="text-xs text-red-600 dark:text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl px-3.5 py-2.5">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={saving || verifyingSms}
              className="w-full py-3.5 px-6 rounded-xl gold-gradient font-bold text-sm shadow-lg hover:brightness-110 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <span>{saving ? 'Salvando...' : 'Continuar para Boas-Vindas'}</span>
              <i className="fa-solid fa-arrow-right" />
            </button>
          </form>
        )}

        {/* ETAPA 2: BOAS-VINDAS CALOROSA AO BARBERAPP */}
        {step === 2 && (
          <div className="space-y-5 fade-in text-center">
            <div className="relative mx-auto w-16 h-16">
              <span
                className="absolute inset-0 rounded-2xl opacity-30 animate-ping"
                style={{ background: 'var(--brand-primary)' }}
              />
              <div className="relative w-16 h-16 rounded-2xl gold-gradient flex items-center justify-center text-2xl shadow-lg">
                <i className="fa-solid fa-heart" />
              </div>
            </div>

            <div className="space-y-2.5">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                <i className="fa-solid fa-check" /> Cadastro concluído!
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white leading-tight">
                Bem-vindo ao <span className="brand-text">BarberApp</span>
                {firstName ? `, ${firstName}` : ''}!
              </h2>
            </div>

            <div className="rounded-2xl app-inset brand-border p-5 text-xs sm:text-sm text-slate-700 dark:text-gray-200 leading-relaxed space-y-2.5 text-left">
              <p>
                Obrigado de coração por escolher o <strong className="brand-text">BarberApp</strong> para cuidar da{' '}
                <strong className="text-slate-900 dark:text-white">{shopName.trim() || 'sua barbearia'}</strong>!
                Cada corte transforma o dia dos seus clientes, e este sistema nasceu para organizar sua agenda e financeiro com leveza, clareza e praticidade.
              </p>
              <p className="text-emerald-700 dark:text-emerald-300 font-medium">
                {phoneVerified
                  ? 'Seu telefone foi verificado por SMS com sucesso. '
                  : ''}
                Você pode personalizar logomarca, cores, endereço e horários quando quiser em <strong>Configurações</strong>. Agora vamos dar um passeio rápido piscando nos botões principais!
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <button
                type="button"
                onClick={onSkipAll}
                className="sm:w-40 py-3 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-700 dark:text-gray-200 text-xs sm:text-sm font-semibold transition cursor-pointer"
              >
                Ir para o Painel
              </button>
              <button
                type="button"
                onClick={onStartSpotlightTour}
                className="flex-1 py-3 px-5 rounded-xl gold-gradient font-bold text-sm shadow-lg hover:brightness-110 transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <i className="fa-solid fa-wand-magic-sparkles" /> Iniciar Tour Pelas Páginas
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface BarberAppFieldTourOverlayProps {
  isOpen: boolean;
  stepIndex: number;
  steps: TourFieldStep[];
  onPrev: () => void;
  onNext: () => void;
  onFinish: () => void;
}

interface MeasuredRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

function measureElementRect(selector?: string): MeasuredRect | null {
  if (!selector || typeof document === 'undefined') return null;
  const el = document.querySelector(selector) as HTMLElement | null;
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return null;
  return { top: r.top, left: r.left, width: r.width, height: r.height };
}

export function BarberAppFieldTourOverlay({
  isOpen,
  stepIndex,
  steps,
  onPrev,
  onNext,
  onFinish,
}: BarberAppFieldTourOverlayProps) {
  const [primaryRect, setPrimaryRect] = useState<MeasuredRect | null>(null);
  const [navRect, setNavRect] = useState<MeasuredRect | null>(null);

  const safeIdx = Math.min(Math.max(stepIndex, 0), Math.max(steps.length - 1, 0));
  const current = steps[safeIdx];

  const updatePositions = useCallback(() => {
    if (!isOpen || !current) return;
    const actionR = measureElementRect(current.actionSelector);
    const navR = measureElementRect(current.navSelector);

    if (current.actionSelector && actionR) {
      setPrimaryRect(actionR);
      setNavRect(navR);
    } else {
      setPrimaryRect(navR);
      setNavRect(null);
    }
  }, [isOpen, current]);

  useEffect(() => {
    if (!isOpen || !current) return;

    const timer1 = setTimeout(() => {
      const targetEl =
        (current.actionSelector
          ? (document.querySelector(current.actionSelector) as HTMLElement | null)
          : null) || (document.querySelector(current.navSelector) as HTMLElement | null);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
      updatePositions();
    }, 90);

    const timer2 = setTimeout(updatePositions, 260);

    window.addEventListener('resize', updatePositions);
    window.addEventListener('scroll', updatePositions, true);
    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      window.removeEventListener('resize', updatePositions);
      window.removeEventListener('scroll', updatePositions, true);
    };
  }, [isOpen, current, safeIdx, updatePositions]);

  if (!isOpen || !current || steps.length === 0) return null;

  const isFirst = safeIdx === 0;
  const isLast = safeIdx >= steps.length - 1;
  const pad = 6;

  // Decide vertical placement so the centered card never covers the blinking button
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  let cardVerticalClass = 'items-center';
  if (primaryRect) {
    const centerBoxTop = vh * 0.25;
    const centerBoxBottom = vh * 0.75;
    const centerBoxLeft = Math.max(16, vw * 0.5 - 230);
    const centerBoxRight = Math.min(vw - 16, vw * 0.5 + 230);

    const overlapsVert =
      primaryRect.top < centerBoxBottom && primaryRect.top + primaryRect.height > centerBoxTop;
    const overlapsHoriz =
      primaryRect.left < centerBoxRight && primaryRect.left + primaryRect.width > centerBoxLeft;

    if (overlapsVert && overlapsHoriz) {
      cardVerticalClass =
        primaryRect.top + primaryRect.height / 2 < vh * 0.5
          ? 'items-end pb-6 sm:pb-10'
          : 'items-start pt-6 sm:pt-10';
    }
  }

  return (
    <>
      {/* Spotlight Backdrop with exact cutout over the highlighted button */}
      {primaryRect ? (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[68] pointer-events-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Top */}
          <div
            className="fixed left-0 right-0 top-0 bg-black/75 backdrop-blur-[2px] transition-all duration-300"
            style={{ height: Math.max(0, primaryRect.top - pad) }}
          />
          {/* Left */}
          <div
            className="fixed left-0 bg-black/75 backdrop-blur-[2px] transition-all duration-300"
            style={{
              top: Math.max(0, primaryRect.top - pad),
              height: primaryRect.height + pad * 2,
              width: Math.max(0, primaryRect.left - pad),
            }}
          />
          {/* Right */}
          <div
            className="fixed right-0 bg-black/75 backdrop-blur-[2px] transition-all duration-300"
            style={{
              top: Math.max(0, primaryRect.top - pad),
              height: primaryRect.height + pad * 2,
              left: primaryRect.left + primaryRect.width + pad,
            }}
          />
          {/* Bottom */}
          <div
            className="fixed left-0 right-0 bottom-0 bg-black/75 backdrop-blur-[2px] transition-all duration-300"
            style={{ top: primaryRect.top + primaryRect.height + pad }}
          />
        </div>
      ) : (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[68] bg-black/75 backdrop-blur-[2px] pointer-events-auto"
        />
      )}

      {/* Pulsing / Blinking Ring on the primary highlighted button */}
      {primaryRect && (
        <div
          aria-hidden="true"
          className="fixed z-[69] pointer-events-none transition-all duration-300"
          style={{
            top: primaryRect.top - pad,
            left: primaryRect.left - pad,
            width: primaryRect.width + pad * 2,
            height: primaryRect.height + pad * 2,
          }}
        >
          {/* Ping wave effect ("piscando em cima do botão") */}
          <span
            className="absolute -inset-1.5 rounded-2xl border-2 opacity-80 animate-ping"
            style={{ borderColor: 'var(--brand-primary)' }}
          />
          {/* Steady bright brand border */}
          <div
            className="w-full h-full rounded-2xl border-2"
            style={{
              borderColor: 'var(--brand-primary)',
              boxShadow: '0 0 28px var(--brand-glow)',
            }}
          />
          {/* Top-right pulsing beacon badge */}
          <span className="absolute -top-2.5 -right-2 flex h-5 w-5 items-center justify-center">
            <span
              className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-85"
              style={{ background: 'var(--brand-primary)' }}
            />
            <span
              className="relative inline-flex rounded-full h-3.5 w-3.5 border-2 border-black shadow"
              style={{ background: 'var(--brand-primary)' }}
            />
          </span>
        </div>
      )}

      {/* Secondary soft pulsing halo on the sidebar tab when the primary spotlight is an inner action button */}
      {navRect && (
        <div
          aria-hidden="true"
          className="fixed z-[69] pointer-events-none transition-all duration-300"
          style={{
            top: navRect.top - 3,
            left: navRect.left - 3,
            width: navRect.width + 6,
            height: navRect.height + 6,
          }}
        >
          <span
            className="absolute -inset-1 rounded-xl border opacity-70 animate-pulse"
            style={{ borderColor: 'var(--brand-primary)' }}
          />
          <div
            className="w-full h-full rounded-xl border"
            style={{
              borderColor: 'var(--brand-primary)',
              boxShadow: '0 0 16px var(--brand-glow)',
            }}
          />
        </div>
      )}

      {/* Centered Spotlight Tour Card */}
      <div
        id="barberapp-field-tour"
        className={`fixed inset-0 z-[70] flex ${cardVerticalClass} justify-center p-4 pointer-events-none`}
      >
        <div className="pointer-events-auto card-surface rounded-3xl max-w-md w-full p-6 shadow-2xl border-2 brand-border bg-white/95 dark:bg-[#13151A]/95 backdrop-blur-xl space-y-4 fade-in relative">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl gold-gradient flex items-center justify-center font-bold shrink-0 shadow-md">
                <i className="fa-solid fa-compass" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] uppercase tracking-wider font-bold brand-text block">
                  Tour Guiado · Passo {safeIdx + 1} de {steps.length}
                </span>
                <h4 className="font-bold text-slate-900 dark:text-white text-base leading-snug">{current.title}</h4>
              </div>
            </div>
            <button
              type="button"
              onClick={onFinish}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-[11px] font-semibold text-slate-700 hover:text-slate-900 dark:text-gray-300 dark:hover:text-white cursor-pointer shrink-0"
            >
              Pular Tour
            </button>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full brand-pill text-[11px] font-semibold">
            <span className="relative flex h-2.5 w-2.5">
              <span
                className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75"
                style={{ background: 'var(--brand-primary)' }}
              />
              <span
                className="relative inline-flex rounded-full h-2.5 w-2.5"
                style={{ background: 'var(--brand-primary)' }}
              />
            </span>
            <span>Piscando em destaque: {current.actionLabel}</span>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">{current.subtitle}</p>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-gray-300 leading-relaxed">{current.description}</p>
            <div className="space-y-1.5 pt-1">
              {current.fields.map((f) => (
                <div
                  key={f.label}
                  className="p-2.5 rounded-xl app-inset text-xs flex flex-col gap-0.5"
                >
                  <span className="font-bold brand-text">{f.label}</span>
                  <span className="text-slate-500 dark:text-gray-400 text-[11px]">{f.tip}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
            <button
              type="button"
              disabled={isFirst}
              onClick={onPrev}
              className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 disabled:opacity-40 text-xs font-semibold text-slate-800 dark:text-white cursor-pointer"
            >
              <i className="fa-solid fa-arrow-left mr-1" /> Anterior
            </button>
            <div className="flex items-center gap-1">
              {steps.map((st, idx) => (
                <span
                  key={st.tab}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === safeIdx ? 'w-4' : 'w-1.5 bg-slate-300 dark:bg-white/20'
                  }`}
                  style={idx === safeIdx ? { background: 'var(--brand-primary)' } : undefined}
                />
              ))}
            </div>
            {isLast ? (
              <button
                type="button"
                onClick={onFinish}
                className="px-4 py-2.5 rounded-xl gold-gradient font-bold text-xs cursor-pointer shadow-md"
              >
                Concluir Tour <i className="fa-solid fa-check ml-1" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onNext}
                className="px-4 py-2.5 rounded-xl gold-gradient font-bold text-xs cursor-pointer shadow-md"
              >
                Próximo <i className="fa-solid fa-arrow-right ml-1" />
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
