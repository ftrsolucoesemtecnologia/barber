import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { serverTimestamp } from 'firebase/firestore';
import {
  AccessSessionInfo,
  AppState,
  AppointmentItem,
  AppointmentStatus,
  BankAccountItem,
  BarberAbsenceItem,
  BarberItem,
  CategoryKind,
  ClientItem,
  CompanyAccessUser,
  CompanyItem,
  CompanyUserRole,
  DayHours,
  ExpenseItem,
  FinancialEntryItem,
  PaymentMethod,
  PlatformMasterItem,
  ServiceItem,
  ShopSettings,
  StaffRole,
  StaffSession,
  StaffUserItem,
  ToastMessage,
  WhatsAppDispatchLog,
  WhatsAppMessageItem,
  WhatsAppMessageType,
  WhatsAppSettings,
} from './types/barber';
import {
  AUTH_KEY,
  buildWhatsAppMessageText,
  checkAppointmentConflict,
  formatBRL,
  getAppointmentRevenue,
  getTenantStorageKey,
  getTodayStr,
  hashStaffPassword,
  INDIVIDUAL_TENANT_ID,
  loadAppState,
  normalizePhoneDigits,
  roundCurrency,
  safeSession,
  safeStorage,
  STAFF_SESSION_KEY,
  verifyStaffPassword,
} from './data/defaultState';
import {
  auth,
  getSlotDocId,
  resolveDetailedFirebaseAccess,
  signInWithGoogleAdmin,
  signOutFirebase,
} from './firebase';
import {
  BusySlotItem,
  cancelClientBookingInCloud,
  checkCloudInitialized,
  ClientHistoryItem,
  commitOperationsInBatches,
  createIsolatedCompanyInCloud,
  deleteAccessUserFromCloud,
  deleteCompanyFromCloud,
  deletePlatformMasterFromCloud,
  deleteSingleDoc,
  getClientHistoryPath,
  getUserOnboardingStatus,
  isValidPhoneKey,
  provisionSelfOnboardCompanyInCloud,
  PublicBookingDoc,
  PublicCancellationDoc,
  sanitizeFirestoreId,
  saveUserOnboardingStatus,
  seedCloudFromState,
  serializeAbsence,
  serializeAppointment,
  serializeBankAccount,
  serializeBarber,
  serializeClient,
  serializeClientHistoryAppt,
  serializeExpense,
  serializeFinancialEntry,
  serializeService,
  serializeShopPrivate,
  serializeShopPublic,
  serializeStaffUser,
  serializeWhatsAppLog,
  serializeWhatsAppMessage,
  submitPublicBookingToCloud,
  subscribeAccessUsers,
  subscribeAdminCloudData,
  subscribeCompanies,
  subscribePlatformMasters,
  subscribePublicCloudData,
  syncBusySlot,
  tenantDocPath,
  toggleAccessUserSuspendedInCloud,
  toggleCompanySuspendedInCloud,
  togglePlatformMasterActiveInCloud,
  updateCompanyNameInCloud,
  upsertAccessUserInCloud,
  upsertPlatformMasterInCloud,
  writeSingleDoc,
} from './services/firestoreSync';
import { ToastContainer } from './components/ToastContainer';
import { ClientPortal } from './components/ClientPortal';
import { LoginModal } from './components/LoginModal';
import { AdminPanel } from './components/AdminPanel';
import { getEmailOnboardingStorageKey } from './components/GuidedTourWizard';
import {
  applyThemeAndPaletteToDocument,
  DEFAULT_BRAND_PRIMARY,
  DEFAULT_BRAND_SECONDARY,
  DEFAULT_THEME_MODE,
  ThemeMode,
} from './utils/logoPalette';

const ACTIVE_TENANT_SESSION_KEY = 'fsena_active_tenant_id';
const getClientThemeStorageKey = (tenantId: string) => `fsena_client_theme_mode_${tenantId}`;

