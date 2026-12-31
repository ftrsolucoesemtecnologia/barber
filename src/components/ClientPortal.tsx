import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  AppointmentItem,
  BarberItem,
  BookingDraft,
  ServiceItem,
} from '../types/barber';
import {
  BusyInterval,
  computeSlotStatuses,
  formatBRL,
  formatPhoneInput,
  generateTimeSlots,
  getEffectiveBarberHours,
  getTodayStr,
  normalizePhoneDigits,
  safeSession,
  safeStorage,
  sanitizeSafeExternalUrl,
  timeToMinutes,
} from '../data/defaultState';
import {
  BusySlotItem,
  ClientHistoryItem,
  isValidPhoneKey,
  subscribeClientPhoneHistory,
} from '../services/firestoreSync';
import { ThemeMode } from '../utils/logoPalette';

const CLIENT_PHONE_SESSION_KEY = 'fsena_client_phone_session';
const CLIENT_PHONE_SAVED_KEY = 'fsena_client_phone_saved';

interface ClientPortalProps {
  state: AppState;
  tenantId?: string;
  busySlots?: BusySlotItem[];
  themeMode?: ThemeMode;
  onToggleThemeMode?: () => void;
  onRequestBarberArea: () => void;
  onConfirmBooking: (params: {
    clientName: string;
    clientPhone: string;
    notes: string;
    service: ServiceItem;
    barber: BarberItem;
    date: string;
    time: string;
    whatsappConsent: boolean;
  }) => AppointmentItem;
  onCancelClientAppointment: (appt: ClientHistoryItem) => Promise<void> | void;
}

export function ClientPortal({
  state,
  tenantId = 'individual',
  busySlots = [],
  themeMode = 'dark',
  onToggleThemeMode,
  onRequestBarberArea,
  onConfirmBooking,
  onCancelClientAppointment,
}: ClientPortalProps) {
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const nowDate = new Date(nowTick);
  const todayStr = getTodayStr();
  const currentMinutesNow = nowDate.getHours() * 60 + nowDate.getMinutes();
  const initialSessionPhone = safeSession.get(CLIENT_PHONE_SESSION_KEY) || '';
  const initialSavedPhone = safeStorage.get(CLIENT_PHONE_SAVED_KEY) || '';

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const [activePhone, setActivePhone] = useState<string>(initialSessionPhone);
  const [phoneModalOpen, setPhoneModalOpen] = useState<boolean>(!initialSessionPhone);
  const [phoneInput, setPhoneInput] = useState<string>(() =>
    formatPhoneInput(initialSessionPhone || initialSavedPhone)
  );
  const [phoneError, setPhoneError] = useState<string>('');

  const [portalView, setPortalView] = useState<'booking' | 'history'>('booking');
  const [cloudHistory, setCloudHistory] = useState<ClientHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const autoOpenHistoryRef = useRef<boolean>(false);

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [draft, setDraft] = useState<BookingDraft>({
    service: null,
    barber: null,
    date: todayStr,
    time: null,
  });
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState(() =>
    formatPhoneInput(initialSessionPhone || initialSavedPhone)
  );
  const [clientNotes, setClientNotes] = useState('');
  const [whatsappConsent, setWhatsappConsent] = useState(true);
  const [bookingError, setBookingError] = useState<string>('');
  const [confirmedAppt, setConfirmedAppt] = useState<AppointmentItem | null>(null);

  const activePhoneDigits = useMemo(
    () => normalizePhoneDigits(activePhone).slice(0, 15),
    [activePhone]
  );

  // Subscribe to cloud history for the active client phone
  useEffect(() => {
    if (!isValidPhoneKey(activePhoneDigits)) {
      setCloudHistory([]);
      setHistoryLoading(false);
      return;
    }

    setHistoryLoading(true);
    const unsub = subscribeClientPhoneHistory(
      activePhoneDigits,
      (items) => {
        setCloudHistory(items);
        setHistoryLoading(false);
      },
      tenantId
    );
    return unsub;
  }, [activePhoneDigits, tenantId]);

  // Merge cloud phone history + local state appointments matching this phone
  const mergedHistory = useMemo<ClientHistoryItem[]>(() => {
    if (!isValidPhoneKey(activePhoneDigits)) return [];

    const byId = new Map<string, ClientHistoryItem>();
    const localMatching = state.appointments.filter(
      (a) => normalizePhoneDigits(a.clientPhone).slice(0, 15) === activePhoneDigits
    );

    localMatching.forEach((a) => {
      byId.set(a.id, {
        id: a.id,
        clientName: a.clientName,
        serviceId: a.serviceId,
        serviceName: a.serviceName,
        price: a.price,
        duration: a.duration,
        barberId: a.barberId,
        barberName: a.barberName,
        date: a.date,
        time: a.time,
        notes: a.notes,
        status: a.status,
        payment: a.payment,
      });
    });

    cloudHistory.forEach((cItem) => {
      const existing = byId.get(cItem.id);
      if (!existing || cItem.status === 'Cancelado' || cItem.status === 'Concluído') {
        byId.set(cItem.id, cItem);
      } else {
        byId.set(cItem.id, { ...existing, ...cItem });
      }
    });

    return Array.from(byId.values()).sort((a, b) =>
      `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`)
    );
  }, [activePhoneDigits, cloudHistory, state.appointments]);

  // Pre-fill client name from known history/clients when phone changes
  useEffect(() => {
    if (!isValidPhoneKey(activePhoneDigits)) return;
    if (clientName.trim()) return;
    const fromHistory = mergedHistory.find((h) => h.clientName.trim());
    if (fromHistory) {
      setClientName(fromHistory.clientName);
      return;
    }
    const fromClients = state.clients.find(
      (c) => normalizePhoneDigits(c.phone).slice(0, 15) === activePhoneDigits
    );
    if (fromClients) {
      setClientName(fromClients.name);
    }
  }, [activePhoneDigits, mergedHistory, state.clients, clientName]);

  // Auto-open history right after phone identification if client already has appointments
  useEffect(() => {
    if (!autoOpenHistoryRef.current || historyLoading) return;
    if (mergedHistory.length > 0 && !draft.service) {
      setPortalView('history');
      autoOpenHistoryRef.current = false;
    } else if (!historyLoading) {
      autoOpenHistoryRef.current = false;
    }
  }, [mergedHistory.length, historyLoading, draft.service]);

  const s = state.settings;
  const fullAddress = `${s.street}, ${s.number} - ${s.neighborhood}, ${s.city} - ${s.state}`;
  const safeMapsUrl = sanitizeSafeExternalUrl(s.mapsUrl);
  const mapsHref = safeMapsUrl
    ? safeMapsUrl
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}`;
  const cleanWa = (s.phone || '').replace(/\D/g, '');
  const waHref = `https://wa.me/${cleanWa}`;

  const activeBarbers = state.barbers.filter((b) => b.active);

  const handleSubmitPhonePopup = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = normalizePhoneDigits(phoneInput).slice(0, 15);
    if (digits.length < 8) {
      setPhoneError('Digite um número de celular válido com DDD (mínimo 8 dígitos).');
      return;
    }
    const formatted = formatPhoneInput(digits);
    setPhoneError('');
    setActivePhone(formatted);
    setClientPhone(formatted);
    safeSession.set(CLIENT_PHONE_SESSION_KEY, formatted);
    safeStorage.set(CLIENT_PHONE_SAVED_KEY, formatted);
    autoOpenHistoryRef.current = true;
    setPhoneModalOpen(false);
  };

  const handleOpenPhoneModal = () => {
    setPhoneInput(formatPhoneInput(activePhone || safeStorage.get(CLIENT_PHONE_SAVED_KEY) || ''));
    setPhoneError('');
    setPhoneModalOpen(true);
  };

  const handleSelectService = (service: ServiceItem) => {
    setDraft((prev) => ({ ...prev, service, time: null }));
    setStep(2);
  };

  const handleSelectBarber = (barber: BarberItem) => {
    setDraft((prev) => ({
      ...prev,
      barber,
      date: !prev.date || prev.date < todayStr ? todayStr : prev.date,
      time: null,
    }));
    setStep(3);
  };

  const handleSelectTime = (time: string) => {
    setBookingError('');
    setDraft((prev) => ({ ...prev, time }));
    if (activePhone && !clientPhone) {
      setClientPhone(activePhone);
    }
    setStep(4);
  };

  const handleSubmitBooking = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.service || !draft.barber || !draft.date || !draft.time) return;

    const liveNow = new Date();
    const liveTodayStr = getTodayStr();
    const liveMinutes = liveNow.getHours() * 60 + liveNow.getMinutes();
    if (
      draft.date < liveTodayStr ||
      (draft.date === liveTodayStr && timeToMinutes(draft.time) <= liveMinutes)
    ) {
      setNowTick(liveNow.getTime());
      setDraft((prev) => ({ ...prev, date: liveTodayStr, time: null }));
      setBookingError('Este horário já passou. Escolha um horário futuro.');
      setStep(3);
      return;
    }

    setBookingError('');
    const finalPhone = clientPhone.trim() || activePhone;
    const digits = normalizePhoneDigits(finalPhone).slice(0, 15);
    if (isValidPhoneKey(digits)) {
      const formatted = formatPhoneInput(digits);
      setActivePhone(formatted);
      safeSession.set(CLIENT_PHONE_SESSION_KEY, formatted);
      safeStorage.set(CLIENT_PHONE_SAVED_KEY, formatted);
    }

    const appt = onConfirmBooking({
      clientName: clientName.trim(),
      clientPhone: finalPhone,
      notes: clientNotes.trim(),
      service: draft.service,
      barber: draft.barber,
      date: draft.date,
      time: draft.time,
      whatsappConsent,
    });
    setConfirmedAppt(appt);
    setStep(5);
  };

  const resetBooking = () => {
    setDraft({ service: null, barber: null, date: todayStr, time: null });
    setClientPhone(activePhone || '');
    setClientNotes('');
    setWhatsappConsent(true);
    setConfirmedAppt(null);
    setPortalView('booking');
    setStep(1);
  };

  const handleConfirmCancelHistory = async (appt: ClientHistoryItem) => {
    setCancellingId(appt.id);
    try {
      await onCancelClientAppointment(appt);
      setConfirmCancelId(null);
    } finally {
      setCancellingId(null);
    }
  };

  // Compute day schedule, absences, and duration-aware time slots for Step 3
  const renderStep3Content = () => {
    const dateVal = draft.date;
    if (!dateVal || !draft.barber) {
      return {
        statusNode: null,
        absenceBanner: null,
        slotsNode: (
          <p className="col-span-full text-sm text-slate-500 dark:text-gray-400">
            Sem horários configurados.
          </p>
        ),
      };
    }

    const [y, m, d] = dateVal.split('-').map(Number);
    const dayIndex = new Date(y, m - 1, d).getDay();
    const effectiveHours = getEffectiveBarberHours(draft.barber, s.hours);
    const schedule = effectiveHours[dayIndex];

    if (!schedule || !schedule.open) {
      return {
        statusNode: (
          <span className="text-red-600 dark:text-red-400 font-semibold">
            <i className="fa-solid fa-door-closed mr-1" /> Sem expediente para {draft.barber.name}{' '}
            neste dia ({schedule ? schedule.day : ''}). Escolha outra data.
          </span>
        ),
        absenceBanner: null,
        slotsNode: (
          <p className="col-span-full text-sm text-slate-500 dark:text-gray-400">
            Nenhum horário disponível nesta data.
          </p>
        ),
      };
    }

    const rawSlots = generateTimeSlots(
      schedule.start,
      schedule.end,
      schedule.lunchStart,
      schedule.lunchEnd,
      30
    );
    const isTodaySelected = dateVal === todayStr;
    const futureSlots = isTodaySelected
      ? rawSlots.filter((slotTime) => timeToMinutes(slotTime) > currentMinutesNow)
      : rawSlots;

    const serviceDurationMap = new Map(state.services.map((srv) => [srv.id, srv.duration]));
    const selectedDuration = Math.max(5, Number(draft.service?.duration) || 30);

    const busyIntervals: BusyInterval[] = [];
    const seenIds = new Set<string>();

    state.appointments
      .filter(
        (a) =>
          a.date === dateVal &&
          a.barberId === draft.barber?.id &&
          a.status !== 'Cancelado' &&
          a.status !== 'Faltou'
      )
      .forEach((a) => {
        seenIds.add(a.id);
        const startMin = timeToMinutes(a.time);
        const dur = Math.max(
          5,
          Number(a.duration ?? serviceDurationMap.get(a.serviceId)) || 30
        );
        busyIntervals.push({ startMin, endMin: startMin + dur });
      });

    busySlots
      .filter(
        (sItem) =>
          sItem.date === dateVal &&
          sItem.barberId === draft.barber?.id &&
          sItem.status !== 'Faltou'
      )
      .forEach((sItem) => {
        if (sItem.bookingId && seenIds.has(sItem.bookingId)) return;
        const startMin = timeToMinutes(sItem.time);
        const dur = Math.max(5, Number(sItem.duration) || 30);
        busyIntervals.push({ startMin, endMin: startMin + dur });
      });

    const dayAbsences = (state.absences || []).filter(
      (abs) =>
        dateVal >= abs.startDate &&
        dateVal <= abs.endDate &&
        (abs.barberId === 'all' || abs.barberId === draft.barber?.id)
    );

    const slotStatuses = computeSlotStatuses({
      slots: futureSlots,
      serviceDurationMin: selectedDuration,
      scheduleStart: schedule.start,
      scheduleEnd: schedule.end,
      lunchStart: schedule.lunchStart,
      lunchEnd: schedule.lunchEnd,
      busyIntervals,
      absences: dayAbsences.map((a) => ({
        startTime: a.startTime,
        endTime: a.endTime,
        reason: a.reason,
      })),
    });

    const hasAvailableSlot = slotStatuses.some((st) => st.available);

    const absenceBanner =
      dayAbsences.length > 0 ? (
        <div className="mb-4 p-3.5 rounded-xl brand-pill text-xs space-y-1">
          <p className="font-bold flex items-center gap-2">
            <i className="fa-solid fa-calendar-xmark" />
            Ausência programada neste dia para {draft.barber.name}:
          </p>
          {dayAbsences.map((abs) => (
            <p key={abs.id} className="text-slate-700 dark:text-gray-300 pl-5">
              •{' '}
              <strong className="text-slate-900 dark:text-white">
                {abs.periodType === 'Horário Personalizado'
                  ? `${abs.startTime} às ${abs.endTime}`
                  : abs.periodType}
              </strong>
              {abs.reason ? ` — ${abs.reason}` : ''}
            </p>
          ))}
        </div>
      ) : null;

    return {
      statusNode: (
        <span className="text-emerald-600 dark:text-emerald-400">
          <i className="fa-solid fa-door-open mr-1" /> {schedule.day}: Aberto das {schedule.start}{' '}
          às {schedule.end} • Duração do serviço: <strong>{selectedDuration} min</strong>
        </span>
      ),
      absenceBanner,
      slotsNode:
        rawSlots.length === 0 ? (
          <p className="col-span-full text-sm text-slate-500 dark:text-gray-400">
            Sem horários configurados.
          </p>
        ) : slotStatuses.length === 0 && isTodaySelected ? (
          <p className="col-span-full text-sm text-slate-500 dark:text-gray-400 py-2">
            Não há mais horários disponíveis para hoje. Escolha outro dia para agendar.
          </p>
        ) : !hasAvailableSlot && dayAbsences.length > 0 ? (
          <p className="col-span-full text-sm brand-text py-2">
            Nenhum horário disponível nesta data devido à ausência cadastrada. Escolha outro dia ou
            outro profissional.
          </p>
        ) : (
          slotStatuses.map((slot) => {
            if (!slot.available) {
              const titleMsg =
                slot.reason === 'absence'
                  ? 'Indisponível — Profissional ausente neste horário'
                  : slot.reason === 'bounds'
                    ? `Tempo insuficiente para ${selectedDuration} min antes de intervalo/fechamento`
                    : 'Horário ocupado ou sobreposto a outro atendimento';
              return (
                <button
                  key={slot.time}
                  type="button"
                  disabled
                  title={titleMsg}
                  className="py-2.5 rounded-xl bg-slate-100 dark:bg-white/5 text-slate-400 dark:text-gray-600 text-xs font-semibold line-through cursor-not-allowed"
                >
                  {slot.time}
                </button>
              );
            }
            return (
              <button
                key={slot.time}
                type="button"
                onClick={() => handleSelectTime(slot.time)}
                className="py-2.5 rounded-xl app-inset hover:bg-[var(--brand-primary)] text-slate-900 dark:text-white hover:text-[var(--brand-contrast)] hover:border-[var(--brand-primary)] text-xs sm:text-sm font-semibold transition cursor-pointer"
              >
                {slot.time}
              </button>
            );
          })
        ),
    };
  };

  const step3Data = portalView === 'booking' && step === 3 ? renderStep3Content() : null;

  const successDateBr = confirmedAppt ? confirmedAppt.date.split('-').reverse().join('/') : '';
  const successWaMsg = confirmedAppt
    ? encodeURIComponent(
        `Olá! Acabei de agendar na *${s.name}*:\n• Serviço: ${confirmedAppt.serviceName}\n• Barbeiro: ${confirmedAppt.barberName}\n• Data: ${successDateBr} às ${confirmedAppt.time}\n• Cliente: ${confirmedAppt.clientName}`
      )
    : '';

  const activeUpcomingCount = mergedHistory.filter(
    (h) => h.status === 'Aguardando' || h.status === 'Confirmado' || h.status === 'Em Atendimento'
  ).length;

  return (
    <div id="client-portal" className="min-h-screen flex flex-col overflow-x-hidden">
      {/* Header Cliente */}
      <header className="sticky top-0 z-30 bg-white/90 dark:bg-[#0B0C0E]/90 backdrop-blur-md border-b border-slate-200 dark:border-white/10">
        <div className="max-w-5xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              id="client-logo-box"
              className="w-11 h-11 rounded-xl gold-gradient flex items-center justify-center font-bold text-lg shadow-lg overflow-hidden shrink-0"
            >
              {s.logo ? (
                <img
                  src={s.logo}
                  alt="Logo"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <i className="fa-solid fa-scissors" />
              )}
            </div>
            <div className="min-w-0">
              <h1
                id="client-shop-name"
                className="font-display font-bold text-lg sm:text-xl tracking-wide text-slate-900 dark:text-white truncate"
              >
                {s.name}
              </h1>
              <p id="client-shop-slogan" className="text-xs text-slate-500 dark:text-gray-400 truncate">
                {s.slogan}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onToggleThemeMode && (
              <button
                type="button"
                id="btn-client-theme-toggle"
                onClick={onToggleThemeMode}
                title={themeMode === 'dark' ? 'Mudar para Modo Claro' : 'Mudar para Modo Escuro'}
                aria-label={themeMode === 'dark' ? 'Mudar para Modo Claro' : 'Mudar para Modo Escuro'}
                className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-gray-200 flex items-center justify-center transition cursor-pointer"
              >
                <i className={themeMode === 'dark' ? 'fa-solid fa-sun' : 'fa-solid fa-moon'} />
              </button>
            )}
            <button
              type="button"
              onClick={onRequestBarberArea}
              className="px-3.5 sm:px-4 py-2.5 rounded-xl brand-pill hover:brightness-110 font-bold text-xs sm:text-sm transition-all flex items-center gap-2 shadow-sm cursor-pointer shrink-0"
            >
              <i className="fa-solid fa-shield-halved" />
              <span className="hidden sm:inline">Área do Barbeiro</span>
              <span className="sm:hidden">Login</span>
            </button>
          </div>
        </div>
      </header>

      {/* Conteúdo Principal Cliente */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-6 sm:py-10">
        {/* Info Bar da Loja */}
        <div className="card-surface rounded-2xl p-4 mb-4 flex flex-wrap items-center justify-between gap-4 text-xs sm:text-sm text-slate-600 dark:text-gray-300">
          <div className="flex items-center gap-2.5">
            <i className="fa-solid fa-location-dot brand-text" />
            <span id="client-shop-address">{fullAddress}</span>
          </div>
          <div className="flex items-center gap-3">
            <a
              id="client-maps-link"
              href={mapsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="brand-text hover:underline flex items-center gap-1 font-medium"
            >
              <i className="fa-solid fa-map-location-dot" /> Ver mapa
            </a>
            <span className="text-slate-300 dark:text-white/20">|</span>
            <a
              id="client-wa-link"
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 font-medium"
            >
              <i className="fa-brands fa-whatsapp" /> WhatsApp
            </a>
          </div>
        </div>

        {/* Barra de Acesso Rápido por Celular / Histórico */}
        <div className="card-surface rounded-2xl p-3.5 mb-6 flex flex-wrap items-center justify-between gap-3 brand-border">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm min-w-0">
            <div className="w-8 h-8 rounded-lg brand-pill flex items-center justify-center shrink-0">
              <i className="fa-solid fa-mobile-screen-button" />
            </div>
            {isValidPhoneKey(activePhoneDigits) ? (
              <div className="min-w-0">
                <span className="text-slate-500 dark:text-gray-400 text-xs block">Seu código de acesso (Celular)</span>
                <div className="flex items-center gap-2 flex-wrap">
                  <strong className="text-slate-900 dark:text-white">{formatPhoneInput(activePhoneDigits)}</strong>
                  <button
                    type="button"
                    onClick={handleOpenPhoneModal}
                    className="text-xs brand-text hover:underline font-semibold cursor-pointer"
                  >
                    Trocar celular
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <span className="text-slate-700 dark:text-gray-300 font-medium block">
                  Já tem agendamento? Informe seu celular para consultar ou cancelar.
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {isValidPhoneKey(activePhoneDigits) ? (
              <>
                <button
                  type="button"
                  onClick={() => setPortalView('history')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    portalView === 'history'
                      ? 'gold-gradient'
                      : 'bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-800 dark:text-white'
                  }`}
                >
                  <i className="fa-solid fa-clock-rotate-left" />
                  Meus Agendamentos ({mergedHistory.length})
                  {activeUpcomingCount > 0 && portalView !== 'history' && (
                    <span className="px-1.5 py-0.5 rounded-full gold-gradient text-[10px] font-bold">
                      {activeUpcomingCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPortalView('booking');
                    if (step === 5) resetBooking();
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    portalView === 'booking'
                      ? 'gold-gradient'
                      : 'brand-pill hover:brightness-110'
                  }`}
                >
                  <i className="fa-solid fa-plus" /> Novo Agendamento
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleOpenPhoneModal}
                className="px-3.5 py-2 rounded-xl gold-gradient text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <i className="fa-solid fa-mobile-screen" /> Informar Meu Celular
              </button>
            )}
          </div>
        </div>

        {/* VISÃO: HISTÓRICO DO CLIENTE */}
        {portalView === 'history' && (
          <section id="client-history-section" className="fade-in space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider brand-text">
                  Meus Agendamentos
                </span>
                <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
                  Histórico de {formatPhoneInput(activePhoneDigits)}
                </h2>
                <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">
                  Acompanhe seus horários marcados, atendimentos anteriores ou cancele se precisar.
                </p>
              </div>
              <button
                type="button"
                onClick={resetBooking}
                className="px-4 py-2.5 rounded-xl gold-gradient font-bold text-xs sm:text-sm flex items-center gap-2 shadow-md cursor-pointer"
              >
                <i className="fa-solid fa-plus" /> Fazer Novo Agendamento
              </button>
            </div>

            {historyLoading && mergedHistory.length === 0 ? (
              <div className="card-surface rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-gray-400">
                <i className="fa-solid fa-spinner fa-spin mr-2 brand-text" />
                Buscando seus agendamentos na nuvem...
              </div>
            ) : mergedHistory.length === 0 ? (
              <div className="card-surface rounded-2xl p-8 text-center space-y-4">
                <div className="w-14 h-14 rounded-2xl brand-pill flex items-center justify-center text-2xl mx-auto">
                  <i className="fa-regular fa-calendar" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-base">
                    Nenhum agendamento encontrado para este celular
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-gray-400 mt-1">
                    Faça seu primeiro agendamento agora e ele aparecerá aqui automaticamente.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={resetBooking}
                  className="px-5 py-2.5 rounded-xl gold-gradient font-bold text-sm cursor-pointer"
                >
                  <i className="fa-solid fa-scissors mr-1.5" /> Agendar Horário Agora
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {mergedHistory.map((item) => {
                  const dateBr = item.date.split('-').reverse().join('/');
                  const canCancel =
                    item.status === 'Aguardando' ||
                    item.status === 'Confirmado' ||
                    item.status === 'Cliente Chegou' ||
                    item.status === 'Em Atendimento';
                  const statusBadge =
                    item.status === 'Concluído'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : item.status === 'Cancelado' || item.status === 'Faltou'
                        ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                        : item.status === 'Aguardando'
                          ? 'brand-pill'
                          : item.status === 'Cliente Chegou'
                            ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                            : 'bg-sky-500/15 text-sky-700 dark:text-sky-400';

                  return (
                    <div
                      key={item.id}
                      className="card-surface rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-start sm:items-center gap-3.5">
                        <div className="px-3 py-2 rounded-xl brand-pill font-bold text-sm text-center shrink-0">
                          <div>{item.time}</div>
                          <div className="text-[11px] text-slate-600 dark:text-gray-300 font-normal">{dateBr}</div>
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-bold text-slate-900 dark:text-white text-sm sm:text-base">
                              {item.serviceName}
                            </h3>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusBadge}`}
                            >
                              {item.status === 'Aguardando' ? 'Aguardando Confirmação' : item.status}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-gray-400">
                            Profissional: <strong className="text-slate-800 dark:text-gray-200">{item.barberName}</strong>{' '}
                            • Valor:{' '}
                            <strong className="text-emerald-600 dark:text-emerald-400">{formatBRL(item.price)}</strong>
                            {item.duration ? ` • ${item.duration} min` : ''}
                          </p>
                          {item.notes && (
                            <p className="text-xs text-slate-500 dark:text-gray-400 italic">Obs: {item.notes}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 sm:justify-end">
                        {canCancel && confirmCancelId !== item.id && (
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(item.id)}
                            className="px-3.5 py-2 rounded-xl bg-red-500/15 hover:bg-red-500 text-red-600 dark:text-red-400 hover:text-white text-xs font-bold transition cursor-pointer flex items-center gap-1.5"
                          >
                            <i className="fa-solid fa-xmark" /> Cancelar Horário
                          </button>
                        )}
                        {canCancel && confirmCancelId === item.id && (
                          <div className="flex items-center gap-2 flex-wrap app-inset p-2 rounded-xl border-red-500/30">
                            <span className="text-xs text-red-600 dark:text-red-300 font-semibold px-1">
                              Confirmar cancelamento?
                            </span>
                            <button
                              type="button"
                              disabled={cancellingId === item.id}
                              onClick={() => void handleConfirmCancelHistory(item)}
                              className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              {cancellingId === item.id ? 'Cancelando...' : 'Sim, cancelar'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(null)}
                              className="px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-white/10 dark:hover:bg-white/15 text-slate-800 dark:text-gray-200 text-xs cursor-pointer"
                            >
                              Voltar
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* VISÃO: FLUXO DE AGENDAMENTO */}
        {portalView === 'booking' && (
          <>
            {/* Barra de Progresso (Stepper) */}
            <div className="grid grid-cols-4 gap-2 mb-8">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  id={`step-ind-${n}`}
                  className={`h-1.5 rounded-full transition-all ${
                    step !== 5 && n <= step
                      ? ''
                      : step === 5
                        ? ''
                        : 'bg-slate-200 dark:bg-white/10'
                  }`}
                  style={
                    step === 5 || n <= step
                      ? { background: 'var(--brand-primary)' }
                      : undefined
                  }
                />
              ))}
            </div>

            {/* ETAPA 1: SERVIÇOS */}
            {step === 1 && (
              <section id="booking-step-1" className="fade-in">
                <div className="mb-5">
                  <span className="text-xs font-bold uppercase tracking-wider brand-text">
                    Passo 1 de 4
                  </span>
                  <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">Escolha o Serviço</h2>
                  <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">
                    Selecione o atendimento desejado abaixo
                  </p>
                </div>
                <div
                  id="client-services-grid"
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
                >
                  {state.services.map((srv) => (
                    <div
                      key={srv.id}
                      onClick={() => handleSelectService(srv)}
                      className="card-surface hover:border-[var(--brand-primary)] rounded-2xl p-5 cursor-pointer transition group flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-bold text-slate-900 dark:text-white group-hover:text-[var(--brand-accent)] transition">
                            {srv.name}
                          </h3>
                          <span className="px-2.5 py-1 rounded-lg brand-pill font-bold text-xs shrink-0">
                            {formatBRL(srv.price)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-gray-400 mt-2">
                          {srv.desc || 'Atendimento personalizado'}
                        </p>
                      </div>
                      <div className="mt-4 pt-3 border-t border-slate-200 dark:border-white/5 flex items-center justify-between text-xs text-slate-500 dark:text-gray-400">
                        <span>
                          <i className="fa-regular fa-clock mr-1" /> {srv.duration} min
                        </span>
                        <span className="brand-text font-semibold group-hover:translate-x-1 transition">
                          Selecionar <i className="fa-solid fa-chevron-right ml-0.5" />
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* ETAPA 2: PROFISSIONAL */}
            {step === 2 && (
              <section id="booking-step-2" className="fade-in">
                <div className="flex items-center justify-between mb-5">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider brand-text">
                      Passo 2 de 4
                    </span>
                    <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">Escolha o Barbeiro</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-xs sm:text-sm text-slate-700 hover:text-slate-900 dark:text-gray-300 dark:hover:text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <i className="fa-solid fa-arrow-left" /> Voltar
                  </button>
                </div>
                <div
                  id="client-barbers-grid"
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
                >
                  {activeBarbers.length === 0 ? (
                    <p className="col-span-full text-sm text-slate-500 dark:text-gray-400">
                      Nenhum profissional ativo no momento.
                    </p>
                  ) : (
                    activeBarbers.map((b) => (
                      <div
                        key={b.id}
                        onClick={() => handleSelectBarber(b)}
                        className="card-surface hover:border-[var(--brand-primary)] rounded-2xl p-5 cursor-pointer transition group flex items-center gap-4"
                      >
                        <div className="w-14 h-14 rounded-2xl gold-gradient font-bold text-xl flex items-center justify-center shrink-0">
                          {b.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-bold text-slate-900 dark:text-white group-hover:text-[var(--brand-accent)] transition truncate">
                            {b.name}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-gray-400 truncate">{b.role}</p>
                          <span className="inline-block mt-2 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                            <i className="fa-solid fa-circle text-[7px] mr-1" /> Disponível
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            )}

            {/* ETAPA 3: DATA E HORÁRIO */}
            {step === 3 && (
              <section id="booking-step-3" className="fade-in">
                <div className="flex items-center justify-between mb-5">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider brand-text">
                      Passo 3 de 4
                    </span>
                    <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">Data e Horário</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-xs sm:text-sm text-slate-700 hover:text-slate-900 dark:text-gray-300 dark:hover:text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <i className="fa-solid fa-arrow-left" /> Voltar
                  </button>
                </div>

                <div className="card-surface rounded-2xl p-5 mb-6">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-gray-400 mb-2">
                    Selecione o Dia
                  </label>
                  <input
                    type="date"
                    id="client-date-input"
                    min={todayStr}
                    value={draft.date}
                    onChange={(e) => setDraft((prev) => ({ ...prev, date: e.target.value }))}
                    className="w-full sm:w-64 app-inset rounded-xl px-4 py-2.5 text-slate-900 dark:text-white brand-focus"
                  />
                  <p id="client-day-status" className="text-xs text-slate-500 dark:text-gray-400 mt-2.5">
                    {step3Data?.statusNode}
                  </p>
                </div>

                <div id="client-slots-container" className="card-surface rounded-2xl p-5">
                  <h3 className="text-sm font-semibold text-slate-700 dark:text-gray-300 mb-4">Horários Disponíveis</h3>
                  {bookingError && (
                    <p
                      role="alert"
                      className="mb-4 text-xs text-red-700 dark:text-red-300 bg-red-500/10 border border-red-500/30 rounded-xl px-3.5 py-2.5"
                    >
                      {bookingError}
                    </p>
                  )}
                  {step3Data?.absenceBanner}
                  <div
                    id="client-slots-grid"
                    className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2.5"
                  >
                    {step3Data?.slotsNode}
                  </div>
                </div>
              </section>
            )}

            {/* ETAPA 4: DADOS DO CLIENTE & CONFIRMAÇÃO */}
            {step === 4 && (
              <section id="booking-step-4" className="fade-in">
                <div className="flex items-center justify-between mb-5">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider brand-text">
                      Passo 4 de 4
                    </span>
                    <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                      Seus Dados e Confirmação
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-xs sm:text-sm text-slate-700 hover:text-slate-900 dark:text-gray-300 dark:hover:text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <i className="fa-solid fa-arrow-left" /> Voltar
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
                  <form
                    onSubmit={handleSubmitBooking}
                    className="lg:col-span-3 card-surface rounded-2xl p-6 space-y-4"
                  >
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5">
                        Seu Nome Completo *
                      </label>
                      <input
                        type="text"
                        id="booking-client-name"
                        required
                        value={clientName}
                        onChange={(e) => setClientName(e.target.value)}
                        placeholder="Ex: Carlos Eduardo"
                        className="w-full app-inset rounded-xl px-4 py-3 text-slate-900 dark:text-white brand-focus"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5">
                        WhatsApp / Celular (com DDD) *
                      </label>
                      <input
                        type="tel"
                        id="booking-client-phone"
                        required
                        value={clientPhone}
                        onChange={(e) => setClientPhone(formatPhoneInput(e.target.value))}
                        placeholder="(38) 99999-9999"
                        className="w-full app-inset rounded-xl px-4 py-3 text-slate-900 dark:text-white brand-focus"
                      />
                    </div>
                    <div>
                      <label htmlFor="booking-client-notes" className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5">
                        Observações (opcional)
                      </label>
                      <input
                        type="text"
                        id="booking-client-notes"
                        value={clientNotes}
                        onChange={(e) => setClientNotes(e.target.value)}
                        placeholder="Ex: Degradê navalhado, barba alinhada..."
                        className="w-full app-inset rounded-xl px-4 py-3 text-slate-900 dark:text-white brand-focus"
                      />
                    </div>
                    <label
                      htmlFor="booking-whatsapp-consent"
                      className="flex items-start gap-2.5 p-3 rounded-xl app-inset text-xs text-slate-600 dark:text-gray-300 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        id="booking-whatsapp-consent"
                        checked={whatsappConsent}
                        onChange={(e) => setWhatsappConsent(e.target.checked)}
                        className="mt-0.5 accent-[var(--brand-primary)] rounded"
                      />
                      <span>
                        <strong className="text-slate-900 dark:text-white block">
                          Consentimento de mensagens via WhatsApp
                        </strong>
                        Autorizo receber confirmação e lembrete de horário deste atendimento pelo
                        WhatsApp informado.
                      </span>
                    </label>
                    <button
                      type="submit"
                      className="w-full py-3.5 rounded-xl gold-gradient font-bold text-sm sm:text-base shadow-lg hover:brightness-110 transition cursor-pointer"
                    >
                      <i className="fa-solid fa-check-circle mr-1.5" /> Confirmar Agendamento
                    </button>
                  </form>

                  <div className="lg:col-span-2 card-surface rounded-2xl p-6 h-fit space-y-4">
                    <h3 className="font-bold text-slate-900 dark:text-white border-b border-slate-200 dark:border-white/10 pb-3">
                      Resumo da Reserva
                    </h3>
                    <div className="space-y-3 text-sm">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 dark:text-gray-400">Serviço:</span>
                        <span id="summary-service" className="font-semibold text-slate-900 dark:text-white text-right">
                          {draft.service?.name || '-'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 dark:text-gray-400">Duração:</span>
                        <span className="font-semibold text-slate-900 dark:text-white text-right">
                          {draft.service?.duration || 30} min
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 dark:text-gray-400">Barbeiro:</span>
                        <span id="summary-barber" className="font-semibold text-slate-900 dark:text-white text-right">
                          {draft.barber?.name || '-'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 dark:text-gray-400">Data:</span>
                        <span id="summary-date" className="font-semibold text-slate-900 dark:text-white">
                          {draft.date.split('-').reverse().join('/')}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 dark:text-gray-400">Horário:</span>
                        <span id="summary-time" className="font-semibold brand-text">
                          {draft.time || '-'}
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-slate-200 dark:border-white/10 pt-3 text-base">
                        <span className="text-slate-700 dark:text-gray-300 font-semibold">Total:</span>
                        <span id="summary-price" className="font-bold brand-text">
                          {formatBRL(draft.service?.price)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* ETAPA 5: SUCESSO */}
            {step === 5 && confirmedAppt && (
              <section
                id="booking-step-success"
                className="fade-in max-w-lg mx-auto text-center card-surface rounded-2xl p-8"
              >
                <div className="w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-3xl mx-auto mb-4">
                  <i className="fa-solid fa-check" />
                </div>
                <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Agendamento Enviado!</h2>
                <p className="text-sm text-slate-500 dark:text-gray-400 mt-2">
                  Seu horário já está reservado e aguardando confirmação do profissional. Você pode
                  consultá-lo ou cancelar a qualquer momento usando seu número de celular.
                </p>
                <div
                  id="success-details"
                  className="app-inset rounded-xl p-4 my-6 text-left text-sm space-y-2"
                >
                  <p>
                    <span className="text-slate-500 dark:text-gray-400">Cliente:</span>{' '}
                    <strong className="text-slate-900 dark:text-white">{confirmedAppt.clientName}</strong>
                  </p>
                  <p>
                    <span className="text-slate-500 dark:text-gray-400">Serviço:</span>{' '}
                    <strong className="text-slate-900 dark:text-white">{confirmedAppt.serviceName}</strong> ({formatBRL(confirmedAppt.price)})
                  </p>
                  <p>
                    <span className="text-slate-500 dark:text-gray-400">Profissional:</span>{' '}
                    <strong className="text-slate-900 dark:text-white">{confirmedAppt.barberName}</strong>
                  </p>
                  <p>
                    <span className="text-slate-500 dark:text-gray-400">Data e Hora:</span>{' '}
                    <strong className="brand-text">
                      {successDateBr} às {confirmedAppt.time}
                    </strong>
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <a
                    id="success-wa-btn"
                    href={`https://wa.me/${cleanWa}?text=${successWaMsg}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm flex items-center justify-center gap-2"
                  >
                    <i className="fa-brands fa-whatsapp text-lg" /> WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={() => setPortalView('history')}
                    className="flex-1 py-3 rounded-xl brand-pill hover:brightness-110 font-semibold text-sm cursor-pointer transition"
                  >
                    Ver Meus Agendamentos
                  </button>
                  <button
                    type="button"
                    onClick={resetBooking}
                    className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-800 dark:text-white font-semibold text-sm cursor-pointer"
                  >
                    Novo Agendamento
                  </button>
                </div>
              </section>
            )}
          </>
        )}

        {/* Horários de Funcionamento no Rodapé do Cliente */}
        <div className="mt-10 card-surface rounded-2xl p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-2">
            <i className="fa-regular fa-clock brand-text" /> Horários de Funcionamento
          </h3>
          <div
            id="client-hours-summary"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs"
          >
            {s.hours.map((h) => (
              <div
                key={h.day}
                className="p-2.5 rounded-xl app-inset flex items-center justify-between"
              >
                <span className="text-slate-500 dark:text-gray-400 font-medium">{h.day.split('-')[0]}</span>
                {h.open ? (
                  <span className="text-slate-900 dark:text-white font-semibold">
                    {h.start} – {h.end}
                  </span>
                ) : (
                  <span className="text-red-600 dark:text-red-400 font-semibold">Fechado</span>
                )}
              </div>
            ))}
          </div>
        </div>
      </main>

      {/* MODAL POPUP DE IDENTIFICAÇÃO POR CELULAR */}
      {phoneModalOpen && (
        <div
          id="modal-client-phone-popup"
          className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="card-surface rounded-2xl max-w-md w-full p-6 space-y-4 brand-border fade-in">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl gold-gradient flex items-center justify-center font-bold text-lg shrink-0">
                  <i className="fa-solid fa-mobile-screen-button" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-base">Bem-vindo à {s.name}</h3>
                  <p className="text-xs text-slate-500 dark:text-gray-400">
                    Seu celular é seu código para agendar e acompanhar horários
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPhoneModalOpen(false)}
                aria-label="Fechar"
                className="text-slate-400 hover:text-slate-700 dark:text-gray-400 dark:hover:text-white cursor-pointer"
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            <form onSubmit={handleSubmitPhonePopup} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-gray-300 mb-1.5">
                  Digite seu Celular / WhatsApp (com DDD) *
                </label>
                <input
                  type="tel"
                  id="popup-client-phone-input"
                  required
                  autoFocus
                  value={phoneInput}
                  onChange={(e) => {
                    setPhoneInput(formatPhoneInput(e.target.value));
                    if (phoneError) setPhoneError('');
                  }}
                  placeholder="(38) 99999-9999"
                  className="w-full app-inset rounded-xl px-4 py-3 text-base text-slate-900 dark:text-white brand-focus"
                />
                {phoneError && <p className="text-xs text-red-600 dark:text-red-400 mt-1.5">{phoneError}</p>}
                <p className="text-[11px] text-slate-500 dark:text-gray-400 mt-2">
                  Com o celular informado, você verá todos os seus agendamentos já feitos, poderá
                  cancelar se precisar ou fazer um novo agendamento.
                </p>
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl gold-gradient font-bold text-sm shadow-lg hover:brightness-110 transition cursor-pointer"
              >
                <i className="fa-solid fa-arrow-right-to-bracket mr-1.5" /> Continuar com meu
                Celular
              </button>

              <button
                type="button"
                onClick={() => setPhoneModalOpen(false)}
                className="w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-gray-300 text-xs font-medium transition cursor-pointer"
              >
                Continuar sem informar agora
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