function readStoredStaffSession(): StaffSession | null {
  try {
    const raw = safeSession.get(STAFF_SESSION_KEY) || safeStorage.get(STAFF_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StaffSession>;
    if (
      parsed &&
      parsed.username &&
      (parsed.role === 'proprietario' ||
        parsed.role === 'recepcionista' ||
        parsed.role === 'barbeiro')
    ) {
      return {
        userId: String(parsed.userId || 'legacy'),
        name: String(parsed.name || parsed.username),
        username: String(parsed.username),
        role: parsed.role,
        barberId: typeof parsed.barberId === 'string' ? parsed.barberId : undefined,
      };
    }
  } catch {
    // ignore malformed session
  }
  return null;
}

function resolveInitialTenantId(): string {
  try {
    const param = new URLSearchParams(window.location.search).get('empresa')?.trim();
    if (param && /^[a-zA-Z0-9_-]{2,128}$/.test(param)) {
      return param;
    }
  } catch {
    // ignore URL errors
  }
  const saved = safeSession.get(ACTIVE_TENANT_SESSION_KEY);
  if (saved && (saved === INDIVIDUAL_TENANT_ID || /^[a-zA-Z0-9_-]{2,128}$/.test(saved))) {
    return saved;
  }
  return INDIVIDUAL_TENANT_ID;
}

export default function App() {
  const [activeTenantId, setActiveTenantId] = useState<string>(() => resolveInitialTenantId());
  const activeTenantIdRef = useRef<string>(activeTenantId);
  useEffect(() => {
    activeTenantIdRef.current = activeTenantId;
  }, [activeTenantId]);

  const [state, setState] = useState<AppState>(() => loadAppState(activeTenantId));
  const stateRef = useRef<AppState>(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(
    () => safeSession.get(AUTH_KEY) === 'true' || safeStorage.get(AUTH_KEY) === 'true'
  );
  const [staffSession, setStaffSession] = useState<StaffSession | null>(() =>
    readStoredStaffSession()
  );
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [accessProfile, setAccessProfile] = useState<AccessSessionInfo | null>(null);
  const [isCloudAdmin, setIsCloudAdmin] = useState<boolean>(false);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [cloudInitialized, setCloudInitialized] = useState<boolean>(false);
  const cloudInitializedRef = useRef<boolean>(false);
  useEffect(() => {
    cloudInitializedRef.current = cloudInitialized;
  }, [cloudInitialized]);

  const [companies, setCompanies] = useState<CompanyItem[]>([]);
  const [accessUsers, setAccessUsers] = useState<CompanyAccessUser[]>([]);
  const [platformMasters, setPlatformMasters] = useState<PlatformMasterItem[]>([]);

  const [busySlots, setBusySlots] = useState<BusySlotItem[]>([]);
  const [viewMode, setViewMode] = useState<'client' | 'admin'>('client');
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [needsEmailOnboarding, setNeedsEmailOnboarding] = useState<boolean>(false);
  const [onboardingProfileShopName, setOnboardingProfileShopName] = useState<string>('');
  const [onboardingProfileName, setOnboardingProfileName] = useState<string>('');
  const [onboardingProfilePhone, setOnboardingProfilePhone] = useState<string>('');
  const [onboardingPhoneVerified, setOnboardingPhoneVerified] = useState<boolean>(false);
  const [clientThemeOverride, setClientThemeOverride] = useState<ThemeMode | null>(() => {
    const saved = safeStorage.get(getClientThemeStorageKey(activeTenantId));
    return saved === 'light' || saved === 'dark' ? saved : null;
  });
  const [appearancePreview, setAppearancePreview] = useState<Partial<
    Pick<ShopSettings, 'themeMode' | 'brandPrimary' | 'brandSecondary'>
  > | null>(null);
  const checkedOnboardingEmailRef = useRef<string | null>(null);
  const processingBookingIdsRef = useRef<Set<string>>(new Set());
  const processingCancellationIdsRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    const id = 't_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const updateState = useCallback((updater: (prev: AppState) => AppState) => {
    setState((prev) => {
      const next = updater(prev);
      stateRef.current = next;
      safeStorage.set(getTenantStorageKey(activeTenantIdRef.current), JSON.stringify(next));
      return next;
    });
  }, []);

  const applyActiveTenant = useCallback((nextTenantId: string) => {
    const normalized =
      !nextTenantId || nextTenantId === INDIVIDUAL_TENANT_ID
        ? INDIVIDUAL_TENANT_ID
        : sanitizeFirestoreId(nextTenantId, 'emp');
    if (normalized === activeTenantIdRef.current) return;
    processingBookingIdsRef.current.clear();
    processingCancellationIdsRef.current.clear();
    setBusySlots([]);
    setCloudInitialized(false);
    cloudInitializedRef.current = false;
    activeTenantIdRef.current = normalized;
    setActiveTenantId(normalized);
    safeSession.set(ACTIVE_TENANT_SESSION_KEY, normalized);
    setAppearancePreview(null);
    const savedTheme = safeStorage.get(getClientThemeStorageKey(normalized));
    setClientThemeOverride(savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : null);
    const nextState = loadAppState(normalized);
    stateRef.current = nextState;
    setState(nextState);
  }, []);

  const shopThemeMode: ThemeMode =
    state.settings.themeMode === 'light' ? 'light' : DEFAULT_THEME_MODE;
  const effectiveThemeMode: ThemeMode =
    appearancePreview?.themeMode ??
    (viewMode === 'client' ? (clientThemeOverride ?? shopThemeMode) : shopThemeMode);
  const effectiveBrandPrimary =
    appearancePreview?.brandPrimary || state.settings.brandPrimary || DEFAULT_BRAND_PRIMARY;
  const effectiveBrandSecondary =
    appearancePreview?.brandSecondary || state.settings.brandSecondary || DEFAULT_BRAND_SECONDARY;

  useEffect(() => {
    applyThemeAndPaletteToDocument({
      themeMode: effectiveThemeMode,
      brandPrimary: effectiveBrandPrimary,
      brandSecondary: effectiveBrandSecondary,
    });
  }, [effectiveThemeMode, effectiveBrandPrimary, effectiveBrandSecondary]);

  useEffect(() => {
    document.title = `${state.settings.name} — Agendamento & Gestão`;
  }, [state.settings.name]);

  const evaluateEmailOnboarding = useCallback(
    async (user: User, access: AccessSessionInfo) => {
      const emailLower = (user.email || access.email || '').trim().toLowerCase();
      if (!emailLower) return;
      if (checkedOnboardingEmailRef.current === emailLower) return;
      checkedOnboardingEmailRef.current = emailLower;

      const cacheKey = getEmailOnboardingStorageKey(emailLower);
      const fallbackName =
        user.displayName ||
        (access.name && access.name.toLowerCase() !== emailLower.split('@')[0] ? access.name : '') ||
        '';
      try {
        const status = await getUserOnboardingStatus(emailLower);
        if (status && status.completed) {
          safeStorage.set(cacheKey, '1');
          setNeedsEmailOnboarding(false);
          setOnboardingProfileShopName(status.shopName || stateRef.current.settings.name || '');
          setOnboardingProfileName(status.ownerName || fallbackName);
          setOnboardingProfilePhone(status.phone || '');
          setOnboardingPhoneVerified(status.phoneVerified === true);
        } else {
          setOnboardingProfileShopName(status?.shopName || stateRef.current.settings.name || '');
          setOnboardingProfileName(status?.ownerName || fallbackName);
          setOnboardingProfilePhone(status?.phone || stateRef.current.settings.phone || '');
          setOnboardingPhoneVerified(status?.phoneVerified === true);
          setNeedsEmailOnboarding(true);
        }
      } catch {
        const localSeen = safeStorage.get(cacheKey) === '1';
        setOnboardingProfileShopName(stateRef.current.settings.name || '');
        setOnboardingProfileName(fallbackName);
        setOnboardingProfilePhone(stateRef.current.settings.phone || '');
        setOnboardingPhoneVerified(false);
        setNeedsEmailOnboarding(!localSeen);
      }
    },
    []
  );

  // Listen to Firebase Auth session & resolve role/company access (or self-onboard new Google accounts)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const res = await resolveDetailedFirebaseAccess(user);
          if (res.status === 'granted') {
            const access = res.session;
            setAccessProfile(access);
            setIsCloudAdmin(true);
            setIsAuthenticated(true);
            safeSession.set(AUTH_KEY, 'true');
            if (access.role !== 'master') {
              applyActiveTenant(access.companyId);
            }
            void evaluateEmailOnboarding(user, access);
          } else if (res.status === 'new_user') {
            const provisioned = await provisionSelfOnboardCompanyInCloud({
              email: res.email,
              ownerName: res.displayName,
            });
            setAccessProfile(provisioned);
            setIsCloudAdmin(true);
            setIsAuthenticated(true);
            safeSession.set(AUTH_KEY, 'true');
            applyActiveTenant(provisioned.companyId);
            void evaluateEmailOnboarding(user, provisioned);
          } else if (res.status === 'suspended') {
            setAccessProfile(null);
            setIsCloudAdmin(false);
            setIsAuthenticated(false);
            safeSession.remove(AUTH_KEY);
            safeStorage.remove(AUTH_KEY);
            setNeedsEmailOnboarding(false);
            await signOutFirebase();
            showToast(res.reason, 'error');
          } else {
            setAccessProfile(null);
            setIsCloudAdmin(false);
            setNeedsEmailOnboarding(false);
          }
        } catch {
          setAccessProfile(null);
          setIsCloudAdmin(false);
        }
      } else {
        setAccessProfile(null);
        setIsCloudAdmin(false);
        setIsAuthenticated(false);
        setStaffSession(null);
        safeSession.remove(AUTH_KEY);
        safeStorage.remove(AUTH_KEY);
        safeSession.remove(STAFF_SESSION_KEY);
        safeStorage.remove(STAFF_SESSION_KEY);
        checkedOnboardingEmailRef.current = null;
        setNeedsEmailOnboarding(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [applyActiveTenant, evaluateEmailOnboarding, showToast]);

  // Subscribe to companies, Gmail access list & delegated platform masters
  useEffect(() => {
    if (!authReady || !isCloudAdmin || !accessProfile) {
      setCompanies([]);
      setAccessUsers([]);
      setPlatformMasters([]);
      return;
    }
    const unsubCompanies = subscribeCompanies(
      accessProfile.role,
      accessProfile.companyId,
      setCompanies
    );
    const unsubUsers = subscribeAccessUsers(
      accessProfile.role,
      accessProfile.companyId,
      setAccessUsers
    );
    const unsubMasters = subscribePlatformMasters(
      accessProfile.role === 'master',
      setPlatformMasters
    );
    return () => {
      unsubCompanies();
      unsubUsers();
      unsubMasters();
    };
  }, [authReady, isCloudAdmin, accessProfile]);

  // Public cloud listeners (shop info, services, active barbers for clients, busy slots)
  useEffect(() => {
    if (!authReady) return;
    const tenantId = activeTenantId;
    const unsub = subscribePublicCloudData(
      {
        onShopPublic: (publicData, initialized) => {
          setCloudInitialized(initialized);
          cloudInitializedRef.current = initialized;
          if (initialized && publicData) {
            updateState((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                ...publicData,
              },
            }));
          }
        },
        onServices: (services) => {
          if (cloudInitializedRef.current || services.length > 0) {
            updateState((prev) => ({ ...prev, services }));
          }
        },
        onBarbers: (activeBarbers) => {
          if (!isCloudAdmin && (cloudInitializedRef.current || activeBarbers.length > 0)) {
            updateState((prev) => ({ ...prev, barbers: activeBarbers }));
          }
        },
        onAbsences: (absences) => {
          if (!isCloudAdmin && (cloudInitializedRef.current || absences.length > 0)) {
            updateState((prev) => ({ ...prev, absences }));
          }
        },
        onBusySlots: (slots) => {
          setBusySlots(slots);
        },
      },
      tenantId
    );
    return unsub;
  }, [authReady, isCloudAdmin, activeTenantId, updateState]);

  // Admin cloud bootstrap + full real-time sync scoped to activeTenantId
  useEffect(() => {
    if (!authReady || !isCloudAdmin) return;
    const tenantId = activeTenantId;
    let cancelled = false;
    let unsubAdmin: (() => void) | undefined;

    const startAdminSync = async () => {
      try {
        const initialized = await checkCloudInitialized(tenantId);
        if (cancelled) return;
        if (!initialized) {
          await seedCloudFromState(stateRef.current, tenantId);
          if (cancelled) return;
          setCloudInitialized(true);
          cloudInitializedRef.current = true;
          showToast('Dados sincronizados com a nuvem pela primeira vez!');
        }
      } catch (err) {
        console.error('Erro ao inicializar nuvem:', err);
      }

      if (cancelled) return;

      unsubAdmin = subscribeAdminCloudData(
        {
          onShopPrivate: (priv) => {
            updateState((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                adminUser: priv.adminUser || prev.settings.adminUser,
                adminPass: priv.adminPass || prev.settings.adminPass,
              },
              expenseCategories:
                priv.expenseCategories.length > 0
                  ? priv.expenseCategories
                  : prev.expenseCategories,
              incomeCategories:
                priv.incomeCategories.length > 0
                  ? priv.incomeCategories
                  : prev.incomeCategories,
              whatsappSettings: priv.whatsappSettings
                ? { ...prev.whatsappSettings, ...priv.whatsappSettings }
                : prev.whatsappSettings,
            }));
          },
          onAllBarbers: (barbers) => {
            if (cloudInitializedRef.current || barbers.length > 0) {
              updateState((prev) => ({ ...prev, barbers }));
            }
          },
          onAbsences: (absences) => {
            if (cloudInitializedRef.current || absences.length > 0) {
              updateState((prev) => ({ ...prev, absences }));
            }
          },
          onClients: (clients) => {
            if (cloudInitializedRef.current || clients.length > 0) {
              updateState((prev) => ({ ...prev, clients }));
            }
          },
          onAppointments: (appointments) => {
            if (cloudInitializedRef.current || appointments.length > 0) {
              updateState((prev) => ({ ...prev, appointments }));
            }
          },
          onBankAccounts: (bankAccounts) => {
            if (cloudInitializedRef.current || bankAccounts.length > 0) {
              updateState((prev) => ({ ...prev, bankAccounts }));
            }
          },
          onExpenses: (expenses) => {
            if (cloudInitializedRef.current || expenses.length > 0) {
              updateState((prev) => ({ ...prev, expenses }));
            }
          },
          onFinancialEntries: (financialEntries) => {
            if (cloudInitializedRef.current || financialEntries.length > 0) {
              updateState((prev) => ({ ...prev, financialEntries }));
            }
          },
          onStaffUsers: (staffUsers) => {
            if (staffUsers.length > 0) {
              updateState((prev) => ({ ...prev, staffUsers }));
            }
          },
          onWhatsAppQueue: (whatsappQueue) => {
            if (cloudInitializedRef.current || whatsappQueue.length > 0) {
              updateState((prev) => ({ ...prev, whatsappQueue }));
            }
          },
          onWhatsAppLogs: (whatsappLogs) => {
            if (cloudInitializedRef.current || whatsappLogs.length > 0) {
              updateState((prev) => ({ ...prev, whatsappLogs }));
            }
          },
          onPublicBookings: (bookings: PublicBookingDoc[]) => {
            const pending = bookings.filter(
              (b) => !processingBookingIdsRef.current.has(b.id)
            );
            if (pending.length === 0) return;

            const ops: Parameters<typeof commitOperationsInBatches>[0] = [];
            const workingClients = [...stateRef.current.clients];
            const queuedWaItems: WhatsAppMessageItem[] = [];
            const serviceDurationMap = new Map(
              stateRef.current.services.map((s) => [s.id, s.duration])
            );

            pending.forEach((b) => {
              processingBookingIdsRef.current.add(b.id);
              const cleanPhone = b.clientPhone.replace(/\D/g, '');
              const existingIdx = workingClients.findIndex(
                (c) => c.phone.replace(/\D/g, '') === cleanPhone
              );
              const consentGranted = b.whatsappConsent ?? true;
              let clientObj: ClientItem;
              if (existingIdx >= 0) {
                clientObj = {
                  ...workingClients[existingIdx],
                  name: b.clientName,
                  visits: workingClients[existingIdx].visits + 1,
                  lastVisit: b.date,
                  whatsappConsent: consentGranted,
                  whatsappConsentAt: consentGranted
                    ? workingClients[existingIdx].whatsappConsentAt || new Date().toISOString()
                    : workingClients[existingIdx].whatsappConsentAt,
                };
                workingClients[existingIdx] = clientObj;
              } else {
                clientObj = {
                  id: 'c_' + b.id,
                  name: b.clientName,
                  phone: b.clientPhone,
                  visits: 1,
                  lastVisit: b.date,
                  whatsappConsent: consentGranted,
                  whatsappConsentAt: consentGranted ? new Date().toISOString() : undefined,
                };
                workingClients.push(clientObj);
              }

              const catalogService = stateRef.current.services.find(
                (s) => s.id === b.serviceId
              );
              const catalogBarber = stateRef.current.barbers.find(
                (br) => br.id === b.barberId
              );
              const apptObj: AppointmentItem = {
                id: b.id,
                clientId: clientObj.id,
                clientName: b.clientName,
                clientPhone: b.clientPhone,
                serviceId: b.serviceId,
                serviceName: catalogService?.name || b.serviceName,
                price: catalogService ? catalogService.price : b.price,
                duration:
                  catalogService?.duration ??
                  serviceDurationMap.get(b.serviceId) ??
                  b.duration ??
                  30,
                barberId: b.barberId,
                barberName: catalogBarber?.name || b.barberName,
                date: b.date,
                time: b.time,
                notes: b.notes,
                status: 'Aguardando',
                payment: 'PIX',
                whatsappConsent: consentGranted,
              };

              const waMsg: WhatsAppMessageItem = {
                id: `wa_conf_${apptObj.id}`,
                appointmentId: apptObj.id,
                clientName: apptObj.clientName,
                clientPhone: apptObj.clientPhone,
                barberName: apptObj.barberName,
                appointmentDate: apptObj.date,
                appointmentTime: apptObj.time,
                messageType: 'Confirmacao',
                messageText: buildWhatsAppMessageText({
                  shopName: stateRef.current.settings.name,
                  clientName: apptObj.clientName,
                  serviceName: apptObj.serviceName,
                  barberName: apptObj.barberName,
                  date: apptObj.date,
                  time: apptObj.time,
                  type: 'Confirmacao',
                }),
                status: consentGranted ? 'Pendente' : 'Sem Consentimento',
                attempts: 0,
                scheduledFor: new Date().toISOString(),
                consentGranted,
              };
              queuedWaItems.push(waMsg);

              ops.push({
                type: 'set',
                path: tenantDocPath(tenantId, `clients/${clientObj.id}`),
                data: serializeClient(clientObj),
              });
              ops.push({
                type: 'set',
                path: tenantDocPath(tenantId, `appointments/${apptObj.id}`),
                data: serializeAppointment(apptObj),
              });
              ops.push({
                type: 'set',
                path: tenantDocPath(tenantId, `whatsapp_queue/${waMsg.id}`),
                data: serializeWhatsAppMessage(waMsg),
              });
              const historyPath = getClientHistoryPath(apptObj.clientPhone, apptObj.id, tenantId);
              if (historyPath) {
                ops.push({
                  type: 'set',
                  path: historyPath,
                  data: serializeClientHistoryAppt(apptObj),
                });
              }
              ops.push({
                type: 'delete',
                path: tenantDocPath(tenantId, `public_bookings/${b.id}`),
              });
            });

            if (queuedWaItems.length > 0) {
              updateState((prev) => ({
                ...prev,
                whatsappQueue: [
                  ...(prev.whatsappQueue || []).filter(
                    (m) => !queuedWaItems.some((q) => q.id === m.id)
                  ),
                  ...queuedWaItems,
                ],
              }));
            }

            void commitOperationsInBatches(ops)
              .then(() => {
                if (pending.length === 1) {
                  showToast(`Novo agendamento online de ${pending[0].clientName}!`);
                } else {
                  showToast(`${pending.length} novos agendamentos online sincronizados!`);
                }
              })
              .catch((err) => {
                pending.forEach((b) => processingBookingIdsRef.current.delete(b.id));
                console.error('Erro ao processar agendamentos online:', err);
              });
          },
          onPublicCancellations: (cancellations: PublicCancellationDoc[]) => {
            const pending = cancellations.filter(
              (c) => !processingCancellationIdsRef.current.has(c.id)
            );
            if (pending.length === 0) return;

            const ops: Parameters<typeof commitOperationsInBatches>[0] = [];
            const cancelledNames: string[] = [];

            pending.forEach((c) => {
              processingCancellationIdsRef.current.add(c.id);
              const targetAppt = stateRef.current.appointments.find((a) => a.id === c.id);
              if (targetAppt) {
                if (targetAppt.status !== 'Cancelado' && targetAppt.status !== 'Concluído') {
                  const updatedAppt: AppointmentItem = {
                    ...targetAppt,
                    status: 'Cancelado',
                  };
                  ops.push({
                    type: 'set',
                    path: tenantDocPath(tenantId, `appointments/${updatedAppt.id}`),
                    data: serializeAppointment(updatedAppt),
                  });
                  cancelledNames.push(targetAppt.clientName);
                }
              }
              if (c.slotId) {
                ops.push({
                  type: 'delete',
                  path: tenantDocPath(tenantId, `busy_slots/${c.slotId}`),
                });
              }
              ops.push({
                type: 'delete',
                path: tenantDocPath(tenantId, `public_cancellations/${c.id}`),
              });
            });

            void commitOperationsInBatches(ops)
              .then(() => {
                if (cancelledNames.length === 1) {
                  showToast(`${cancelledNames[0]} cancelou o agendamento online.`);
                } else if (cancelledNames.length > 1) {
                  showToast(`${cancelledNames.length} agendamentos cancelados online.`);
                }
              })
              .catch((err) => {
                pending.forEach((c) => processingCancellationIdsRef.current.delete(c.id));
                console.error('Erro ao processar cancelamentos online:', err);
              });
          },
        },
        tenantId
      );
    };

    void startAdminSync();

    return () => {
      cancelled = true;
      if (unsubAdmin) unsubAdmin();
    };
  }, [authReady, isCloudAdmin, activeTenantId, showToast, updateState]);

  const handleRequestBarberArea = () => {
    if (isAuthenticated && isCloudAdmin) {
      setViewMode('admin');
    } else {
      setLoginModalOpen(true);
    }
  };

  const handleGoogleLogin = async (): Promise<{ ok: boolean; error?: string }> => {
    try {
      const user = await signInWithGoogleAdmin();
      const res = await resolveDetailedFirebaseAccess(user);
      if (res.status === 'suspended') {
        await signOutFirebase();
        return { ok: false, error: res.reason };
      }
      if (res.status === 'unverified') {
        await signOutFirebase();
        return {
          ok: false,
          error: 'Sua conta Google precisa estar com o e-mail verificado para acessar.',
        };
      }

      let access: AccessSessionInfo;
      let wasNewUser = false;
      if (res.status === 'new_user') {
        access = await provisionSelfOnboardCompanyInCloud({
          email: res.email,
          ownerName: res.displayName,
        });
        wasNewUser = true;
      } else {
        access = res.session;
      }

      setFirebaseUser(user);
      setAccessProfile(access);
      setIsCloudAdmin(true);
      setIsAuthenticated(true);
      setStaffSession(null);
      safeSession.remove(STAFF_SESSION_KEY);
      safeStorage.remove(STAFF_SESSION_KEY);
      if (access.role !== 'master') {
        applyActiveTenant(access.companyId);
      }
      void evaluateEmailOnboarding(user, access);
      safeSession.set(AUTH_KEY, 'true');
      safeStorage.set(AUTH_KEY, 'true');
      setLoginModalOpen(false);
      setViewMode('admin');
      showToast(
        wasNewUser
          ? 'Ambiente criado na nuvem! Complete seu primeiro acesso no Onboard.'
          : 'Conectado à nuvem! Sincronização automática ativada.'
      );
      return { ok: true };
    } catch (error) {
      console.error('Erro no login com Google:', error);
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code || '')
          : '';
      const msg = error instanceof Error ? error.message : String(error || '');
      const currentHost =
        typeof window !== 'undefined' && window.location?.hostname
          ? window.location.hostname
          : 'este domínio';

      if (
        code === 'auth/popup-closed-by-user' ||
        msg.includes('popup-closed-by-user')
      ) {
        return {
          ok: false,
          error: 'Janela de login fechada. Clique novamente para escolher sua conta Google.',
        };
      }
      if (
        code === 'auth/cancelled-popup-request' ||
        msg.includes('cancelled-popup-request')
      ) {
        return {
          ok: false,
          error: 'Já existe uma janela de login aberta. Feche-a e tente novamente.',
        };
      }
      if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
        return {
          ok: false,
          error:
            'O navegador bloqueou a janela do Google. Libere pop-ups para este site e tente novamente.',
        };
      }
      if (
        code === 'auth/unauthorized-domain' ||
        msg.includes('unauthorized-domain')
      ) {
        return {
          ok: false,
          error: `O domínio "${currentHost}" ainda não está autorizado no Firebase Authentication. Adicione-o em Authentication → Settings → Authorized domains no Console do Firebase.`,
        };
      }
      if (
        code === 'auth/operation-not-allowed' ||
        msg.includes('operation-not-allowed')
      ) {
        return {
          ok: false,
          error:
            'O provedor Google não está ativado no Firebase Authentication. Ative-o em Sign-in method no Console do Firebase.',
        };
      }
      if (
        code === 'auth/network-request-failed' ||
        msg.includes('network-request-failed')
      ) {
        return {
          ok: false,
          error: 'Falha de conexão ao autenticar com o Google. Verifique sua internet e tente novamente.',
        };
      }
      if (
        code === 'auth/account-exists-with-different-credential' ||
        msg.includes('account-exists-with-different-credential')
      ) {
        return {
          ok: false,
          error: 'Este e-mail já está vinculado a outro método de login.',
        };
      }
      if (msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED')) {
        return {
          ok: false,
          error:
            'Sua conta Google autenticou, mas o acesso ao banco de dados foi negado pelas regras de segurança.',
        };
      }
      return {
        ok: false,
        error: `Não foi possível autenticar com o Google${code ? ` (${code})` : ''}. Tente novamente.`,
      };
    }
  };

  const handleConnectGoogleCloud = async () => {
    const res = await handleGoogleLogin();
    if (!res.ok && res.error) {
      showToast(res.error, 'error');
    }
  };

  const handleForcePushLocalToCloud = async () => {
    if (!isCloudAdmin) return;
    try {
      await seedCloudFromState(stateRef.current, activeTenantIdRef.current);
      setCloudInitialized(true);
      cloudInitializedRef.current = true;
      showToast('Todos os dados deste dispositivo foram enviados para a nuvem!');
    } catch {
      showToast('Falha ao enviar dados para a nuvem.', 'error');
    }
  };

  const handleSwitchTenant = (nextTenantId: string) => {
    if (accessProfile?.role !== 'master') {
      showToast('Apenas o Proprietário Master pode alternar entre empresas.', 'error');
      return;
    }
    applyActiveTenant(nextTenantId);
    const label =
      nextTenantId === INDIVIDUAL_TENANT_ID
        ? 'Meu Ambiente Pessoal (Master)'
        : companies.find((c) => c.id === nextTenantId)?.name || 'Empresa selecionada';
    showToast(`Ambiente alterado para: ${label}`);
  };

  const handleCreateCompany = async (params: {
    name: string;
    ownerEmail?: string;
    ownerName?: string;
  }): Promise<boolean> => {
    if (accessProfile?.role !== 'master') {
      showToast('Apenas o Proprietário Master pode criar novas empresas.', 'error');
      return false;
    }
    try {
      const created = await createIsolatedCompanyInCloud({
        ...params,
        createdByEmail: accessProfile.email,
      });
      showToast(`Empresa "${created.name}" criada com banco isolado na nuvem!`);
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao criar empresa.', 'error');
      return false;
    }
  };

  const handleDeleteCompany = async (companyId: string): Promise<void> => {
    if (accessProfile?.role !== 'master') {
      showToast('Apenas o Proprietário Master pode excluir empresas.', 'error');
      return;
    }
    try {
      if (activeTenantIdRef.current === companyId) {
        applyActiveTenant(INDIVIDUAL_TENANT_ID);
      }
      await deleteCompanyFromCloud(companyId, accessUsers);
      showToast('Empresa e seu banco de dados isolado foram removidos.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao remover empresa.', 'error');
    }
  };

  const handleSaveAccessUser = async (params: {
    email: string;
    name: string;
    companyId: string;
    role: CompanyUserRole;
  }): Promise<boolean> => {
    if (!accessProfile || accessProfile.role === 'secundario') {
      showToast('Você não tem permissão para liberar acessos.', 'error');
      return false;
    }
    const targetCompanyId =
      accessProfile.role === 'master' ? params.companyId : accessProfile.companyId;
    const targetRole: CompanyUserRole =
      accessProfile.role === 'master' ? params.role : 'secundario';
    const targetCompanyName =
      targetCompanyId === INDIVIDUAL_TENANT_ID
        ? 'Individual'
        : companies.find((c) => c.id === targetCompanyId)?.name || accessProfile.companyName;

    try {
      await upsertAccessUserInCloud({
        email: params.email,
        name: params.name,
        companyId: targetCompanyId,
        companyName: targetCompanyName,
        role: targetRole,
        createdByEmail: accessProfile.email,
      });
      showToast(`Acesso liberado para ${params.email.trim().toLowerCase()}!`);
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao liberar acesso.', 'error');
      return false;
    }
  };

  const handleDeleteAccessUser = async (email: string): Promise<void> => {
    if (!accessProfile || accessProfile.role === 'secundario') {
      showToast('Você não tem permissão para remover acessos.', 'error');
      return;
    }
    try {
      await deleteAccessUserFromCloud(email);
      showToast(`Acesso removido para ${email}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao remover acesso.', 'error');
    }
  };

  const handleToggleCompanySuspended = async (
    companyId: string,
    suspended: boolean
  ): Promise<void> => {
    if (accessProfile?.role !== 'master') {
      showToast('Apenas o Proprietário Master pode suspender ou reativar empresas.', 'error');
      return;
    }
    try {
      await toggleCompanySuspendedInCloud(companyId, suspended);
      showToast(suspended ? 'Empresa suspensa com sucesso.' : 'Empresa reativada!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao atualizar status da empresa.', 'error');
    }
  };

  const handleToggleAccessUserSuspended = async (
    email: string,
    suspended: boolean
  ): Promise<void> => {
    if (!accessProfile || accessProfile.role === 'secundario') {
      showToast('Você não tem permissão para suspender ou reativar usuários.', 'error');
      return;
    }
    try {
      await toggleAccessUserSuspendedInCloud(email, suspended);
      showToast(suspended ? `Acesso suspenso para ${email}.` : `Acesso reativado para ${email}!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao atualizar acesso.', 'error');
    }
  };

  const handleAddPlatformMaster = async (params: {
    email: string;
    name?: string;
  }): Promise<boolean> => {
    if (accessProfile?.role !== 'master') {
      showToast('Apenas um Administrador Master pode delegar novos Masters.', 'error');
      return false;
    }
    try {
      await upsertPlatformMasterInCloud({
        email: params.email,
        name: params.name,
        createdByEmail: accessProfile.email,
      });
      showToast(`Master adicionado para ${params.email.trim().toLowerCase()}!`);
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao adicionar Master.', 'error');
      return false;
    }
  };

  const handleTogglePlatformMasterActive = async (
    email: string,
    active: boolean
  ): Promise<void> => {
    if (accessProfile?.role !== 'master') {
      showToast('Apenas um Administrador Master pode suspender ou reativar Masters.', 'error');
      return;
    }
    try {
      await togglePlatformMasterActiveInCloud(email, active);
      showToast(active ? `Master ${email} reativado!` : `Master ${email} suspenso.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao atualizar Master.', 'error');
    }
  };

  const handleDeletePlatformMaster = async (email: string): Promise<void> => {
    if (accessProfile?.role !== 'master') {
      showToast('Apenas um Administrador Master pode remover Masters.', 'error');
      return;
    }
    try {
      await deletePlatformMasterFromCloud(email);
      showToast(`Master ${email} removido da plataforma.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao remover Master.', 'error');
    }
  };

  const handleProfileLogin = async (params: {
    role: StaffRole;
    username: string;
    password: string;
    remember: boolean;
  }): Promise<{ ok: boolean; error?: string }> => {
    const cleanUser = params.username.trim().toLowerCase();
    const current = stateRef.current;
    const ownerUserMatches =
      cleanUser === current.settings.adminUser.trim().toLowerCase();
    const ownerStaffDoc = (current.staffUsers || []).find(
      (u) => u.role === 'proprietario' && u.username.trim().toLowerCase() === cleanUser
    );

    if (!ownerUserMatches && !ownerStaffDoc) {
      return { ok: false, error: 'Usuário do proprietário não encontrado.' };
    }

    if (ownerStaffDoc && !ownerStaffDoc.active) {
      return {
        ok: false,
        error: 'Este acesso está desativado. Entre em contato com o suporte.',
      };
    }

    let valid = false;
    if (ownerStaffDoc?.passwordHash) {
      valid = await verifyStaffPassword(params.password, ownerStaffDoc.passwordHash);
    }

    if (!valid) {
      return { ok: false, error: 'Senha incorreta. Tente novamente.' };
    }

    const sessionObj: StaffSession = {
      userId: ownerStaffDoc?.id || 'owner_admin',
      name: ownerStaffDoc?.name || current.settings.adminUser || 'Proprietário',
      username: cleanUser,
      role: 'proprietario',
    };

    setStaffSession(sessionObj);
    safeSession.set(STAFF_SESSION_KEY, JSON.stringify(sessionObj));
    if (params.remember) {
      safeStorage.set(STAFF_SESSION_KEY, JSON.stringify(sessionObj));
      safeStorage.set(AUTH_KEY, 'true');
    } else {
      safeStorage.remove(STAFF_SESSION_KEY);
    }

    setIsAuthenticated(true);
    safeSession.set(AUTH_KEY, 'true');
    setLoginModalOpen(false);
    setViewMode('admin');
    showToast('Bem-vindo ao BarberApp!');
    return { ok: true };
  };

  const handleLoginSuccess = (remember: boolean) => {
    setIsAuthenticated(true);
    safeSession.set(AUTH_KEY, 'true');
    if (remember) {
      safeStorage.set(AUTH_KEY, 'true');
    }
    setLoginModalOpen(false);
    setViewMode('admin');
    showToast('Bem-vindo à Área do Barbeiro!');
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    setIsCloudAdmin(false);
    setAccessProfile(null);
    setStaffSession(null);
    checkedOnboardingEmailRef.current = null;
    setNeedsEmailOnboarding(false);
    safeSession.remove(AUTH_KEY);
    safeStorage.remove(AUTH_KEY);
    safeSession.remove(STAFF_SESSION_KEY);
    safeStorage.remove(STAFF_SESSION_KEY);
    safeSession.remove(ACTIVE_TENANT_SESSION_KEY);
    try {
      const urlTenant = new URLSearchParams(window.location.search).get('empresa')?.trim();
      if (!urlTenant) {
        applyActiveTenant(INDIVIDUAL_TENANT_ID);
      }
    } catch {
      applyActiveTenant(INDIVIDUAL_TENANT_ID);
    }
    setViewMode('client');
    if (firebaseUser) {
      void signOutFirebase();
    }
    showToast('Sessão encerrada com segurança.');
  };

  const enqueueWhatsAppItem = (
    appt: AppointmentItem,
    type: WhatsAppMessageType,
    consentGranted: boolean
  ): WhatsAppMessageItem => {
    const waMsg: WhatsAppMessageItem = {
      id: `wa_${type.toLowerCase()}_${appt.id}_${Date.now()}`,
      appointmentId: appt.id,
      clientName: appt.clientName,
      clientPhone: appt.clientPhone,
      barberName: appt.barberName,
      appointmentDate: appt.date,
      appointmentTime: appt.time,
      messageType: type,
      messageText: buildWhatsAppMessageText({
        shopName: stateRef.current.settings.name,
        clientName: appt.clientName,
        serviceName: appt.serviceName,
        barberName: appt.barberName,
        date: appt.date,
        time: appt.time,
        type,
      }),
      status: consentGranted ? 'Pendente' : 'Sem Consentimento',
      attempts: 0,
      scheduledFor: new Date().toISOString(),
      consentGranted,
    };

    updateState((prev) => ({
      ...prev,
      whatsappQueue: [waMsg, ...(prev.whatsappQueue || [])],
    }));

    if (isCloudAdmin) {
      void writeSingleDoc(
        tenantDocPath(activeTenantIdRef.current, `whatsapp_queue/${waMsg.id}`),
        serializeWhatsAppMessage(waMsg)
      );
    }
    return waMsg;
  };

  const handleClientBooking = (params: {
    clientName: string;
    clientPhone: string;
    notes: string;
    service: ServiceItem;
    barber: BarberItem;
    date: string;
    time: string;
    whatsappConsent: boolean;
  }): AppointmentItem => {
    const cleanTargetPhone = params.clientPhone.replace(/\D/g, '');
    const existingClient = stateRef.current.clients.find(
      (c) => c.phone.replace(/\D/g, '') === cleanTargetPhone
    );
    const clientId = existingClient ? existingClient.id : 'c' + Date.now();
    const apptId = 'a' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
    const consentTimestamp = params.whatsappConsent
      ? existingClient?.whatsappConsentAt || new Date().toISOString()
      : existingClient?.whatsappConsentAt;

    const newAppt: AppointmentItem = {
      id: apptId,
      clientId,
      clientName: params.clientName,
      clientPhone: params.clientPhone,
      serviceId: params.service.id,
      serviceName: params.service.name,
      price: params.service.price,
      duration: params.service.duration,
      barberId: params.barber.id,
      barberName: params.barber.name,
      date: params.date,
      time: params.time,
      notes: params.notes,
      status: 'Aguardando',
      payment: 'PIX',
      whatsappConsent: params.whatsappConsent,
    };

    const nextClientObj: ClientItem = existingClient
      ? {
          ...existingClient,
          name: params.clientName,
          visits: existingClient.visits + 1,
          lastVisit: params.date,
          whatsappConsent: params.whatsappConsent,
          whatsappConsentAt: consentTimestamp,
        }
      : {
          id: clientId,
          name: params.clientName,
          phone: params.clientPhone,
          visits: 1,
          lastVisit: params.date,
          whatsappConsent: params.whatsappConsent,
          whatsappConsentAt: consentTimestamp,
        };

    updateState((prev) => {
      const idx = prev.clients.findIndex(
        (c) => c.phone.replace(/\D/g, '') === cleanTargetPhone
      );
      const nextClients =
        idx >= 0
          ? prev.clients.map((c, i) => (i === idx ? nextClientObj : c))
          : [...prev.clients, nextClientObj];

      return {
        ...prev,
        clients: nextClients,
        appointments: [...prev.appointments, newAppt],
      };
    });

    enqueueWhatsAppItem(newAppt, 'Confirmacao', params.whatsappConsent);

    if (isCloudAdmin) {
      const tenantId = activeTenantIdRef.current;
      const slotId = getSlotDocId(params.barber.id, params.date, params.time);
      const ops: Parameters<typeof commitOperationsInBatches>[0] = [
        {
          type: 'set',
          path: tenantDocPath(tenantId, `clients/${nextClientObj.id}`),
          data: serializeClient(nextClientObj),
        },
        {
          type: 'set',
          path: tenantDocPath(tenantId, `appointments/${newAppt.id}`),
          data: serializeAppointment(newAppt),
        },
        {
          type: 'set',
          path: tenantDocPath(tenantId, `busy_slots/${slotId}`),
          data: {
            barberId: params.barber.id,
            date: params.date,
            time: params.time,
            status: 'Aguardando',
            duration: params.service.duration,
            bookingId: newAppt.id,
            createdAt: serverTimestamp(),
          },
        },
      ];
      const historyPath = getClientHistoryPath(params.clientPhone, newAppt.id, tenantId);
      if (historyPath) {
        ops.push({
          type: 'set',
          path: historyPath,
          data: serializeClientHistoryAppt(newAppt),
        });
      }
      void commitOperationsInBatches(ops);
    } else if (cloudInitializedRef.current) {
      void submitPublicBookingToCloud({
        bookingId: apptId,
        clientName: params.clientName,
        clientPhone: params.clientPhone,
        notes: params.notes,
        service: params.service,
        barber: params.barber,
        date: params.date,
        time: params.time,
        whatsappConsent: params.whatsappConsent,
        tenantId: activeTenantIdRef.current,
      }).catch(() => {
        showToast(
          'Esse horário acabou de ser reservado por outro cliente. Escolha outro horário.',
          'error'
        );
      });
    }

    showToast('Agendamento realizado com sucesso!');
    return newAppt;
  };

  const handleCancelClientAppointment = async (appt: ClientHistoryItem) => {
    const existingLocal = stateRef.current.appointments.find((a) => a.id === appt.id);
    const updatedLocalAppt: AppointmentItem | null = existingLocal
      ? { ...existingLocal, status: 'Cancelado' }
      : null;

    if (updatedLocalAppt) {
      updateState((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) => (a.id === appt.id ? updatedLocalAppt : a)),
      }));
    }

    const phoneDigits = normalizePhoneDigits(
      safeSession.get('fsena_client_phone_session') ||
        existingLocal?.clientPhone ||
        ''
    ).slice(0, 15);

    const tenantId = activeTenantIdRef.current;

    if (isCloudAdmin) {
      const ops: Parameters<typeof commitOperationsInBatches>[0] = [];
      if (updatedLocalAppt) {
        ops.push({
          type: 'set',
          path: tenantDocPath(tenantId, `appointments/${updatedLocalAppt.id}`),
          data: serializeAppointment(updatedLocalAppt),
        });
      }
      if (isValidPhoneKey(phoneDigits)) {
        const historyPath = getClientHistoryPath(phoneDigits, appt.id, tenantId);
        if (historyPath) {
          ops.push({
            type: 'set',
            path: historyPath,
            data: serializeClientHistoryAppt({
              ...(updatedLocalAppt || {
                id: appt.id,
                clientId: 'c_' + appt.id,
                clientName: appt.clientName,
                clientPhone: phoneDigits,
                serviceId: appt.serviceId,
                serviceName: appt.serviceName,
                price: appt.price,
                duration: appt.duration,
                barberId: appt.barberId,
                barberName: appt.barberName,
                date: appt.date,
                time: appt.time,
                notes: appt.notes,
                payment: appt.payment,
                status: 'Cancelado',
              }),
              status: 'Cancelado',
            }),
          });
        }
      }
      await commitOperationsInBatches(ops);
      await syncBusySlot(
        appt.barberId,
        appt.date,
        appt.time,
        'Cancelado',
        undefined,
        undefined,
        tenantId
      );
    } else if (cloudInitializedRef.current && isValidPhoneKey(phoneDigits)) {
      await cancelClientBookingInCloud({
        apptId: appt.id,
        phoneDigits,
        barberId: appt.barberId,
        date: appt.date,
        time: appt.time,
        tenantId,
      });
    }

    showToast('Agendamento cancelado e horário liberado!');
  };

  const handleUpdateApptStatus = (id: string, status: AppointmentStatus) => {
    const current = stateRef.current;
    const existing = current.appointments.find((a) => a.id === id);
    if (!existing) return;

    const shouldRevert =
      existing.status === 'Concluído' &&
      status !== 'Concluído' &&
      Boolean(existing.bankAccountId);

    const apptDuration =
      existing.duration ??
      current.services.find((s) => s.id === existing.serviceId)?.duration ??
      30;

    const revertedAmount = getAppointmentRevenue(existing);
    const nowIso = new Date().toISOString();

    const updatedAppt: AppointmentItem = {
      ...existing,
      duration: apptDuration,
      status,
      arrivedAt: status === 'Cliente Chegou' ? existing.arrivedAt || nowIso : existing.arrivedAt,
      startedAt: status === 'Em Atendimento' ? existing.startedAt || nowIso : existing.startedAt,
      bankAccountId: shouldRevert ? undefined : existing.bankAccountId,
      bankAccountName: shouldRevert ? undefined : existing.bankAccountName,
      finalPrice: shouldRevert ? undefined : existing.finalPrice,
      commissionRate: shouldRevert ? undefined : existing.commissionRate,
      commissionAmount: shouldRevert ? undefined : existing.commissionAmount,
      completedAt: shouldRevert ? undefined : existing.completedAt,
    };

    const updatedBank =
      shouldRevert && existing.bankAccountId
        ? current.bankAccounts.find((b) => b.id === existing.bankAccountId)
        : undefined;
    const nextBank = updatedBank
      ? {
          ...updatedBank,
          balance: roundCurrency(Number(updatedBank.balance) - revertedAmount),
        }
      : undefined;

    updateState((prev) => ({
      ...prev,
      appointments: prev.appointments.map((a) => (a.id === id ? updatedAppt : a)),
      bankAccounts: nextBank
        ? prev.bankAccounts.map((b) => (b.id === nextBank.id ? nextBank : b))
        : prev.bankAccounts,
    }));

    if (status === 'Cancelado') {
      const matchedClient = current.clients.find(
        (c) =>
          c.id === existing.clientId ||
          normalizePhoneDigits(c.phone) === normalizePhoneDigits(existing.clientPhone)
      );
      const consent = existing.whatsappConsent ?? matchedClient?.whatsappConsent ?? true;
      enqueueWhatsAppItem(updatedAppt, 'Cancelamento', consent);
    }

    if (isCloudAdmin) {
      const tenantId = activeTenantIdRef.current;
      const ops: Parameters<typeof commitOperationsInBatches>[0] = [
        {
          type: 'set',
          path: tenantDocPath(tenantId, `appointments/${updatedAppt.id}`),
          data: serializeAppointment(updatedAppt),
        },
      ];
      const historyPath = getClientHistoryPath(updatedAppt.clientPhone, updatedAppt.id, tenantId);
      if (historyPath) {
        ops.push({
          type: 'set',
          path: historyPath,
          data: serializeClientHistoryAppt(updatedAppt),
        });
      }
      if (nextBank) {
        ops.push({
          type: 'set',
          path: tenantDocPath(tenantId, `bank_accounts/${nextBank.id}`),
          data: serializeBankAccount(nextBank),
        });
      }
      void commitOperationsInBatches(ops);
      void syncBusySlot(
        updatedAppt.barberId,
        updatedAppt.date,
        updatedAppt.time,
        status,
        apptDuration,
        updatedAppt.id,
        tenantId
      );
    }

    if (shouldRevert) {
      showToast(
        `Status atualizado para ${status} e ${formatBRL(revertedAmount)} estornado de ${
          existing.bankAccountName || 'conta'
        }.`
      );
    } else if (status === 'Faltou') {
      showToast('Falta registrada e horário liberado na grade.');
    } else {
      showToast(`Status atualizado para ${status}.`);
    }
  };

  const handleRevertAppointment = (appointmentId: string) => {
    const current = stateRef.current;
    const appt = current.appointments.find((a) => a.id === appointmentId);
    if (!appt || appt.status !== 'Concluído') return;

    const acc = appt.bankAccountId
      ? current.bankAccounts.find((b) => b.id === appt.bankAccountId)
      : undefined;

    const apptDuration =
      appt.duration ?? current.services.find((s) => s.id === appt.serviceId)?.duration ?? 30;
    const revertedAmount = getAppointmentRevenue(appt);

    const updatedAppt: AppointmentItem = {
      ...appt,
      duration: apptDuration,
      status: 'Confirmado',
      bankAccountId: undefined,
      bankAccountName: undefined,
      finalPrice: undefined,
      commissionRate: undefined,
      commissionAmount: undefined,
      completedAt: undefined,
    };

    const nextBank = acc
      ? {
          ...acc,
          balance: roundCurrency(Number(acc.balance) - revertedAmount),
        }
      : undefined;

    updateState((prev) => ({
      ...prev,
      appointments: prev.appointments.map((a) => (a.id === appointmentId ? updatedAppt : a)),
      bankAccounts: nextBank
        ? prev.bankAccounts.map((b) => (b.id === nextBank.id ? nextBank : b))
        : prev.bankAccounts,
    }));

    if (isCloudAdmin) {
      const tenantId = activeTenantIdRef.current;
      const ops: Parameters<typeof commitOperationsInBatches>[0] = [
        {
          type: 'set',
          path: tenantDocPath(tenantId, `appointments/${updatedAppt.id}`),
          data: serializeAppointment(updatedAppt),
        },
      ];
      const historyPath = getClientHistoryPath(updatedAppt.clientPhone, updatedAppt.id, tenantId);
      if (historyPath) {
        ops.push({
          type: 'set',
          path: historyPath,
          data: serializeClientHistoryAppt(updatedAppt),
        });
      }
      if (nextBank) {
        ops.push({
          type: 'set',
          path: tenantDocPath(tenantId, `bank_accounts/${nextBank.id}`),
          data: serializeBankAccount(nextBank),
        });
      }
      void commitOperationsInBatches(ops);
      void syncBusySlot(
        updatedAppt.barberId,
        updatedAppt.date,
        updatedAppt.time,
        'Confirmado',
        apptDuration,
        updatedAppt.id,
        tenantId
      );
    }

    if (acc) {
      showToast(
        `Atendimento estornado! ${formatBRL(revertedAmount)} revertido do saldo de ${acc.name}.`
      );
    } else {
      showToast('Atendimento reaberto para Confirmado.');
    }
  };

  const handleCompleteAppointment = (
    appointmentId: string,
    payment: PaymentMethod,
    bankAccountId: string,
    finalPrice?: number,
    commissionRate?: number
  ) => {
    const current = stateRef.current;
    const appt = current.appointments.find((a) => a.id === appointmentId);
    const acc = current.bankAccounts.find((b) => b.id === bankAccountId);
    if (!appt || !acc || appt.status === 'Concluído') return;

    const apptDuration =
      appt.duration ?? current.services.find((s) => s.id === appt.serviceId)?.duration ?? 30;
    const barber = current.barbers.find((b) => b.id === appt.barberId);
    const effectiveFinalPrice = Math.max(
      0,
      roundCurrency(typeof finalPrice === 'number' ? finalPrice : Number(appt.price) || 0)
    );
    const effectiveRate = Math.min(
      100,
      Math.max(0, typeof commissionRate === 'number' ? commissionRate : barber?.commission ?? 0)
    );
    const commissionAmount = roundCurrency((effectiveFinalPrice * effectiveRate) / 100);

    const updatedAppt: AppointmentItem = {
      ...appt,
      duration: apptDuration,
      status: 'Concluído',
      payment,
      bankAccountId: acc.id,
      bankAccountName: acc.name,
      finalPrice: effectiveFinalPrice,
      commissionRate: effectiveRate,
      commissionAmount,
      completedAt: new Date().toISOString(),
    };

    const nextBank: BankAccountItem = {
      ...acc,
      balance: roundCurrency(Number(acc.balance) + effectiveFinalPrice),
    };

    updateState((prev) => {
      const targetAppt = prev.appointments.find((a) => a.id === appointmentId);
      if (!targetAppt || targetAppt.status === 'Concluído') return prev;
      return {
        ...prev,
        appointments: prev.appointments.map((a) =>
          a.id === appointmentId ? updatedAppt : a
        ),
        bankAccounts: prev.bankAccounts.map((b) =>
          b.id === acc.id ? nextBank : b
        ),
      };
    });

    if (isCloudAdmin) {
      const tenantId = activeTenantIdRef.current;
      const ops: Parameters<typeof commitOperationsInBatches>[0] = [
        {
          type: 'set',
          path: tenantDocPath(tenantId, `appointments/${updatedAppt.id}`),
          data: serializeAppointment(updatedAppt),
        },
        {
          type: 'set',
          path: tenantDocPath(tenantId, `bank_accounts/${nextBank.id}`),
          data: serializeBankAccount(nextBank),
        },
      ];
      const historyPath = getClientHistoryPath(updatedAppt.clientPhone, updatedAppt.id, tenantId);
      if (historyPath) {
        ops.push({
          type: 'set',
          path: historyPath,
          data: serializeClientHistoryAppt(updatedAppt),
        });
      }
      void commitOperationsInBatches(ops);
      void syncBusySlot(
        updatedAppt.barberId,
        updatedAppt.date,
        updatedAppt.time,
        'Concluído',
        apptDuration,
        updatedAppt.id,
        tenantId
      );
    }

    showToast(
      `Atendimento concluído! ${formatBRL(effectiveFinalPrice)} (${payment}) em ${acc.name} · Comissão: ${formatBRL(commissionAmount)}.`
    );
  };

  const handleSaveManualBooking = (data: {
    editingId?: string;
    clientName: string;
    clientPhone: string;
    service: ServiceItem;
    barber: BarberItem;
    date: string;
    time: string;
    payment: PaymentMethod;
    status: 'Confirmado' | 'Aguardando' | 'Cliente Chegou' | 'Em Atendimento';
    notes: string;
    whatsappConsent: boolean;
  }) => {
    const current = stateRef.current;
    const serviceDurations = new Map(current.services.map((s) => [s.id, s.duration]));
    const conflict = checkAppointmentConflict({
      barberId: data.barber.id,
      date: data.date,
      time: data.time,
      durationMin: data.service.duration,
      appointments: current.appointments,
      absences: current.absences,
      shopHours: current.settings.hours,
      barber: data.barber,
      serviceDurations,
      excludeAppointmentId: data.editingId,
    });
    if (conflict.hasConflict) {
      showToast(conflict.message || 'Conflito de horário detectado.', 'error');
      return;
    }

    const cleanTargetPhone = data.clientPhone.replace(/\D/g, '');
    const existingClient = current.clients.find(
      (c) => c.phone.replace(/\D/g, '') === cleanTargetPhone
    );

    if (data.editingId) {
      const existingAppt = current.appointments.find((a) => a.id === data.editingId);
      if (!existingAppt) return;

      const updatedAppt: AppointmentItem = {
        ...existingAppt,
        clientName: data.clientName,
        clientPhone: data.clientPhone,
        serviceId: data.service.id,
        serviceName: data.service.name,
        price: data.service.price,
        duration: data.service.duration,
        barberId: data.barber.id,
        barberName: data.barber.name,
        date: data.date,
        time: data.time,
        payment: data.payment,
        status: existingAppt.status === 'Concluído' ? 'Concluído' : data.status,
        notes: data.notes || undefined,
        whatsappConsent: data.whatsappConsent,
      };

      updateState((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) =>
          a.id === updatedAppt.id ? updatedAppt : a
        ),
        clients: existingClient
          ? prev.clients.map((c) =>
              c.id === existingClient.id
                ? {
                    ...c,
                    name: data.clientName,
                    whatsappConsent: data.whatsappConsent,
                    whatsappConsentAt: data.whatsappConsent
                      ? c.whatsappConsentAt || new Date().toISOString()
                      : c.whatsappConsentAt,
                  }
                : c
            )
          : prev.clients,
      }));

      if (isCloudAdmin) {
        const tenantId = activeTenantIdRef.current;
        const ops: Parameters<typeof commitOperationsInBatches>[0] = [
          {
            type: 'set',
            path: tenantDocPath(tenantId, `appointments/${updatedAppt.id}`),
            data: serializeAppointment(updatedAppt),
          },
        ];
        if (
          existingAppt.barberId !== data.barber.id ||
          existingAppt.date !== data.date ||
          existingAppt.time !== data.time
        ) {
          const oldSlotId = getSlotDocId(existingAppt.barberId, existingAppt.date, existingAppt.time);
          ops.push({ type: 'delete', path: tenantDocPath(tenantId, `busy_slots/${oldSlotId}`) });
        }
        const historyPath = getClientHistoryPath(updatedAppt.clientPhone, updatedAppt.id, tenantId);
        if (historyPath) {
          ops.push({
            type: 'set',
            path: historyPath,
            data: serializeClientHistoryAppt(updatedAppt),
          });
        }
        void commitOperationsInBatches(ops);
        void syncBusySlot(
          updatedAppt.barberId,
          updatedAppt.date,
          updatedAppt.time,
          updatedAppt.status,
          updatedAppt.duration,
          updatedAppt.id,
          tenantId
        );
      }

      showToast('Agendamento atualizado com sucesso!');
      return;
    }

    const clientId = existingClient ? existingClient.id : 'c' + Date.now();
    const consentTimestamp = data.whatsappConsent
      ? existingClient?.whatsappConsentAt || new Date().toISOString()
      : existingClient?.whatsappConsentAt;

    const nextClient: ClientItem = existingClient
      ? {
          ...existingClient,
          name: data.clientName,
          visits: existingClient.visits + 1,
          lastVisit: data.date,
          whatsappConsent: data.whatsappConsent,
          whatsappConsentAt: consentTimestamp,
        }
      : {
          id: clientId,
          name: data.clientName,
          phone: data.clientPhone,
          visits: 1,
          lastVisit: data.date,
          whatsappConsent: data.whatsappConsent,
          whatsappConsentAt: consentTimestamp,
        };

    const initialStatus: AppointmentStatus = data.status || 'Confirmado';

    const newAppt: AppointmentItem = {
      id: 'a' + Date.now(),
      clientId,
      clientName: data.clientName,
      clientPhone: data.clientPhone,
      serviceId: data.service.id,
      serviceName: data.service.name,
      price: data.service.price,
      duration: data.service.duration,
      barberId: data.barber.id,
      barberName: data.barber.name,
      date: data.date,
      time: data.time,
      status: initialStatus,
      payment: data.payment,
      notes: data.notes || undefined,
      whatsappConsent: data.whatsappConsent,
      arrivedAt: initialStatus === 'Cliente Chegou' ? new Date().toISOString() : undefined,
      startedAt: initialStatus === 'Em Atendimento' ? new Date().toISOString() : undefined,
    };

    updateState((prev) => {
      const idx = prev.clients.findIndex(
        (c) => c.phone.replace(/\D/g, '') === cleanTargetPhone
      );
      const nextClients =
        idx >= 0
          ? prev.clients.map((c, i) => (i === idx ? nextClient : c))
          : [...prev.clients, nextClient];

      return {
        ...prev,
        clients: nextClients,
        appointments: [...prev.appointments, newAppt],
      };
    });

    enqueueWhatsAppItem(newAppt, 'Confirmacao', data.whatsappConsent);

    if (isCloudAdmin) {
      const tenantId = activeTenantIdRef.current;
      const ops: Parameters<typeof commitOperationsInBatches>[0] = [
        {
          type: 'set',
          path: tenantDocPath(tenantId, `clients/${nextClient.id}`),
          data: serializeClient(nextClient),
        },
        {
          type: 'set',
          path: tenantDocPath(tenantId, `appointments/${newAppt.id}`),
          data: serializeAppointment(newAppt),
        },
      ];
      const historyPath = getClientHistoryPath(newAppt.clientPhone, newAppt.id, tenantId);
      if (historyPath) {
        ops.push({
          type: 'set',
          path: historyPath,
          data: serializeClientHistoryAppt(newAppt),
        });
      }
      void commitOperationsInBatches(ops);
      void syncBusySlot(
        newAppt.barberId,
        newAppt.date,
        newAppt.time,
        initialStatus,
        newAppt.duration,
        newAppt.id,
        tenantId
      );
    }

    showToast('Agendamento salvo!');
  };

  const handleSaveService = (service: ServiceItem, isEdit: boolean) => {
    updateState((prev) => ({
      ...prev,
      services: isEdit
        ? prev.services.map((s) => (s.id === service.id ? service : s))
        : [...prev.services, service],
    }));

    if (isCloudAdmin) {
      void writeSingleDoc(
        tenantDocPath(activeTenantIdRef.current, `services/${service.id}`),
        serializeService(service)
      );
    }

    showToast('Serviço salvo!');
  };

  const handleDeleteService = (id: string) => {
    updateState((prev) => ({
      ...prev,
      services: prev.services.filter((s) => s.id !== id),
    }));

    if (isCloudAdmin) {
      void deleteSingleDoc(tenantDocPath(activeTenantIdRef.current, `services/${id}`));
    }

    showToast('Serviço removido.');
  };

  const handleToggleBarberActive = (id: string) => {
    const existing = stateRef.current.barbers.find((b) => b.id === id);
    if (!existing) return;
    const updated = { ...existing, active: !existing.active };

    updateState((prev) => ({
      ...prev,
      barbers: prev.barbers.map((b) => (b.id === id ? updated : b)),
    }));

    if (isCloudAdmin) {
      void writeSingleDoc(
        tenantDocPath(activeTenantIdRef.current, `barbers/${updated.id}`),
        serializeBarber(updated)
      );
    }
  };

  const handleSaveBarber = async (data: {
    id?: string;
    name: string;
    role: string;
    commission: number;
    phone?: string;
    email?: string;
  }) => {
    const existing = data.id
      ? stateRef.current.barbers.find((b) => b.id === data.id)
      : undefined;
    const barberObj: BarberItem = existing
      ? {
          ...existing,
          name: data.name,
          role: data.role,
          commission: data.commission,
          phone: data.phone,
          email: data.email,
        }
      : {
          id: 'b' + Date.now(),
          name: data.name,
          role: data.role,
          commission: data.commission,
          active: true,
          phone: data.phone,
          email: data.email,
        };

    updateState((prev) => ({
      ...prev,
      barbers: data.id
        ? prev.barbers.map((b) => (b.id === data.id ? barberObj : b))
        : [...prev.barbers, barberObj],
    }));

    if (isCloudAdmin) {
      const tenantId = activeTenantIdRef.current;
      void writeSingleDoc(
        tenantDocPath(tenantId, `barbers/${barberObj.id}`),
        serializeBarber(barberObj)
      );
    }

    showToast('Barbeiro salvo com sucesso!');
  };

  const handleSaveBarberSchedule = (barberId: string, workHours: DayHours[]) => {
    const existing = stateRef.current.barbers.find((b) => b.id === barberId);
    if (!existing) return;
    const updated: BarberItem = { ...existing, workHours };

    updateState((prev) => ({
      ...prev,
      barbers: prev.barbers.map((b) => (b.id === barberId ? updated : b)),
    }));

    if (isCloudAdmin) {
      void writeSingleDoc(
        tenantDocPath(activeTenantIdRef.current, `barbers/${updated.id}`),
        serializeBarber(updated)
      );
    }

    showToast(`Jornada de ${updated.name} atualizada!`);
  };

  const handleConfirmDeleteBarber = (barberId: string, reassignAction: string) => {
    const current = stateRef.current;
    const targetBarber =
      reassignAction && reassignAction !== 'cancel'
        ? current.barbers.find((b) => b.id === reassignAction)
        : null;

    const changedAppointments: AppointmentItem[] = [];
    const cancelledSlots: AppointmentItem[] = [];

    const nextAppointments = current.appointments.map((a) => {
      if (a.barberId !== barberId) return a;
      if (
        a.status === 'Aguardando' ||
        a.status === 'Confirmado' ||
        a.status === 'Cliente Chegou' ||
        a.status === 'Em Atendimento'
      ) {
        const updated: AppointmentItem = targetBarber
          ? { ...a, barberId: targetBarber.id, barberName: targetBarber.name }
          : { ...a, status: 'Cancelado' as AppointmentStatus };
        if (!targetBarber) {
          cancelledSlots.push(updated);
        }
        changedAppointments.push(updated);
        return updated;
      }
      // Preserva histórico intacto (Concluído, Cancelado, Faltou mantêm nome, valor e comissão originais)
      return a;
    });

    const removedAbsences = current.absences.filter((abs) => abs.barberId === barberId);

    updateState((prev) => ({
      ...prev,
      barbers: prev.barbers.filter((b) => b.id !== barberId),
      appointments: nextAppointments,
      absences: prev.absences.filter((abs) => abs.barberId !== barberId),
    }));

    if (isCloudAdmin) {
      const tenantId = activeTenantIdRef.current;
      const ops: Parameters<typeof commitOperationsInBatches>[0] = [
        { type: 'delete', path: tenantDocPath(tenantId, `barbers/${barberId}`) },
      ];
      removedAbsences.forEach((abs) => {
        ops.push({ type: 'delete', path: tenantDocPath(tenantId, `barber_absences/${abs.id}`) });
      });
      changedAppointments.forEach((a) => {
        ops.push({
          type: 'set',
          path: tenantDocPath(tenantId, `appointments/${a.id}`),
          data: serializeAppointment(a),
        });
        const historyPath = getClientHistoryPath(a.clientPhone, a.id, tenantId);
        if (historyPath) {
          ops.push({
            type: 'set',
            path: historyPath,
            data: serializeClientHistoryAppt(a),
          });
        }
      });
      cancelledSlots.forEach((a) => {
        const slotId = getSlotDocId(barberId, a.date, a.time);
        ops.push({ type: 'delete', path: tenantDocPath(tenantId, `busy_slots/${slotId}`) });
      });
      void commitOperationsInBatches(ops);
    }

    showToast('Barbeiro removido da equipe. Histórico financeiro preservado.');
  };

  const handleSaveAbsence = (absence: BarberAbsenceItem, isEdit: boolean) => {
    updateState((prev) => ({
      ...prev,
      absences: isEdit
        ? prev.absences.map((a) => (a.id === absence.id ? absence : a))
        : [...prev.absences, absence],
    }));

    if (isCloudAdmin) {
      void writeSingleDoc(
        tenantDocPath(activeTenantIdRef.current, `barber_absences/${absence.id}`),
        serializeAbsence(absence)
      );
    }

    showToast(
      isEdit ? 'Ausência atualizada com sucesso!' : 'Ausência cadastrada e bloqueada na agenda!'
    );
  };

  const handleDeleteAbsence = (id: string) => {
    updateState((prev) => ({
      ...prev,
      absences: prev.absences.filter((a) => a.id !== id),
    }));

    if (isCloudAdmin) {
      void deleteSingleDoc(tenantDocPath(activeTenantIdRef.current, `barber_absences/${id}`));
    }

    showToast('Ausência removida e horários liberados.');
  };

  const handleConfirmDeleteClient = (
    clientId: string,
    mode: 'keep_finance' | 'purge_all'
  ) => {
    const current = stateRef.current;
    let nextBankAccounts = current.bankAccounts;
    const updatedBankAccounts: BankAccountItem[] = [];

    if (mode === 'purge_all') {
      const revertByAccount: Record<string, number> = {};
      current.appointments.forEach((a) => {
        if (a.clientId === clientId && a.status === 'Concluído' && a.bankAccountId) {
          revertByAccount[a.bankAccountId] =
            (revertByAccount[a.bankAccountId] || 0) + Number(a.price);
        }
      });
      if (Object.keys(revertByAccount).length > 0) {
        nextBankAccounts = current.bankAccounts.map((b) => {
          if (!revertByAccount[b.id]) return b;
          const updated = {
            ...b,
            balance: roundCurrency(Number(b.balance) - revertByAccount[b.id]),
          };
          updatedBankAccounts.push(updated);
          return updated;
        });
      }
    }

    const deletedAppointments: AppointmentItem[] = [];
    const updatedAppointments: AppointmentItem[] = [];

    const nextAppointments =
      mode === 'purge_all'
        ? current.appointments.filter((a) => {
            if (a.clientId === clientId) {
              deletedAppointments.push(a);
              return false;
            }
            return true;
          })
        : current.appointments.map((a) => {
            if (a.clientId !== clientId) return a;
            const updated: AppointmentItem = {
              ...a,
              status:
                a.status === 'Aguardando' ||
                a.status === 'Confirmado' ||
                a.status === 'Em Atendimento'
                  ? ('Cancelado' as AppointmentStatus)
                  : a.status,
              clientName: 'Cliente Removido',
            };
            updatedAppointments.push(updated);
            return updated;
          });

    updateState((prev) => ({
      ...prev,
      clients: prev.clients.filter((c) => c.id !== clientId),
      appointments: nextAppointments,
      bankAccounts: nextBankAccounts,
    }));

    if (isCloudAdmin) {
      const tenantId = activeTenantIdRef.current;
      const ops: Parameters<typeof commitOperationsInBatches>[0] = [
        { type: 'delete', path: tenantDocPath(tenantId, `clients/${clientId}`) },
      ];
      updatedBankAccounts.forEach((bk) => {
        ops.push({
          type: 'set',
          path: tenantDocPath(tenantId, `bank_accounts/${bk.id}`),
          data: serializeBankAccount(bk),
        });
      });
      deletedAppointments.forEach((a) => {
        ops.push({ type: 'delete', path: tenantDocPath(tenantId, `appointments/${a.id}`) });
        const slotId = getSlotDocId(a.barberId, a.date, a.time);
        ops.push({ type: 'delete', path: tenantDocPath(tenantId, `busy_slots/${slotId}`) });
        const historyPath = getClientHistoryPath(a.clientPhone, a.id, tenantId);
        if (historyPath) {
          ops.push({ type: 'delete', path: historyPath });
        }
      });
      updatedAppointments.forEach((a) => {
        ops.push({
          type: 'set',
          path: tenantDocPath(tenantId, `appointments/${a.id}`),
          data: serializeAppointment(a),
        });
        const historyPath = getClientHistoryPath(a.clientPhone, a.id, tenantId);
        if (historyPath) {
          ops.push({
            type: 'set',
            path: historyPath,
            data: serializeClientHistoryAppt(a),
          });
        }
        if (a.status === 'Cancelado') {
          const slotId = getSlotDocId(a.barberId, a.date, a.time);
          ops.push({ type: 'delete', path: tenantDocPath(tenantId, `busy_slots/${slotId}`) });
        }
      });
      void commitOperationsInBatches(ops);
    }

    showToast('Cliente excluído com sucesso.');
  };

  const handleSaveBankAccount = (account: BankAccountItem, isEdit: boolean) => {
    const current = stateRef.current;

    updateState((prev) => ({
      ...prev,
      bankAccounts: isEdit
        ? prev.bankAccounts.map((b) => (b.id === account.id ? account : b))
        : [...prev.bankAccounts, account],
      appointments: isEdit
        ? prev.appointments.map((a) =>
            a.bankAccountId === account.id ? { ...a, bankAccountName: account.name } : a
          )
        : prev.appointments,
      expenses: isEdit
        ? prev.expenses.map((e) =>
            e.bankAccountId === account.id ? { ...e, bankAccountName: account.name } : e
          )
        : prev.expenses,
      financialEntries: isEdit
        ? prev.financialEntries.map((f) =>
            f.bankAccountId === account.id ? { ...f, bankAccountName: account.name } : f
          )
        : prev.financialEntries,
    }));

    if (isCloudAdmin) {
      const tenantId = activeTenantIdRef.current;
      const ops: Parameters<typeof commitOperationsInBatches>[0] = [
        {
          type: 'set',
          path: tenantDocPath(tenantId, `bank_accounts/${account.id}`),
          data: serializeBankAccount(account),
        },
      ];
      if (isEdit) {
        current.appointments.forEach((a) => {
          if (a.bankAccountId === account.id && a.bankAccountName !== account.name) {
            ops.push({
              type: 'set',
              path: tenantDocPath(tenantId, `appointments/${a.id}`),
              data: serializeAppointment({ ...a, bankAccountName: account.name }),
            });
          }
        });
        current.expenses.forEach((e) => {
          if (e.bankAccountId === account.id && e.bankAccountName !== account.name) {
            ops.push({
              type: 'set',
              path: tenantDocPath(tenantId, `expenses/${e.id}`),
              data: serializeExpense({ ...e, bankAccountName: account.name }),
            });
          }
        });
        current.financialEntries.forEach((f) => {
          if (f.bankAccountId === account.id && f.bankAccountName !== account.name) {
            ops.push({
              type: 'set',
              path: tenantDocPath(tenantId, `financial_entries/${f.id}`),
              data: serializeFinancialEntry({ ...f, bankAccountName: account.name }),
            });
          }
        });
      }
      void commitOperationsInBatches(ops);
    }

    showToast(isEdit ? 'Conta bancária atualizada!' : 'Conta bancária cadastrada!');
  };

  const handleDeleteBankAccount = (id: string) => {
    updateState((prev) => ({
      ...prev,
      bankAccounts: prev.bankAccounts.filter((b) => b.id !== id),
    }));

    if (isCloudAdmin) {
      void deleteSingleDoc(tenantDocPath(activeTenantIdRef.current, `bank_accounts/${id}`));
    }

    showToast('Conta bancária removida.');
  };

  const handleSaveExpense = (data: {
    expenses: ExpenseItem[];
    isEdit: boolean;
    deductAccountId?: string;
  }) => {
    const firstExpense = data.expenses[0];
    if (!firstExpense) return;

    const current = stateRef.current;
    const accountDeltas: Record<string, number> = {};

    if (data.isEdit) {
      const existing = current.expenses.find((e) => e.id === firstExpense.id);
      if (existing && existing.status === 'Pago' && existing.bankAccountId) {
        accountDeltas[existing.bankAccountId] =
          (accountDeltas[existing.bankAccountId] || 0) + Number(existing.amount);
      }
      if (firstExpense.status === 'Pago' && firstExpense.bankAccountId) {
        accountDeltas[firstExpense.bankAccountId] =
          (accountDeltas[firstExpense.bankAccountId] || 0) - Number(firstExpense.amount);
      }
    } else if (data.deductAccountId) {
      accountDeltas[data.deductAccountId] =
        (accountDeltas[data.deductAccountId] || 0) - Number(firstExpense.amount);
    }

    const updatedBanks: BankAccountItem[] = [];
    const nextBanks = current.bankAccounts.map((b) => {
      if (!accountDeltas[b.id]) return b;
      const updated = {
        ...b,
        balance: roundCurrency(Number(b.balance) + accountDeltas[b.id]),
      };
      updatedBanks.push(updated);
      return updated;
    });

    updateState((prev) => ({
      ...prev,
      expenses: data.isEdit
        ? prev.expenses.map((e) => (e.id === firstExpense.id ? firstExpense : e))
        : [...prev.expenses, ...data.expenses],
      bankAccounts: updatedBanks.length > 0 ? nextBanks : prev.bankAccounts,
    }));

    if (isCloudAdmin) {
      const tenantId = activeTenantIdRef.current;
      const ops: Parameters<typeof commitOperationsInBatches>[0] = [];
      if (data.isEdit) {
        ops.push({
          type: 'set',
          path: tenantDocPath(tenantId, `expenses/${firstExpense.id}`),
          data: serializeExpense(firstExpense),
        });
      } else {
        data.expenses.forEach((exp) => {
          ops.push({
            type: 'set',
            path: tenantDocPath(tenantId, `expenses/${exp.id}`),
            data: serializeExpense(exp),
          });
        });
      }
      updatedBanks.forEach((bk) => {
        ops.push({
          type: 'set',
          path: tenantDocPath(tenantId, `bank_accounts/${bk.id}`),
          data: serializeBankAccount(bk),
        });
      });
      void commitOperationsInBatches(ops);
    }

    showToast(
      data.isEdit
        ? 'Conta a pagar atualizada!'
        : data.deductAccountId
          ? 'Conta paga e debitada da conta!'
          : data.expenses.length > 1
            ? `${data.expenses.length} parcelas de contas a pagar geradas!`
            : 'Conta a pagar gerada!'
    );
  };

  const handlePayExpense = (expenseId: string, bankAccountId: string, paidDate: string) => {
    const current = stateRef.current;
    const exp = current.expenses.find((e) => e.id === expenseId);
    const acc = current.bankAccounts.find((b) => b.id === bankAccountId);
    if (!exp || !acc || exp.status === 'Pago') return;

    const updatedExp: ExpenseItem = {
      ...exp,
      status: 'Pago',
      paidDate,
      bankAccountId: acc.id,
      bankAccountName: acc.name,
    };

    const nextBank: BankAccountItem = {
      ...acc,
      balance: roundCurrency(Number(acc.balance) - Number(exp.amount)),
    };

    updateState((prev) => {
      const targetExp = prev.expenses.find((e) => e.id === expenseId);
      if (!targetExp || targetExp.status === 'Pago') return prev;
      return {
        ...prev,
        expenses: prev.expenses.map((e) => (e.id === expenseId ? updatedExp : e)),
        bankAccounts: prev.bankAccounts.map((b) => (b.id === acc.id ? nextBank : b)),
      };
    });

    if (isCloudAdmin) {
      const tenantId = activeTenantIdRef.current;
      void commitOperationsInBatches([
        {
          type: 'set',
          path: tenantDocPath(tenantId, `expenses/${updatedExp.id}`),
          data: serializeExpense(updatedExp),
        },
        {
          type: 'set',
          path: tenantDocPath(tenantId, `bank_accounts/${nextBank.id}`),
          data: serializeBankAccount(nextBank),
        },
      ]);
    }

    showToast(`Baixa confirmada! ${formatBRL(exp.amount)} debitado de ${acc.name}.`);
  };

  const handleRevertExpense = (expenseId: string) => {
    const current = stateRef.current;
    const exp = current.expenses.find((e) => e.id === expenseId);
    if (!exp || exp.status !== 'Pago') return;
    const acc = exp.bankAccountId
      ? current.bankAccounts.find((b) => b.id === exp.bankAccountId)
      : undefined;

    const updatedExp: ExpenseItem = {
      ...exp,
      status: 'Pendente',
      paidDate: undefined,
      bankAccountId: undefined,
      bankAccountName: undefined,
    };

    const nextBank = acc
      ? {
          ...acc,
          balance: roundCurrency(Number(acc.balance) + Number(exp.amount)),
        }
      : undefined;

    updateState((prev) => {
      const targetExp = prev.expenses.find((e) => e.id === expenseId);
      if (!targetExp || targetExp.status !== 'Pago') return prev;
      return {
        ...prev,
        expenses: prev.expenses.map((e) => (e.id === expenseId ? updatedExp : e)),
        bankAccounts: nextBank
          ? prev.bankAccounts.map((b) => (b.id === nextBank.id ? nextBank : b))
          : prev.bankAccounts,
      };
    });

    if (isCloudAdmin) {
      const tenantId = activeTenantIdRef.current;
      const ops: Parameters<typeof commitOperationsInBatches>[0] = [
        {
          type: 'set',
          path: tenantDocPath(tenantId, `expenses/${updatedExp.id}`),
          data: serializeExpense(updatedExp),
        },
      ];
      if (nextBank) {
        ops.push({
          type: 'set',
          path: tenantDocPath(tenantId, `bank_accounts/${nextBank.id}`),
          data: serializeBankAccount(nextBank),
        });
      }
      void commitOperationsInBatches(ops);
    }

    if (acc) {
      showToast(
        `Baixa estornada! ${formatBRL(exp.amount)} devolvido para ${acc.name} e a conta voltou para Pendente.`
      );
    } else {
      showToast('Baixa estornada! A conta voltou para Pendente.');
    }
  };

  const handleDeleteExpense = (id: string) => {
    const current = stateRef.current;
    const exp = current.expenses.find((e) => e.id === id);
    const acc = exp?.bankAccountId
      ? current.bankAccounts.find((b) => b.id === exp.bankAccountId)
      : undefined;

    const shouldRefund = Boolean(exp && exp.status === 'Pago' && exp.bankAccountId);
    const nextBank =
      shouldRefund && exp && acc
        ? {
            ...acc,
            balance: roundCurrency(Number(acc.balance) + Number(exp.amount)),
          }
        : undefined;

    updateState((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((e) => e.id !== id),
      bankAccounts: nextBank
        ? prev.bankAccounts.map((b) => (b.id === nextBank.id ? nextBank : b))
        : prev.bankAccounts,
    }));

    if (isCloudAdmin) {
      const tenantId = activeTenantIdRef.current;
      const ops: Parameters<typeof commitOperationsInBatches>[0] = [
        { type: 'delete', path: tenantDocPath(tenantId, `expenses/${id}`) },
      ];
      if (nextBank) {
        ops.push({
          type: 'set',
          path: tenantDocPath(tenantId, `bank_accounts/${nextBank.id}`),
          data: serializeBankAccount(nextBank),
        });
      }
      void commitOperationsInBatches(ops);
    }

    if (exp && exp.status === 'Pago' && acc) {
      showToast(`Conta removida! ${formatBRL(exp.amount)} estornado para ${acc.name}.`);
    } else {
      showToast('Conta a pagar removida.');
    }
  };

  const handleSaveFinancialEntry = (entry: FinancialEntryItem, isEdit: boolean) => {
    const current = stateRef.current;
    const accountDeltas: Record<string, number> = {};

    if (isEdit) {
      const existing = current.financialEntries.find((f) => f.id === entry.id);
      if (existing && existing.bankAccountId) {
        const revertDelta =
          existing.type === 'Entrada' ? -Number(existing.amount) : Number(existing.amount);
        accountDeltas[existing.bankAccountId] =
          (accountDeltas[existing.bankAccountId] || 0) + revertDelta;
      }
    }

    if (entry.bankAccountId) {
      const applyDelta = entry.type === 'Entrada' ? Number(entry.amount) : -Number(entry.amount);
      accountDeltas[entry.bankAccountId] =
        (accountDeltas[entry.bankAccountId] || 0) + applyDelta;
    }

    const updatedBanks: BankAccountItem[] = [];
    const nextBanks = current.bankAccounts.map((b) => {
      if (!accountDeltas[b.id]) return b;
      const updated = {
        ...b,
        balance: roundCurrency(Number(b.balance) + accountDeltas[b.id]),
      };
      updatedBanks.push(updated);
      return updated;
    });

    updateState((prev) => ({
      ...prev,
      financialEntries: isEdit
        ? prev.financialEntries.map((f) => (f.id === entry.id ? entry : f))
        : [...prev.financialEntries, entry],
      bankAccounts: updatedBanks.length > 0 ? nextBanks : prev.bankAccounts,
    }));

    if (isCloudAdmin) {
      const tenantId = activeTenantIdRef.current;
      const ops: Parameters<typeof commitOperationsInBatches>[0] = [
        {
          type: 'set',
          path: tenantDocPath(tenantId, `financial_entries/${entry.id}`),
          data: serializeFinancialEntry(entry),
        },
      ];
      updatedBanks.forEach((bk) => {
        ops.push({
          type: 'set',
          path: tenantDocPath(tenantId, `bank_accounts/${bk.id}`),
          data: serializeBankAccount(bk),
        });
      });
      void commitOperationsInBatches(ops);
    }

    const actionText = entry.type === 'Entrada' ? 'creditado em' : 'debitado de';
    showToast(
      isEdit
        ? `Lançamento atualizado e saldo de ${entry.bankAccountName} ajustado!`
        : `Lançamento registrado! ${formatBRL(entry.amount)} ${actionText} ${entry.bankAccountName}.`
    );
  };

  const handleDeleteFinancialEntry = (id: string) => {
    const current = stateRef.current;
    const entry = current.financialEntries.find((f) => f.id === id);
    const acc = entry?.bankAccountId
      ? current.bankAccounts.find((b) => b.id === entry.bankAccountId)
      : undefined;

    const revertDelta = entry
      ? entry.type === 'Entrada'
        ? -Number(entry.amount)
        : Number(entry.amount)
      : 0;

    const nextBank =
      entry?.bankAccountId && acc && revertDelta !== 0
        ? {
            ...acc,
            balance: roundCurrency(Number(acc.balance) + revertDelta),
          }
        : undefined;

    updateState((prev) => ({
      ...prev,
      financialEntries: prev.financialEntries.filter((f) => f.id !== id),
      bankAccounts: nextBank
        ? prev.bankAccounts.map((b) => (b.id === nextBank.id ? nextBank : b))
        : prev.bankAccounts,
    }));

    if (isCloudAdmin) {
      const tenantId = activeTenantIdRef.current;
      const ops: Parameters<typeof commitOperationsInBatches>[0] = [
        { type: 'delete', path: tenantDocPath(tenantId, `financial_entries/${id}`) },
      ];
      if (nextBank) {
        ops.push({
          type: 'set',
          path: tenantDocPath(tenantId, `bank_accounts/${nextBank.id}`),
          data: serializeBankAccount(nextBank),
        });
      }
      void commitOperationsInBatches(ops);
    }

    if (entry && acc) {
      showToast(
        `Lançamento excluído! Saldo de ${acc.name} estornado em ${formatBRL(entry.amount)}.`
      );
    } else {
      showToast('Lançamento excluído.');
    }
  };

  const handleAddCategory = (name: string, kind: CategoryKind): boolean => {
    const trimmed = name.trim();
    if (!trimmed) {
      showToast('Informe o nome da categoria.', 'error');
      return false;
    }
    const current = stateRef.current;
    const list = kind === 'Receita' ? current.incomeCategories : current.expenseCategories;
    const exists = list.some((c) => c.toLowerCase() === trimmed.toLowerCase());
    if (exists) {
      showToast(`Essa categoria de ${kind.toLowerCase()} já está cadastrada.`, 'error');
      return false;
    }

    const nextIncome =
      kind === 'Receita' ? [...current.incomeCategories, trimmed] : current.incomeCategories;
    const nextExpense =
      kind === 'Despesa' ? [...current.expenseCategories, trimmed] : current.expenseCategories;

    updateState((prev) => ({
      ...prev,
      incomeCategories: nextIncome,
      expenseCategories: nextExpense,
    }));

    if (isCloudAdmin) {
      void writeSingleDoc(
        tenantDocPath(activeTenantIdRef.current, 'shop_private/config'),
        serializeShopPrivate(current.settings, nextExpense, nextIncome)
      );
    }

    showToast(`Categoria de ${kind.toLowerCase()} incluída com sucesso!`);
    return true;
  };

  const handleEditCategory = (oldName: string, newName: string, kind: CategoryKind): boolean => {
    const trimmed = newName.trim();
    if (!trimmed) {
      showToast('Informe o nome da categoria.', 'error');
      return false;
    }
    const current = stateRef.current;
    const list = kind === 'Receita' ? current.incomeCategories : current.expenseCategories;
    const duplicate = list.some(
      (c) => c !== oldName && c.toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      showToast(`Já existe outra categoria de ${kind.toLowerCase()} com esse nome.`, 'error');
      return false;
    }

    const nextIncome =
      kind === 'Receita'
        ? current.incomeCategories.map((c) => (c === oldName ? trimmed : c))
        : current.incomeCategories;
    const nextExpense =
      kind === 'Despesa'
        ? current.expenseCategories.map((c) => (c === oldName ? trimmed : c))
        : current.expenseCategories;

    updateState((prev) => ({
      ...prev,
      incomeCategories: nextIncome,
      expenseCategories: nextExpense,
      expenses:
        kind === 'Despesa'
          ? prev.expenses.map((e) => (e.category === oldName ? { ...e, category: trimmed } : e))
          : prev.expenses,
      financialEntries: prev.financialEntries.map((f) => {
        const matchesKind =
          (kind === 'Receita' && f.type === 'Entrada') ||
          (kind === 'Despesa' && f.type === 'Saída');
        return matchesKind && f.category === oldName ? { ...f, category: trimmed } : f;
      }),
    }));

    if (isCloudAdmin) {
      const tenantId = activeTenantIdRef.current;
      const ops: Parameters<typeof commitOperationsInBatches>[0] = [
        {
          type: 'set',
          path: tenantDocPath(tenantId, 'shop_private/config'),
          data: serializeShopPrivate(current.settings, nextExpense, nextIncome),
        },
      ];
      if (kind === 'Despesa') {
        current.expenses.forEach((e) => {
          if (e.category === oldName) {
            ops.push({
              type: 'set',
              path: tenantDocPath(tenantId, `expenses/${e.id}`),
              data: serializeExpense({ ...e, category: trimmed }),
            });
          }
        });
      }
      current.financialEntries.forEach((f) => {
        const matchesKind =
          (kind === 'Receita' && f.type === 'Entrada') ||
          (kind === 'Despesa' && f.type === 'Saída');
        if (matchesKind && f.category === oldName) {
          ops.push({
            type: 'set',
            path: tenantDocPath(tenantId, `financial_entries/${f.id}`),
            data: serializeFinancialEntry({ ...f, category: trimmed }),
          });
        }
      });
      void commitOperationsInBatches(ops);
    }

    showToast('Categoria alterada com sucesso!');
    return true;
  };

  const handleDeleteCategory = (name: string, kind: CategoryKind) => {
    const current = stateRef.current;
    const list = kind === 'Receita' ? current.incomeCategories : current.expenseCategories;
    if (list.length <= 1) {
      showToast(
        `É necessário manter pelo menos uma categoria de ${kind.toLowerCase()} cadastrada.`,
        'error'
      );
      return;
    }

    const nextIncome =
      kind === 'Receita'
        ? current.incomeCategories.filter((c) => c !== name)
        : current.incomeCategories;
    const nextExpense =
      kind === 'Despesa'
        ? current.expenseCategories.filter((c) => c !== name)
        : current.expenseCategories;

    updateState((prev) => ({
      ...prev,
      incomeCategories: nextIncome,
      expenseCategories: nextExpense,
    }));

    if (isCloudAdmin) {
      void writeSingleDoc(
        tenantDocPath(activeTenantIdRef.current, 'shop_private/config'),
        serializeShopPrivate(current.settings, nextExpense, nextIncome)
      );
    }

    showToast('Categoria excluída.');
  };

  const handleSaveClient = (client: ClientItem, isEdit: boolean) => {
    updateState((prev) => ({
      ...prev,
      clients: isEdit
        ? prev.clients.map((c) => (c.id === client.id ? client : c))
        : [client, ...prev.clients],
    }));

    if (isCloudAdmin) {
      void writeSingleDoc(
        tenantDocPath(activeTenantIdRef.current, `clients/${client.id}`),
        serializeClient(client)
      );
    }

    showToast(isEdit ? 'Cliente atualizado!' : 'Cliente cadastrado!');
  };

  const handleSaveStaffUser = async (data: {
    id?: string;
    name: string;
    username: string;
    role: StaffRole;
    barberId?: string;
    email?: string;
    active: boolean;
    password?: string;
  }): Promise<boolean> => {
    const current = stateRef.current;
    const list = current.staffUsers || [];
    const cleanUsername = data.username.trim().toLowerCase();
    const duplicate = list.some(
      (u) => u.id !== data.id && u.username.trim().toLowerCase() === cleanUsername
    );
    if (duplicate) {
      showToast(`O usuário "${cleanUsername}" já está cadastrado.`, 'error');
      return false;
    }

    const existing = data.id ? list.find((u) => u.id === data.id) : undefined;
    let passwordHash = existing?.passwordHash || '';
    if (data.password && data.password.trim().length > 0) {
      passwordHash = await hashStaffPassword(data.password.trim());
    }

    const userObj: StaffUserItem = {
      id: existing ? existing.id : 'st_' + Date.now(),
      name: data.name.trim(),
      username: cleanUsername,
      passwordHash,
      role: data.role,
      barberId: data.role === 'barbeiro' ? data.barberId : undefined,
      email: data.email?.trim() || undefined,
      active: data.active,
    };

    updateState((prev) => ({
      ...prev,
      staffUsers: existing
        ? (prev.staffUsers || []).map((u) => (u.id === userObj.id ? userObj : u))
        : [...(prev.staffUsers || []), userObj],
    }));

    if (isCloudAdmin) {
      void writeSingleDoc(
        tenantDocPath(activeTenantIdRef.current, `staff_users/${userObj.id}`),
        serializeStaffUser(userObj)
      );
    }

    showToast(existing ? 'Acesso da equipe atualizado!' : 'Novo usuário da equipe criado!');
    return true;
  };

  const handleResetStaffPassword = async (userId: string, newPassword: string) => {
    const list = stateRef.current.staffUsers || [];
    const target = list.find((u) => u.id === userId);
    if (!target) return;
    const hash = await hashStaffPassword(newPassword.trim());
    const updated: StaffUserItem = { ...target, passwordHash: hash };

    updateState((prev) => ({
      ...prev,
      staffUsers: (prev.staffUsers || []).map((u) => (u.id === userId ? updated : u)),
    }));

    if (isCloudAdmin) {
      void writeSingleDoc(
        tenantDocPath(activeTenantIdRef.current, `staff_users/${updated.id}`),
        serializeStaffUser(updated)
      );
    }

    showToast(`Senha de ${updated.name} redefinida com sucesso!`);
  };

  const handleToggleStaffUserActive = (userId: string) => {
    const list = stateRef.current.staffUsers || [];
    const target = list.find((u) => u.id === userId);
    if (!target) return;
    if (
      target.role === 'proprietario' &&
      target.active &&
      list.filter((u) => u.role === 'proprietario' && u.active).length <= 1
    ) {
      showToast('Mantenha pelo menos um perfil de Proprietário ativo.', 'error');
      return;
    }

    const updated: StaffUserItem = { ...target, active: !target.active };
    updateState((prev) => ({
      ...prev,
      staffUsers: (prev.staffUsers || []).map((u) => (u.id === userId ? updated : u)),
    }));

    if (isCloudAdmin) {
      void writeSingleDoc(
        tenantDocPath(activeTenantIdRef.current, `staff_users/${updated.id}`),
        serializeStaffUser(updated)
      );
    }

    showToast(`${updated.name}: acesso ${updated.active ? 'ativado' : 'desativado'}.`);
  };

  const handleDeleteStaffUser = (userId: string) => {
    const list = stateRef.current.staffUsers || [];
    const target = list.find((u) => u.id === userId);
    if (!target) return;
    if (
      target.role === 'proprietario' &&
      list.filter((u) => u.role === 'proprietario').length <= 1
    ) {
      showToast('Não é possível remover o único Proprietário.', 'error');
      return;
    }

    updateState((prev) => ({
      ...prev,
      staffUsers: (prev.staffUsers || []).filter((u) => u.id !== userId),
    }));

    if (isCloudAdmin) {
      void deleteSingleDoc(tenantDocPath(activeTenantIdRef.current, `staff_users/${userId}`));
    }

    showToast(`Usuário ${target.name} removido.`);
  };

  const handleUpdateWhatsAppSettings = (patch: Partial<WhatsAppSettings>) => {
    const current = stateRef.current;
    const nextWs: WhatsAppSettings = {
      simulationMode: current.whatsappSettings?.simulationMode ?? true,
      autoProcess: current.whatsappSettings?.autoProcess ?? false,
      reminderHoursBefore: current.whatsappSettings?.reminderHoursBefore ?? 2,
      ...patch,
    };

    updateState((prev) => ({
      ...prev,
      whatsappSettings: nextWs,
    }));

    if (isCloudAdmin) {
      void writeSingleDoc(
        tenantDocPath(activeTenantIdRef.current, 'shop_private/config'),
        serializeShopPrivate(
          current.settings,
          current.expenseCategories,
          current.incomeCategories,
          nextWs
        )
      );
    }

    showToast('Configurações da fila WhatsApp atualizadas!');
  };

  const handleProcessWhatsAppQueue = useCallback(
    (targetIds?: string[], simulateFailureId?: string) => {
      const current = stateRef.current;
      const queue = current.whatsappQueue || [];
      const simMode = current.whatsappSettings?.simulationMode ?? true;
      const targets = queue.filter((m) => {
        if (targetIds && targetIds.length > 0) return targetIds.includes(m.id);
        return m.status === 'Pendente';
      });

      if (targets.length === 0) {
        if (!targetIds) {
          showToast('Não há mensagens pendentes na fila.');
        }
        return;
      }

      const nowIso = new Date().toISOString();
      const updatedMsgs: Record<string, WhatsAppMessageItem> = {};
      const newLogs: WhatsAppDispatchLog[] = [];

      targets.forEach((m, idx) => {
        const clientMatch = current.clients.find(
          (c) => normalizePhoneDigits(c.phone) === normalizePhoneDigits(m.clientPhone)
        );
        const hasConsent = m.consentGranted && (clientMatch ? clientMatch.whatsappConsent !== false : true);

        if (!hasConsent) {
          const blockedMsg: WhatsAppMessageItem = {
            ...m,
            status: 'Sem Consentimento',
            processedAt: nowIso,
            lastError: 'Cliente não autorizou mensagens pelo WhatsApp.',
          };
          updatedMsgs[m.id] = blockedMsg;
          newLogs.push({
            id: `wal_${Date.now()}_${idx}`,
            messageId: m.id,
            clientName: m.clientName,
            messageType: m.messageType,
            mode: simMode ? 'simulacao' : 'real',
            outcome: 'bloqueado',
            detail: 'Bloqueado por falta de consentimento LGPD/WhatsApp.',
            timestamp: nowIso,
          });
          return;
        }

        if (simulateFailureId === m.id) {
          const failedMsg: WhatsAppMessageItem = {
            ...m,
            status: 'Falhou',
            attempts: (m.attempts || 0) + 1,
            processedAt: nowIso,
            lastError: 'Erro simulado de conexão com gateway WhatsApp.',
          };
          updatedMsgs[m.id] = failedMsg;
          newLogs.push({
            id: `wal_${Date.now()}_${idx}`,
            messageId: m.id,
            clientName: m.clientName,
            messageType: m.messageType,
            mode: simMode ? 'simulacao' : 'real',
            outcome: 'falha',
            detail: `Tentativa #${failedMsg.attempts} falhou (disponível para reenvio).`,
            timestamp: nowIso,
          });
          return;
        }

        const cleanPhone = normalizePhoneDigits(m.clientPhone);
        if (cleanPhone.length < 8) {
          const failedMsg: WhatsAppMessageItem = {
            ...m,
            status: 'Falhou',
            attempts: (m.attempts || 0) + 1,
            processedAt: nowIso,
            lastError: 'Número de telefone inválido para WhatsApp.',
          };
          updatedMsgs[m.id] = failedMsg;
          newLogs.push({
            id: `wal_${Date.now()}_${idx}`,
            messageId: m.id,
            clientName: m.clientName,
            messageType: m.messageType,
            mode: simMode ? 'simulacao' : 'real',
            outcome: 'falha',
            detail: 'Número de telefone incompleto ou inválido.',
            timestamp: nowIso,
          });
          return;
        }

        const sentMsg: WhatsAppMessageItem = {
          ...m,
          status: simMode ? 'Simulado' : 'Enviado',
          attempts: (m.attempts || 0) + 1,
          processedAt: nowIso,
          lastError: undefined,
        };
        updatedMsgs[m.id] = sentMsg;
        newLogs.push({
          id: `wal_${Date.now()}_${idx}`,
          messageId: m.id,
          clientName: m.clientName,
          messageType: m.messageType,
          mode: simMode ? 'simulacao' : 'real',
          outcome: 'sucesso',
          detail: simMode
            ? `Disparo simulado com sucesso para ${m.clientPhone}.`
            : `Mensagem enfileirada/enviada para ${m.clientPhone}.`,
          timestamp: nowIso,
        });
      });

      updateState((prev) => ({
        ...prev,
        whatsappQueue: (prev.whatsappQueue || []).map((m) => updatedMsgs[m.id] || m),
        whatsappLogs: [...newLogs, ...(prev.whatsappLogs || [])].slice(0, 200),
      }));

      if (isCloudAdmin) {
        const tenantId = activeTenantIdRef.current;
        const ops: Parameters<typeof commitOperationsInBatches>[0] = [];
        Object.values(updatedMsgs).forEach((m) => {
          ops.push({
            type: 'set',
            path: tenantDocPath(tenantId, `whatsapp_queue/${m.id}`),
            data: serializeWhatsAppMessage(m),
          });
        });
        newLogs.forEach((l) => {
          ops.push({
            type: 'set',
            path: tenantDocPath(tenantId, `whatsapp_logs/${l.id}`),
            data: serializeWhatsAppLog(l),
          });
        });
        void commitOperationsInBatches(ops);
      }

      const failCount = newLogs.filter((l) => l.outcome === 'falha').length;
      const okCount = newLogs.filter((l) => l.outcome === 'sucesso').length;
      if (simulateFailureId) {
        showToast('Falha simulada registrada na fila para testar repetição.', 'error');
      } else if (failCount > 0 && okCount === 0) {
        showToast(`${failCount} envio(s) falharam. Use "Repetir Falhas" para reenviar.`, 'error');
      } else {
        showToast(
          `${okCount} mensagem(ns) ${simMode ? 'simulada(s)' : 'processada(s)'} com sucesso!`
        );
      }
    },
    [isCloudAdmin, showToast, updateState]
  );

  const handleRetryFailedWhatsApp = () => {
    const queue = stateRef.current.whatsappQueue || [];
    const failed = queue.filter((m) => m.status === 'Falhou');
    if (failed.length === 0) {
      showToast('Nenhuma falha pendente para reenvio.');
      return;
    }

    const retriedIds = failed.map((m) => m.id);
    updateState((prev) => ({
      ...prev,
      whatsappQueue: (prev.whatsappQueue || []).map((m) =>
        retriedIds.includes(m.id) ? { ...m, status: 'Pendente' } : m
      ),
    }));

    setTimeout(() => {
      handleProcessWhatsAppQueue(retriedIds);
    }, 30);
  };

  const handleEnqueueReminders = () => {
    const current = stateRef.current;
    const today = getTodayStr();
    const existingQueue = current.whatsappQueue || [];
    const candidates = current.appointments.filter(
      (a) =>
        a.date >= today &&
        (a.status === 'Aguardando' || a.status === 'Confirmado') &&
        !existingQueue.some((q) => q.appointmentId === a.id && q.messageType === 'Lembrete')
    );

    if (candidates.length === 0) {
      showToast('Todos os agendamentos ativos já possuem lembrete na fila.');
      return;
    }

    const createdItems: WhatsAppMessageItem[] = candidates.map((a, idx) => {
      const client = current.clients.find(
        (c) =>
          c.id === a.clientId ||
          normalizePhoneDigits(c.phone) === normalizePhoneDigits(a.clientPhone)
      );
      const consent = a.whatsappConsent ?? client?.whatsappConsent ?? true;
      return {
        id: `wa_rem_${a.id}_${Date.now()}_${idx}`,
        appointmentId: a.id,
        clientName: a.clientName,
        clientPhone: a.clientPhone,
        barberName: a.barberName,
        appointmentDate: a.date,
        appointmentTime: a.time,
        messageType: 'Lembrete',
        messageText: buildWhatsAppMessageText({
          shopName: current.settings.name,
          clientName: a.clientName,
          serviceName: a.serviceName,
          barberName: a.barberName,
          date: a.date,
          time: a.time,
          type: 'Lembrete',
        }),
        status: consent ? 'Pendente' : 'Sem Consentimento',
        attempts: 0,
        scheduledFor: new Date().toISOString(),
        consentGranted: consent,
      };
    });

    updateState((prev) => ({
      ...prev,
      whatsappQueue: [...createdItems, ...(prev.whatsappQueue || [])],
    }));

    if (isCloudAdmin) {
      const tenantId = activeTenantIdRef.current;
      void commitOperationsInBatches(
        createdItems.map((m) => ({
          type: 'set' as const,
          path: tenantDocPath(tenantId, `whatsapp_queue/${m.id}`),
          data: serializeWhatsAppMessage(m),
        }))
      );
    }

    showToast(`${createdItems.length} lembrete(s) adicionado(s) à fila WhatsApp!`);
  };

  useEffect(() => {
    if (!isAuthenticated || !state.whatsappSettings?.autoProcess) return;
    const timer = setInterval(() => {
      const hasPending = (stateRef.current.whatsappQueue || []).some(
        (m) => m.status === 'Pendente'
      );
      if (hasPending) {
        handleProcessWhatsAppQueue();
      }
    }, 20000);
    return () => clearInterval(timer);
  }, [isAuthenticated, state.whatsappSettings?.autoProcess, handleProcessWhatsAppQueue]);

  const handleSaveSettings = (settings: ShopSettings) => {
    const current = stateRef.current;
    setAppearancePreview(null);
    updateState((prev) => ({ ...prev, settings }));

    if (isCloudAdmin) {
      const tenantId = activeTenantIdRef.current;
      void commitOperationsInBatches([
        {
          type: 'set',
          path: tenantDocPath(tenantId, 'shop_public/info'),
          data: serializeShopPublic(settings),
        },
        {
          type: 'set',
          path: tenantDocPath(tenantId, 'shop_private/config'),
          data: serializeShopPrivate(
            settings,
            current.expenseCategories,
            current.incomeCategories,
            current.whatsappSettings
          ),
        },
      ]);
      if (tenantId !== INDIVIDUAL_TENANT_ID && settings.name.trim()) {
        void updateCompanyNameInCloud(tenantId, settings.name.trim());
      }
    }

    showToast('Configurações da barbearia salvas!');
  };

  const handleToggleThemeMode = useCallback(() => {
    const nextMode: ThemeMode = effectiveThemeMode === 'dark' ? 'light' : 'dark';
    if (viewMode === 'client') {
      setClientThemeOverride(nextMode);
      safeStorage.set(getClientThemeStorageKey(activeTenantIdRef.current), nextMode);
      return;
    }
    setAppearancePreview((prev) => (prev ? { ...prev, themeMode: nextMode } : null));
    const nextSettings: ShopSettings = {
      ...stateRef.current.settings,
      themeMode: nextMode,
    };
    updateState((prev) => ({ ...prev, settings: nextSettings }));
    if (isCloudAdmin) {
      void writeSingleDoc(
        tenantDocPath(activeTenantIdRef.current, 'shop_public/info'),
        serializeShopPublic(nextSettings)
      );
    }
    showToast(nextMode === 'light' ? 'Modo claro ativado!' : 'Modo escuro ativado!');
  }, [effectiveThemeMode, isCloudAdmin, showToast, updateState, viewMode]);

  const resolvedStaffRole: StaffRole = 'proprietario';
  const resolvedBarberId = undefined;
  const resolvedUserDisplayName = isCloudAdmin
    ? firebaseUser?.email || accessProfile?.email || 'Conta Google'
    : staffSession?.name || state.settings.adminUser;

  return (
    <>
      <ToastContainer toasts={toasts} />

      {viewMode === 'client' ? (
        <ClientPortal
          state={state}
          tenantId={activeTenantId}
          busySlots={busySlots}
          themeMode={effectiveThemeMode}
          onToggleThemeMode={handleToggleThemeMode}
          onRequestBarberArea={handleRequestBarberArea}
          onConfirmBooking={handleClientBooking}
          onCancelClientAppointment={handleCancelClientAppointment}
        />
      ) : (
        <AdminPanel
          state={state}
          staffRole={resolvedStaffRole}
          loggedBarberId={resolvedBarberId}
          loggedUserName={resolvedUserDisplayName}
          themeMode={effectiveThemeMode}
          onToggleThemeMode={handleToggleThemeMode}
          onPreviewAppearance={setAppearancePreview}
          onSwitchToClientView={() => {
            setAppearancePreview(null);
            setViewMode('client');
          }}
          onLogout={handleLogout}
          onUpdateApptStatus={handleUpdateApptStatus}
          onCompleteAppointment={handleCompleteAppointment}
          onRevertAppointment={handleRevertAppointment}
          onSaveBooking={handleSaveManualBooking}
          onSaveService={handleSaveService}
          onDeleteService={handleDeleteService}
          onToggleBarberActive={handleToggleBarberActive}
          onSaveBarber={handleSaveBarber}
          onSaveBarberSchedule={handleSaveBarberSchedule}
          onConfirmDeleteBarber={handleConfirmDeleteBarber}
          onSaveAbsence={handleSaveAbsence}
          onDeleteAbsence={handleDeleteAbsence}
          onSaveClient={handleSaveClient}
          onConfirmDeleteClient={handleConfirmDeleteClient}
          onSaveStaffUser={handleSaveStaffUser}
          onResetStaffPassword={handleResetStaffPassword}
          onToggleStaffUserActive={handleToggleStaffUserActive}
          onDeleteStaffUser={handleDeleteStaffUser}
          onUpdateWhatsAppSettings={handleUpdateWhatsAppSettings}
          onProcessWhatsAppQueue={handleProcessWhatsAppQueue}
          onRetryFailedWhatsApp={handleRetryFailedWhatsApp}
          onEnqueueReminders={handleEnqueueReminders}
          onSaveBankAccount={handleSaveBankAccount}
          onDeleteBankAccount={handleDeleteBankAccount}
          onSaveExpense={handleSaveExpense}
          onPayExpense={handlePayExpense}
          onRevertExpense={handleRevertExpense}
          onDeleteExpense={handleDeleteExpense}
          onSaveFinancialEntry={handleSaveFinancialEntry}
          onDeleteFinancialEntry={handleDeleteFinancialEntry}
          onAddCategory={handleAddCategory}
          onEditCategory={handleEditCategory}
          onDeleteCategory={handleDeleteCategory}
          onSaveSettings={handleSaveSettings}
          onShowToast={showToast}
          cloudUserEmail={firebaseUser?.email ?? null}
          isCloudConnected={isCloudAdmin}
          onConnectGoogleCloud={handleConnectGoogleCloud}
          onForcePushLocalToCloud={handleForcePushLocalToCloud}
          accessProfile={accessProfile}
          activeTenantId={activeTenantId}
          companies={companies}
          accessUsers={accessUsers}
          platformMasters={platformMasters}
          onSwitchTenant={handleSwitchTenant}
          onCreateCompany={handleCreateCompany}
          onToggleCompanySuspended={handleToggleCompanySuspended}
          onDeleteCompany={handleDeleteCompany}
          onSaveAccessUser={handleSaveAccessUser}
          onToggleAccessUserSuspended={handleToggleAccessUserSuspended}
          onDeleteAccessUser={handleDeleteAccessUser}
          onAddPlatformMaster={handleAddPlatformMaster}
          onTogglePlatformMasterActive={handleTogglePlatformMasterActive}
          onDeletePlatformMaster={handleDeletePlatformMaster}
          userShopName={onboardingProfileShopName || state.settings.name || null}
          userDisplayName={onboardingProfileName || firebaseUser?.displayName || accessProfile?.name || null}
          userPhone={onboardingProfilePhone || state.settings.phone || null}
          userPhoneVerified={onboardingPhoneVerified}
          needsFirstLoginOnboarding={needsEmailOnboarding}
          onSaveFirstLoginContact={async ({ shopName, ownerName, phone, phoneVerified }) => {
            const cleanShopName = shopName.trim();
            const cleanOwnerName = ownerName.trim();
            const cleanPhone = phone.trim();
            setOnboardingProfileShopName(cleanShopName);
            setOnboardingProfileName(cleanOwnerName);
            setOnboardingProfilePhone(cleanPhone);
            setOnboardingPhoneVerified(Boolean(phoneVerified));

            const emailLower = (firebaseUser?.email || accessProfile?.email || '')
              .trim()
              .toLowerCase();

            if (cleanShopName || cleanPhone) {
              const nextSettings: ShopSettings = {
                ...stateRef.current.settings,
                ...(cleanShopName ? { name: cleanShopName } : {}),
                ...(cleanPhone ? { phone: cleanPhone } : {}),
              };
              updateState((prev) => ({ ...prev, settings: nextSettings }));
              if (isCloudAdmin) {
                void writeSingleDoc(
                  tenantDocPath(activeTenantIdRef.current, 'shop_public/info'),
                  serializeShopPublic(nextSettings)
                );
                if (
                  cleanShopName &&
                  activeTenantIdRef.current !== INDIVIDUAL_TENANT_ID &&
                  (accessProfile?.role === 'master' || accessProfile?.role === 'principal')
                ) {
                  void updateCompanyNameInCloud(activeTenantIdRef.current, cleanShopName);
                }
              }
            }
            if (emailLower) {
              safeStorage.set(getEmailOnboardingStorageKey(emailLower), '1');
              await saveUserOnboardingStatus({
                email: emailLower,
                shopName: cleanShopName,
                ownerName: cleanOwnerName,
                phone: cleanPhone,
                phoneVerified: Boolean(phoneVerified),
                completed: true,
              });
            }
          }}
          onFinishFirstLoginOnboarding={async () => {
            setNeedsEmailOnboarding(false);
            const emailLower = (firebaseUser?.email || accessProfile?.email || '')
              .trim()
              .toLowerCase();
            if (emailLower) {
              safeStorage.set(getEmailOnboardingStorageKey(emailLower), '1');
              await saveUserOnboardingStatus({
                email: emailLower,
                shopName: onboardingProfileShopName || stateRef.current.settings.name || '',
                ownerName: onboardingProfileName || firebaseUser?.displayName || '',
                phone: onboardingProfilePhone || stateRef.current.settings.phone || '',
                phoneVerified: onboardingPhoneVerified,
                completed: true,
              });
            }
          }}
        />
      )}

      <LoginModal
        isOpen={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        onLoginSuccess={handleLoginSuccess}
        onGoogleLogin={handleGoogleLogin}
      />
    </>
  );
}
