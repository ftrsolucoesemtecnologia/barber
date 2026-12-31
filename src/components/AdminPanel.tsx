import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessSessionInfo,
  AdminTab,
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
  WhatsAppSettings,
} from '../types/barber';
import {
  INDIVIDUAL_TENANT_ID,
  buildWeekDates,
  downloadCsvFile,
  formatBRL,
  getAppointmentCommission,
  getAppointmentRevenue,
  getEffectiveBarberHours,
  getTodayStr,
  sanitizeSafeExternalUrl,
  shiftDateStr,
} from '../data/defaultState';
import { BOOTSTRAP_MASTER_EMAILS, isBootstrapMasterEmail } from '../firebase';
import {
  AbsenceModal,
  BankAccountModal,
  BarberModal,
  BarberScheduleModal,
  ClientModal,
  CompleteAppointmentModal,
  DeleteBarberModal,
  DeleteClientModal,
  ExpenseCategoriesManagerModal,
  ExpenseCategoryModal,
  ExpenseModal,
  FinancialEntryModal,
  NewBookingModal,
  PayExpenseModal,
  ServiceModal,
} from './AdminModals';
import {
  BARBERAPP_FIELD_TOUR_STEPS,
  BarberAppFieldTourOverlay,
  BarberAppOnboardingModal,
} from './GuidedTourWizard';
import { GeminiHelpAssistant } from './GeminiHelpAssistant';
import {
  DEFAULT_BRAND_PRIMARY,
  DEFAULT_BRAND_SECONDARY,
  DEFAULT_THEME_MODE,
  ThemeMode,
  deriveSecondaryColor,
  extractPaletteFromImageSrc,
  normalizeHexColor,
} from '../utils/logoPalette';

interface AdminPanelProps {
  state: AppState;
  staffRole?: StaffRole;
  loggedBarberId?: string;
  loggedUserName?: string;
  onSwitchToClientView: () => void;
  onLogout: () => void;
  onUpdateApptStatus: (id: string, status: AppointmentStatus) => void;
  onCompleteAppointment: (
    appointmentId: string,
    payment: PaymentMethod,
    bankAccountId: string,
    finalPrice?: number,
    commissionRate?: number
  ) => void;
  onRevertAppointment: (appointmentId: string) => void;
  onSaveBooking: (data: {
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
  }) => void;
  onSaveService: (service: ServiceItem, isEdit: boolean) => void;
  onDeleteService: (id: string) => void;
  onToggleBarberActive: (id: string) => void;
  onSaveBarber: (data: {
    id?: string;
    name: string;
    role: string;
    commission: number;
    phone?: string;
    email?: string;
  }) => Promise<void> | void;
  onSaveBarberSchedule: (barberId: string, workHours: DayHours[]) => void;
  onConfirmDeleteBarber: (barberId: string, reassignAction: string) => void;
  onSaveAbsence: (absence: BarberAbsenceItem, isEdit: boolean) => void;
  onDeleteAbsence: (id: string) => void;
  onSaveClient: (client: ClientItem, isEdit: boolean) => void;
  onConfirmDeleteClient: (clientId: string, mode: 'keep_finance' | 'purge_all') => void;
  onSaveStaffUser?: (data: {
    id?: string;
    name: string;
    username: string;
    role: StaffRole;
    barberId?: string;
    email?: string;
    active: boolean;
    password?: string;
  }) => Promise<boolean>;
  onResetStaffPassword?: (userId: string, newPassword: string) => Promise<void> | void;
  onToggleStaffUserActive?: (userId: string) => void;
  onDeleteStaffUser?: (userId: string) => void;
  onUpdateWhatsAppSettings?: (patch: Partial<WhatsAppSettings>) => void;
  onProcessWhatsAppQueue?: (targetIds?: string[], simulateFailureId?: string) => void;
  onRetryFailedWhatsApp?: () => void;
  onEnqueueReminders?: () => void;
  onSaveBankAccount: (account: BankAccountItem, isEdit: boolean) => void;
  onDeleteBankAccount: (id: string) => void;
  onSaveExpense: (data: {
    expenses: ExpenseItem[];
    isEdit: boolean;
    deductAccountId?: string;
  }) => void;
  onPayExpense: (expenseId: string, bankAccountId: string, paidDate: string) => void;
  onRevertExpense: (expenseId: string) => void;
  onDeleteExpense: (id: string) => void;
  onSaveFinancialEntry: (entry: FinancialEntryItem, isEdit: boolean) => void;
  onDeleteFinancialEntry: (id: string) => void;
  onAddCategory: (name: string, kind: CategoryKind) => boolean;
  onEditCategory: (oldName: string, newName: string, kind: CategoryKind) => boolean;
  onDeleteCategory: (name: string, kind: CategoryKind) => void;
  onSaveSettings: (settings: ShopSettings) => void;
  onShowToast: (msg: string, type?: 'success' | 'error') => void;
  cloudUserEmail?: string | null;
  isCloudConnected?: boolean;
  onConnectGoogleCloud?: () => Promise<void>;
  onForcePushLocalToCloud?: () => Promise<void>;
  accessProfile?: AccessSessionInfo | null;
  activeTenantId?: string;
  companies?: CompanyItem[];
  accessUsers?: CompanyAccessUser[];
  platformMasters?: PlatformMasterItem[];
  onSwitchTenant?: (tenantId: string) => void;
  onCreateCompany?: (params: {
    name: string;
    ownerEmail?: string;
    ownerName?: string;
  }) => Promise<boolean>;
  onToggleCompanySuspended?: (companyId: string, suspended: boolean) => Promise<void>;
  onDeleteCompany?: (companyId: string) => Promise<void>;
  onSaveAccessUser?: (params: {
    email: string;
    name: string;
    companyId: string;
    role: CompanyUserRole;
  }) => Promise<boolean>;
  onToggleAccessUserSuspended?: (email: string, suspended: boolean) => Promise<void>;
  onDeleteAccessUser?: (email: string) => Promise<void>;
  onAddPlatformMaster?: (params: { email: string; name?: string }) => Promise<boolean>;
  onTogglePlatformMasterActive?: (email: string, active: boolean) => Promise<void>;
  onDeletePlatformMaster?: (email: string) => Promise<void>;
  userShopName?: string | null;
  userDisplayName?: string | null;
  userPhone?: string | null;
  needsFirstLoginOnboarding?: boolean;
  onSaveFirstLoginContact?: (data: {
    shopName: string;
    ownerName: string;
    phone: string;
  }) => Promise<void> | void;
  onFinishFirstLoginOnboarding?: () => Promise<void> | void;
  themeMode?: ThemeMode;
  onToggleThemeMode?: () => void;
  onPreviewAppearance?: (
    preview: Partial<Pick<ShopSettings, 'themeMode' | 'brandPrimary' | 'brandSecondary'>> | null
  ) => void;
}

const TAB_TITLES: Record<AdminTab, string> = {
  dashboard: 'Dashboard',
  'meu-dia': 'Meu Dia Operacional',
  agenda: 'Agenda de Horários',
  servicos: 'Catálogo de Serviços',
  equipe: 'Barbeiro',
  ausencias: 'Ausências & Bloqueios',
  clientes: 'Base de Clientes',
  financeiro: 'Painel Financeiro (Proprietário)',
  whatsapp: 'WhatsApp',
  empresas: 'Empresas & Acessos',
  configuracoes: 'Configurações da Loja',
};

const NAV_ITEMS: { id: AdminTab; icon: string; label: string }[] = [
  { id: 'dashboard', icon: 'fa-chart-line', label: 'Dashboard' },
  { id: 'meu-dia', icon: 'fa-clipboard-check', label: 'Meu Dia' },
  { id: 'agenda', icon: 'fa-calendar-days', label: 'Agenda' },
  { id: 'servicos', icon: 'fa-scissors', label: 'Serviços' },
  { id: 'equipe', icon: 'fa-user-tie', label: 'Barbeiro' },
  { id: 'ausencias', icon: 'fa-plane-departure', label: 'Ausências' },
  { id: 'clientes', icon: 'fa-users', label: 'Clientes' },
  { id: 'financeiro', icon: 'fa-wallet', label: 'Financeiro' },
  { id: 'empresas', icon: 'fa-building-shield', label: 'Empresas & Acessos' },
  { id: 'configuracoes', icon: 'fa-gear', label: 'Configurações' },
];

type FinanceSubTab =
  | 'resumo'
  | 'relatorios'
  | 'lancamentos'
  | 'despesas'
  | 'contas'
  | 'categorias';

export function AdminPanel({
  state,
  staffRole = 'proprietario',
  loggedBarberId,
  loggedUserName,
  onSwitchToClientView,
  onLogout,
  onUpdateApptStatus,
  onCompleteAppointment,
  onRevertAppointment,
  onSaveBooking,
  onSaveService,
  onDeleteService,
  onToggleBarberActive,
  onSaveBarber,
  onSaveBarberSchedule,
  onConfirmDeleteBarber,
  onSaveAbsence,
  onDeleteAbsence,
  onSaveClient,
  onConfirmDeleteClient,
  onSaveBankAccount,
  onDeleteBankAccount,
  onSaveExpense,
  onPayExpense,
  onRevertExpense,
  onDeleteExpense,
  onSaveFinancialEntry,
  onDeleteFinancialEntry,
  onAddCategory,
  onEditCategory,
  onDeleteCategory,
  onSaveSettings,
  onShowToast,
  cloudUserEmail = null,
  isCloudConnected = false,
  onConnectGoogleCloud,
  onForcePushLocalToCloud,
  accessProfile = null,
  activeTenantId = INDIVIDUAL_TENANT_ID,
  companies = [],
  accessUsers = [],
  platformMasters = [],
  onSwitchTenant,
  onCreateCompany,
  onToggleCompanySuspended,
  onDeleteCompany,
  onSaveAccessUser,
  onToggleAccessUserSuspended,
  onDeleteAccessUser,
  onAddPlatformMaster,
  onTogglePlatformMasterActive,
  onDeletePlatformMaster,
  userShopName = null,
  userDisplayName = null,
  userPhone = null,
  needsFirstLoginOnboarding = false,
  onSaveFirstLoginContact,
  onFinishFirstLoginOnboarding,
  themeMode = DEFAULT_THEME_MODE,
  onToggleThemeMode,
  onPreviewAppearance,
}: AdminPanelProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>(
    staffRole === 'barbeiro' ? 'meu-dia' : 'dashboard'
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [financeSubTab, setFinanceSubTab] = useState<FinanceSubTab>('resumo');
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(Boolean(needsFirstLoginOnboarding));
  const [fieldTourOpen, setFieldTourOpen] = useState<boolean>(false);
  const [fieldTourStep, setFieldTourStep] = useState<number>(0);
  const [extractingPalette, setExtractingPalette] = useState<boolean>(false);
  const [cepLoading, setCepLoading] = useState<boolean>(false);
  const [cepFeedback, setCepFeedback] = useState<{ type: 'ok' | 'error'; message: string } | null>(
    null
  );
  const lastFetchedCepRef = useRef<string>('');
  const cepRequestSeqRef = useRef<number>(0);

  // Empresas & Acessos form/filter state
  const [newCompanyName, setNewCompanyName] = useState('');
  const [newCompanyOwnerEmail, setNewCompanyOwnerEmail] = useState('');
  const [newCompanyOwnerName, setNewCompanyOwnerName] = useState('');
  const [creatingCompany, setCreatingCompany] = useState(false);
  const [confirmDeleteCompanyId, setConfirmDeleteCompanyId] = useState<string | null>(null);

  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserCompanyId, setNewUserCompanyId] = useState<string>(INDIVIDUAL_TENANT_ID);
  const [newUserRole, setNewUserRole] = useState<CompanyUserRole>('secundario');
  const [savingAccessUser, setSavingAccessUser] = useState(false);
  const [userCompanyFilter, setUserCompanyFilter] = useState<string>('all');
  const [confirmDeleteUserEmail, setConfirmDeleteUserEmail] = useState<string | null>(null);

  const [newMasterEmail, setNewMasterEmail] = useState('');
  const [newMasterName, setNewMasterName] = useState('');
  const [savingMaster, setSavingMaster] = useState(false);
  const [confirmDeleteMasterEmail, setConfirmDeleteMasterEmail] = useState<string | null>(null);
  const todayStr = getTodayStr();
  const currentMonthStr = todayStr.slice(0, 7);
  const [dashboardMonth, setDashboardMonth] = useState<string>(currentMonthStr);

  // Meu Dia operational screen state
  const [meuDiaBarberId, setMeuDiaBarberId] = useState<string>(
    () => loggedBarberId || state.barbers[0]?.id || ''
  );
  const [meuDiaDate, setMeuDiaDate] = useState<string>(todayStr);

  // Agenda filters (default to today for clean Kanban queue)
  const [agendaDateFilter, setAgendaDateFilter] = useState(todayStr);
  const [agendaBarberFilter, setAgendaBarberFilter] = useState(
    staffRole === 'barbeiro' && loggedBarberId ? loggedBarberId : 'all'
  );
  const [agendaStatusFilter, setAgendaStatusFilter] = useState('all');
  const [agendaViewMode, setAgendaViewMode] = useState<'kanban' | 'weekly' | 'list'>('kanban');
  const [weeklyAnchorDate, setWeeklyAnchorDate] = useState<string>(todayStr);

  // Absence filters
  const [absenceBarberFilter, setAbsenceBarberFilter] = useState('all');
  const [hidePastAbsences, setHidePastAbsences] = useState(false);

  // Client search
  const [clientSearch, setClientSearch] = useState('');

  // Owner Finance global filters
  const [finStartDate, setFinStartDate] = useState('');
  const [finEndDate, setFinEndDate] = useState('');
  const [finBarberFilter, setFinBarberFilter] = useState('all');
  const [finPaymentFilter, setFinPaymentFilter] = useState('all');

  // Expense filters
  const [expenseStatusFilter, setExpenseStatusFilter] = useState<'all' | 'Pendente' | 'Pago'>('all');
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState('all');
  const [expenseSearch, setExpenseSearch] = useState('');

  // Financial entries filters
  const [entryTypeFilter, setEntryTypeFilter] = useState<'all' | 'Entrada' | 'Saída'>('all');
  const [entryAccountFilter, setEntryAccountFilter] = useState('all');
  const [entrySearch, setEntrySearch] = useState('');

  // Modals state
  const [showNewBookingModal, setShowNewBookingModal] = useState(false);
  const [editingAppointment, setEditingAppointment] = useState<AppointmentItem | null>(null);
  const [newBookingDefaultBarberId, setNewBookingDefaultBarberId] = useState<string | undefined>(
    undefined
  );
  const [newBookingDefaultDate, setNewBookingDefaultDate] = useState<string | undefined>(undefined);
  const [completingAppointment, setCompletingAppointment] = useState<AppointmentItem | null>(null);
  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<ServiceItem | null>(null);
  const [barberModalOpen, setBarberModalOpen] = useState(false);
  const [editingBarber, setEditingBarber] = useState<BarberItem | null>(null);
  const [scheduleBarber, setScheduleBarber] = useState<BarberItem | null>(null);
  const [barberToDelete, setBarberToDelete] = useState<BarberItem | null>(null);
  const [absenceModalOpen, setAbsenceModalOpen] = useState(false);
  const [editingAbsence, setEditingAbsence] = useState<BarberAbsenceItem | null>(null);
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientItem | null>(null);
  const [clientToDelete, setClientToDelete] = useState<ClientItem | null>(null);

  // Finance modals
  const [bankAccountModalOpen, setBankAccountModalOpen] = useState(false);
  const [editingBankAccount, setEditingBankAccount] = useState<BankAccountItem | null>(null);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseItem | null>(null);
  const [payingExpense, setPayingExpense] = useState<ExpenseItem | null>(null);
  const [financialEntryModalOpen, setFinancialEntryModalOpen] = useState(false);
  const [editingFinancialEntry, setEditingFinancialEntry] = useState<FinancialEntryItem | null>(null);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<{
    name: string;
    kind: CategoryKind;
  } | null>(null);
  const [manageCategoriesModalOpen, setManageCategoriesModalOpen] = useState(false);
  const [manageCategoriesDefaultKind, setManageCategoriesDefaultKind] =
    useState<CategoryKind>('Despesa');

  // Settings form state
  const [settingsForm, setSettingsForm] = useState<ShopSettings>(() =>
    JSON.parse(JSON.stringify(state.settings))
  );
  const logoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSettingsForm(JSON.parse(JSON.stringify(state.settings)));
  }, [state.settings]);

  useEffect(() => {
    return () => {
      onPreviewAppearance?.(null);
    };
  }, [onPreviewAppearance]);

  const isMaster = accessProfile?.role === 'master';
  const isSecondary = accessProfile?.role === 'secundario';
  const isOwnerRole = staffRole === 'proprietario';
  const isBarberRole = staffRole === 'barbeiro';

  const allowedTabsForRole: AdminTab[] = useMemo(() => {
    const all: AdminTab[] = [
      'dashboard',
      'meu-dia',
      'agenda',
      'servicos',
      'equipe',
      'ausencias',
      'clientes',
      'financeiro',
      'empresas',
      'configuracoes',
    ];
    return isSecondary ? all.filter((t) => t !== 'empresas') : all;
  }, [isSecondary]);

  const visibleTourSteps = useMemo(
    () => BARBERAPP_FIELD_TOUR_STEPS.filter((st) => allowedTabsForRole.includes(st.tab)),
    [allowedTabsForRole]
  );

  useEffect(() => {
    if (needsFirstLoginOnboarding) {
      setFieldTourOpen(false);
      setOnboardingOpen(true);
    }
  }, [needsFirstLoginOnboarding]);

  useEffect(() => {
    if (!fieldTourOpen || visibleTourSteps.length === 0) return;
    const clampedIdx = Math.min(fieldTourStep, visibleTourSteps.length - 1);
    const targetTab = visibleTourSteps[clampedIdx]?.tab;
    if (targetTab && allowedTabsForRole.includes(targetTab)) {
      setActiveTab(targetTab);
    }
  }, [fieldTourOpen, fieldTourStep, visibleTourSteps, allowedTabsForRole]);

  const handleSkipAllTutorial = () => {
    setOnboardingOpen(false);
    setFieldTourOpen(false);
    if (onFinishFirstLoginOnboarding) {
      void onFinishFirstLoginOnboarding();
    }
  };

  const handleStartFieldTour = () => {
    setOnboardingOpen(false);
    setFieldTourStep(0);
    setFieldTourOpen(true);
    if (onFinishFirstLoginOnboarding) {
      void onFinishFirstLoginOnboarding();
    }
  };

  useEffect(() => {
    if (!allowedTabsForRole.includes(activeTab)) {
      setActiveTab(allowedTabsForRole[0] || 'dashboard');
    }
  }, [allowedTabsForRole, activeTab]);

  useEffect(() => {
    if (isBarberRole && loggedBarberId) {
      setMeuDiaBarberId(loggedBarberId);
    } else if (!meuDiaBarberId && state.barbers[0]?.id) {
      setMeuDiaBarberId(state.barbers[0].id);
    }
  }, [isBarberRole, loggedBarberId, state.barbers, meuDiaBarberId]);

  useEffect(() => {
    if (accessProfile && accessProfile.role === 'principal') {
      setNewUserCompanyId(accessProfile.companyId);
      setNewUserRole('secundario');
      setUserCompanyFilter(accessProfile.companyId);
    } else if (accessProfile && accessProfile.role === 'master') {
      setNewUserCompanyId((prev) => {
        if (prev === INDIVIDUAL_TENANT_ID || companies.some((c) => c.id === prev)) {
          return prev;
        }
        return INDIVIDUAL_TENANT_ID;
      });
    }
  }, [accessProfile, companies]);

  const visibleNavItems = NAV_ITEMS.filter((item) => allowedTabsForRole.includes(item.id));

  const visibleCompanies = isMaster
    ? companies
    : accessProfile
    ? companies.filter((c) => c.id === accessProfile.companyId)
    : [];

  const visibleUsers = accessUsers.filter((u) => {
    if (isBootstrapMasterEmail(u.email)) return false;
    if (isMaster) return true;
    if (accessProfile) return u.companyId === accessProfile.companyId;
    return false;
  });

  const filteredAccessUsers = visibleUsers.filter((u) => {
    if (!isMaster) return true;
    if (userCompanyFilter === 'all') return true;
    return u.companyId === userCompanyFilter;
  });

  const activeCompanyObj = companies.find((c) => c.id === activeTenantId);

  const handleCreateCompanySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateCompany || creatingCompany) return;
    if (!newCompanyName.trim()) {
      onShowToast('Informe o nome da empresa.', 'error');
      return;
    }
    setCreatingCompany(true);
    try {
      const ok = await onCreateCompany({
        name: newCompanyName.trim(),
        ownerEmail: newCompanyOwnerEmail.trim() || undefined,
        ownerName: newCompanyOwnerName.trim() || undefined,
      });
      if (ok) {
        setNewCompanyName('');
        setNewCompanyOwnerEmail('');
        setNewCompanyOwnerName('');
      }
    } finally {
      setCreatingCompany(false);
    }
  };

  const handleSaveAccessUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveAccessUser || savingAccessUser) return;
    const emailClean = newUserEmail.trim().toLowerCase();
    if (!emailClean || !emailClean.includes('@')) {
      onShowToast('Informe um e-mail Gmail válido.', 'error');
      return;
    }
    if (!newUserName.trim()) {
      onShowToast('Informe o nome ou identificação do usuário.', 'error');
      return;
    }
    const targetCompanyId = isMaster
      ? newUserCompanyId
      : accessProfile?.companyId || INDIVIDUAL_TENANT_ID;
    const targetRole: CompanyUserRole = isMaster ? newUserRole : 'secundario';

    setSavingAccessUser(true);
    try {
      const ok = await onSaveAccessUser({
        email: emailClean,
        name: newUserName.trim(),
        companyId: targetCompanyId,
        role: targetRole,
      });
      if (ok) {
        setNewUserEmail('');
        setNewUserName('');
      }
    } finally {
      setSavingAccessUser(false);
    }
  };

  const handleAddMasterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddPlatformMaster || savingMaster) return;
    const emailClean = newMasterEmail.trim().toLowerCase();
    if (!emailClean || !emailClean.includes('@')) {
      onShowToast('Informe um e-mail Google válido para o novo Master.', 'error');
      return;
    }
    setSavingMaster(true);
    try {
      const ok = await onAddPlatformMaster({
        email: emailClean,
        name: newMasterName.trim() || undefined,
      });
      if (ok) {
        setNewMasterEmail('');
        setNewMasterName('');
      }
    } finally {
      setSavingMaster(false);
    }
  };

  const handleCopyCompanyLink = async (companyId: string, companyName: string) => {
    const basePath = window.location.pathname || '/';
    const url = `${window.location.origin}${basePath}?empresa=${encodeURIComponent(companyId)}`;
    try {
      await navigator.clipboard.writeText(url);
      onShowToast(`Link de agendamento de "${companyName}" copiado!`);
    } catch {
      onShowToast(`Link: ${url}`);
    }
  };

  const currentDateFormatted = new Date().toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  // Dashboard calculations (excluindo cancelados e faltas)
  const todayAppts = state.appointments
    .filter((a) => a.date === todayStr && a.status !== 'Cancelado' && a.status !== 'Faltou')
    .sort((a, b) => a.time.localeCompare(b.time));
  const todayRev = todayAppts.reduce((sum, a) => sum + getAppointmentRevenue(a), 0);
  const completedApptsList = state.appointments.filter((a) => a.status === 'Concluído');
  const completedAll = completedApptsList.length;

  const totalAppointmentsRev = completedApptsList.reduce(
    (s, a) => s + getAppointmentRevenue(a),
    0
  );
  const totalManualIncomeAll = state.financialEntries
    .filter((f) => f.type === 'Entrada')
    .reduce((s, f) => s + Number(f.amount), 0);
  const overallRevenue = totalAppointmentsRev + totalManualIncomeAll;
  const averageTicket = completedAll > 0 ? overallRevenue / completedAll : 0;

  const activeDashboardMonth = dashboardMonth || currentMonthStr;
  const monthCompletedAppts = completedApptsList.filter((a) =>
    a.date.startsWith(activeDashboardMonth)
  );
  const monthManualIncomes = state.financialEntries.filter(
    (f) => f.type === 'Entrada' && f.date.startsWith(activeDashboardMonth)
  );
  const monthRevenue =
    monthCompletedAppts.reduce((s, a) => s + getAppointmentRevenue(a), 0) +
    monthManualIncomes.reduce((s, f) => s + Number(f.amount), 0);

  // Filtered agenda appointments
  const filteredAgenda = state.appointments
    .filter((a) => {
      if (agendaDateFilter && a.date !== agendaDateFilter) return false;
      if (agendaBarberFilter !== 'all' && a.barberId !== agendaBarberFilter) return false;
      if (agendaStatusFilter !== 'all' && a.status !== agendaStatusFilter) return false;
      return true;
    })
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  // Filtered clients
  const q = clientSearch.toLowerCase();
  const filteredClients = state.clients.filter(
    (c) => c.name.toLowerCase().includes(q) || c.phone.includes(q)
  );

  // Owner Finance calculations (respeita período, barbeiro, forma de pagamento e comissão congelada)
  const barberMap = useMemo(
    () => new Map(state.barbers.map((b) => [b.id, b])),
    [state.barbers]
  );

  const normalizePayLabel = (p: string | undefined): string =>
    p === 'Pix' ? 'PIX' : p === 'Cartão' ? 'Cartão Débito' : p || 'PIX';

  const completedAppts = state.appointments.filter((a) => {
    if (a.status !== 'Concluído') return false;
    if (finStartDate && a.date < finStartDate) return false;
    if (finEndDate && a.date > finEndDate) return false;
    if (finBarberFilter !== 'all' && a.barberId !== finBarberFilter) return false;
    if (finPaymentFilter !== 'all' && normalizePayLabel(a.payment) !== finPaymentFilter) {
      return false;
    }
    return true;
  });

  const manualIncomeEntries = state.financialEntries.filter((f) => {
    if (f.type !== 'Entrada') return false;
    if (finBarberFilter !== 'all') return false;
    if (finStartDate && f.date < finStartDate) return false;
    if (finEndDate && f.date > finEndDate) return false;
    if (finPaymentFilter !== 'all' && normalizePayLabel(f.payment) !== finPaymentFilter) {
      return false;
    }
    return true;
  });

  const manualOutflowEntries = state.financialEntries.filter((f) => {
    if (f.type !== 'Saída') return false;
    if (finStartDate && f.date < finStartDate) return false;
    if (finEndDate && f.date > finEndDate) return false;
    return true;
  });

  const apptsRevenue = completedAppts.reduce((s, a) => s + getAppointmentRevenue(a), 0);
  const totalManualIncome = manualIncomeEntries.reduce((s, f) => s + Number(f.amount), 0);
  const totalManualOutflows = manualOutflowEntries.reduce((s, f) => s + Number(f.amount), 0);
  const totalRevenue = apptsRevenue + totalManualIncome;
  const filteredTicketMedio = completedAppts.length > 0 ? apptsRevenue / completedAppts.length : 0;

  // Agrupamento histórico por profissional (inclui profissionais removidos com atendimentos concluídos)
  const barberBreakdownMap = new Map<
    string,
    { id: string; name: string; defaultCommission: number; count: number; rev: number; comm: number }
  >();
  state.barbers.forEach((b) => {
    if (finBarberFilter === 'all' || finBarberFilter === b.id) {
      barberBreakdownMap.set(b.id, {
        id: b.id,
        name: b.name,
        defaultCommission: b.commission,
        count: 0,
        rev: 0,
        comm: 0,
      });
    }
  });
  completedAppts.forEach((a) => {
    const rev = getAppointmentRevenue(a);
    const comm = getAppointmentCommission(a, barberMap);
    const existingRow = barberBreakdownMap.get(a.barberId) || {
      id: a.barberId,
      name: a.barberName,
      defaultCommission: a.commissionRate ?? 0,
      count: 0,
      rev: 0,
      comm: 0,
    };
    existingRow.count += 1;
    existingRow.rev += rev;
    existingRow.comm += comm;
    barberBreakdownMap.set(a.barberId, existingRow);
  });
  const barberBreakdown = Array.from(barberBreakdownMap.values()).map((row) => ({
    barber: barberMap.get(row.id) || {
      id: row.id,
      name: row.name,
      role: 'Histórico',
      commission: row.defaultCommission,
      active: false,
    },
    count: row.count,
    rev: row.rev,
    comm: row.comm,
    net: row.rev - row.comm,
  }));
  const totalCommission = barberBreakdown.reduce((s, item) => s + item.comm, 0);

  const pendingExpenses = state.expenses.filter((e) => e.status === 'Pendente');
  const paidExpenses = state.expenses.filter((e) => {
    if (e.status !== 'Pago') return false;
    const refDate = e.paidDate || e.dueDate;
    if (finStartDate && refDate < finStartDate) return false;
    if (finEndDate && refDate > finEndDate) return false;
    return true;
  });
  const totalPendingExpenses = pendingExpenses.reduce((s, e) => s + Number(e.amount), 0);
  const totalPaidExpenses =
    paidExpenses.reduce((s, e) => s + Number(e.amount), 0) + totalManualOutflows;
  const overdueExpensesCount = pendingExpenses.filter((e) => e.dueDate < todayStr).length;
  const totalBankBalance = state.bankAccounts.reduce((s, b) => s + Number(b.balance), 0);
  const netProfit = totalRevenue - totalCommission - totalPaidExpenses;

  // Payment breakdown across completed appointments + manual income
  const paymentTotals = completedAppts.reduce<Record<string, { count: number; rev: number; comm: number }>>(
    (acc, a) => {
      const key = normalizePayLabel(a.payment);
      const prev = acc[key] || { count: 0, rev: 0, comm: 0 };
      prev.count += 1;
      prev.rev += getAppointmentRevenue(a);
      prev.comm += getAppointmentCommission(a, barberMap);
      acc[key] = prev;
      return acc;
    },
    {}
  );
  manualIncomeEntries.forEach((f) => {
    const key = normalizePayLabel(f.payment);
    const prev = paymentTotals[key] || { count: 0, rev: 0, comm: 0 };
    prev.count += 1;
    prev.rev += Number(f.amount);
    paymentTotals[key] = prev;
  });

  // Daily breakdown report
  const dailyReportRows = (() => {
    const map = new Map<string, { date: string; count: number; rev: number; comm: number }>();
    completedAppts.forEach((a) => {
      const cur = map.get(a.date) || { date: a.date, count: 0, rev: 0, comm: 0 };
      cur.count += 1;
      cur.rev += getAppointmentRevenue(a);
      cur.comm += getAppointmentCommission(a, barberMap);
      map.set(a.date, cur);
    });
    manualIncomeEntries.forEach((f) => {
      const cur = map.get(f.date) || { date: f.date, count: 0, rev: 0, comm: 0 };
      cur.count += 1;
      cur.rev += Number(f.amount);
      map.set(f.date, cur);
    });
    return Array.from(map.values())
      .map((r) => ({ ...r, net: r.rev - r.comm }))
      .sort((a, b) => b.date.localeCompare(a.date));
  })();

  // Unified financial ledger (Lançamentos realizados)
  const accountNameById = state.bankAccounts.reduce<Record<string, string>>((acc, b) => {
    acc[b.id] = b.name;
    return acc;
  }, {});

  type LedgerItem =
    | {
        uid: string;
        kind: 'manual';
        type: 'Entrada' | 'Saída';
        date: string;
        description: string;
        category: string;
        payment: string;
        bankAccountId: string;
        bankAccountName: string;
        amount: number;
        notes?: string;
        sourceEntry: FinancialEntryItem;
      }
    | {
        uid: string;
        kind: 'expense';
        type: 'Saída';
        date: string;
        description: string;
        category: string;
        payment: string;
        bankAccountId: string;
        bankAccountName: string;
        amount: number;
        notes?: string;
        sourceExpense: ExpenseItem;
      }
    | {
        uid: string;
        kind: 'appointment';
        type: 'Entrada';
        date: string;
        description: string;
        category: string;
        payment: string;
        bankAccountId: string;
        bankAccountName: string;
        amount: number;
        notes?: string;
        sourceAppt: AppointmentItem;
      };

  const allLedgerItems: LedgerItem[] = [
    ...state.financialEntries.map((f) => ({
      uid: `manual_${f.id}`,
      kind: 'manual' as const,
      type: f.type,
      date: f.date,
      description: f.description,
      category: f.category,
      payment: f.payment,
      bankAccountId: f.bankAccountId,
      bankAccountName: accountNameById[f.bankAccountId] || f.bankAccountName || 'Conta removida',
      amount: Number(f.amount),
      notes: f.notes,
      sourceEntry: f,
    })),
    ...paidExpenses.map((e) => ({
      uid: `expense_${e.id}`,
      kind: 'expense' as const,
      type: 'Saída' as const,
      date: e.paidDate || e.dueDate,
      description: e.description,
      category: e.category,
      payment: 'Conta Paga',
      bankAccountId: e.bankAccountId || '',
      bankAccountName:
        (e.bankAccountId ? accountNameById[e.bankAccountId] : '') ||
        e.bankAccountName ||
        'Conta não informada',
      amount: Number(e.amount),
      notes: e.notes,
      sourceExpense: e,
    })),
    ...completedAppts.map((a) => ({
      uid: `appt_${a.id}`,
      kind: 'appointment' as const,
      type: 'Entrada' as const,
      date: a.date,
      description: `${a.serviceName} (${a.clientName})`,
      category: `Atendimento · ${a.barberName}`,
      payment: a.payment === 'Pix' ? 'PIX' : a.payment === 'Cartão' ? 'Cartão Débito' : a.payment,
      bankAccountId: a.bankAccountId || '',
      bankAccountName:
        (a.bankAccountId ? accountNameById[a.bankAccountId] : '') ||
        a.bankAccountName ||
        'Conta não informada',
      amount: getAppointmentRevenue(a),
      sourceAppt: a,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  const entryQ = entrySearch.toLowerCase();
  const filteredLedger = allLedgerItems.filter((item) => {
    if (entryTypeFilter !== 'all' && item.type !== entryTypeFilter) return false;
    if (entryAccountFilter !== 'all' && item.bankAccountId !== entryAccountFilter) return false;
    if (
      entryQ &&
      !item.description.toLowerCase().includes(entryQ) &&
      !item.category.toLowerCase().includes(entryQ) &&
      !item.bankAccountName.toLowerCase().includes(entryQ)
    ) {
      return false;
    }
    return true;
  });

  const ledgerInflows = filteredLedger
    .filter((i) => i.type === 'Entrada')
    .reduce((s, i) => s + i.amount, 0);
  const ledgerOutflows = filteredLedger
    .filter((i) => i.type === 'Saída')
    .reduce((s, i) => s + i.amount, 0);
  const ledgerNet = ledgerInflows - ledgerOutflows;

  // Filtered expenses
  const expQ = expenseSearch.toLowerCase();
  const filteredExpenses = state.expenses
    .filter((e) => {
      if (expenseStatusFilter !== 'all' && e.status !== expenseStatusFilter) return false;
      if (expenseCategoryFilter !== 'all' && e.category !== expenseCategoryFilter) return false;
      if (expQ && !e.description.toLowerCase().includes(expQ)) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'Pendente' ? -1 : 1;
      return a.dueDate.localeCompare(b.dueDate);
    });

  const renderAppointmentCard = (a: AppointmentItem) => {
    const statusColors: Record<AppointmentStatus, string> = {
      Aguardando:
        'bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-transparent',
      Confirmado:
        'bg-sky-100 text-sky-700 border border-sky-200 dark:bg-sky-500/15 dark:text-sky-400 dark:border-transparent',
      'Cliente Chegou':
        'bg-indigo-100 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/20 dark:text-indigo-300 dark:border-transparent',
      'Em Atendimento':
        'bg-purple-100 text-purple-700 border border-purple-200 dark:bg-purple-500/20 dark:text-purple-300 dark:border-transparent',
      Concluído:
        'bg-emerald-100 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-transparent',
      Faltou:
        'bg-orange-100 text-orange-700 border border-orange-200 dark:bg-orange-500/20 dark:text-orange-300 dark:border-transparent',
      Cancelado:
        'bg-red-100 text-red-700 border border-red-200 dark:bg-red-500/15 dark:text-red-400 dark:border-transparent',
    };
    const isUnconfirmed = a.status === 'Aguardando';
    const isFinishedOrCancelled =
      a.status === 'Concluído' || a.status === 'Cancelado' || a.status === 'Faltou';
    const cleanPhone = (a.clientPhone || '').replace(/\D/g, '');
    const rev = getAppointmentRevenue(a);
    return (
      <div
        key={a.id}
        className={`p-4 rounded-xl flex flex-wrap items-center justify-between gap-3 border ${
          isUnconfirmed
            ? 'bg-amber-50 border-amber-300 dark:bg-amber-500/10 dark:border-amber-400/60'
            : a.status === 'Cliente Chegou'
              ? 'bg-indigo-50 border-indigo-300 dark:bg-indigo-500/10 dark:border-indigo-400/50'
              : 'app-inset'
        }`}
      >
        <div className="flex items-center gap-3.5">
          <div className="px-3 py-2 rounded-xl brand-pill font-bold text-sm text-center tabular-nums">
            <div>{a.time}</div>
            <div className="text-[10px] text-slate-500 dark:text-gray-400 font-normal">
              {a.date.split('-').reverse().slice(0, 2).join('/')}
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="font-bold text-slate-900 dark:text-white text-sm">{a.clientName}</h4>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  statusColors[a.status] ||
                  'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-gray-300'
                }`}
              >
                {a.status === 'Aguardando' ? 'Não confirmado' : a.status}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5 tabular-nums">
              {a.serviceName} •{' '}
              <span className="text-slate-700 dark:text-gray-300">{a.barberName}</span> •{' '}
              <strong className="text-emerald-600 dark:text-emerald-400">{formatBRL(rev)}</strong>
              {a.status === 'Concluído' && (
                <span className="text-slate-500 dark:text-gray-400">
                  {' '}
                  • {a.payment}
                  {a.bankAccountName ? ` (${a.bankAccountName})` : ''}
                </span>
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {!isFinishedOrCancelled && (
            <>
              <button
                type="button"
                onClick={() => setCompletingAppointment(a)}
                title="Finalizar venda e receber pagamento"
                className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white dark:bg-emerald-500/15 dark:hover:bg-emerald-500 dark:text-emerald-400 dark:hover:text-black text-xs font-semibold transition cursor-pointer"
              >
                <i className="fa-solid fa-check mr-1" /> Concluir
              </button>
              <button
                type="button"
                onClick={() => onUpdateApptStatus(a.id, 'Cancelado')}
                title="Cancelar ou marcar que não compareceu"
                className="px-2.5 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-600 hover:text-white dark:bg-red-500/15 dark:hover:bg-red-500 dark:text-red-400 dark:hover:text-white text-xs font-semibold transition cursor-pointer"
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </>
          )}
          {a.status === 'Concluído' && (
            <button
              type="button"
              onClick={() => onRevertAppointment(a.id)}
              title="Estornar lançamento e reabrir atendimento"
              className="px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-600 hover:text-white dark:bg-amber-500/15 dark:hover:bg-amber-500 dark:text-amber-400 dark:hover:text-black text-xs font-semibold transition cursor-pointer"
            >
              <i className="fa-solid fa-rotate-left" /> Estornar
            </button>
          )}
          {cleanPhone && (
            <a
              href={`https://wa.me/55${cleanPhone}`}
              target="_blank"
              rel="noopener noreferrer"
              title="WhatsApp"
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-emerald-600 text-slate-700 hover:text-white dark:bg-white/10 dark:text-white text-xs transition"
            >
              <i className="fa-brands fa-whatsapp" />
            </a>
          )}
        </div>
      </div>
    );
  };

  const applyLogoWithPalette = async (logoSrc: string) => {
    setSettingsForm((prev) => ({ ...prev, logo: logoSrc }));
    setExtractingPalette(true);
    try {
      const extracted = await extractPaletteFromImageSrc(logoSrc);
      setSettingsForm((prev) => ({
        ...prev,
        logo: logoSrc,
        brandPrimary: extracted.primary,
        brandSecondary: extracted.secondary,
        brandPalette: extracted.palette,
      }));
      onPreviewAppearance?.({
        brandPrimary: extracted.primary,
        brandSecondary: extracted.secondary,
      });
      onShowToast('Logomarca importada e paleta de cores gerada automaticamente!');
    } finally {
      setExtractingPalette(false);
    }
  };

  const handleExtractPaletteFromCurrentLogo = async () => {
    if (!settingsForm.logo) {
      onShowToast('Importe uma logomarca primeiro para extrair as cores.', 'error');
      return;
    }
    setExtractingPalette(true);
    try {
      const extracted = await extractPaletteFromImageSrc(settingsForm.logo);
      setSettingsForm((prev) => ({
        ...prev,
        brandPrimary: extracted.primary,
        brandSecondary: extracted.secondary,
        brandPalette: extracted.palette,
      }));
      onPreviewAppearance?.({
        brandPrimary: extracted.primary,
        brandSecondary: extracted.secondary,
      });
      onShowToast('Paleta de cores extraída da logomarca! Clique em Salvar para fixar.');
    } finally {
      setExtractingPalette(false);
    }
  };

  const handleResetDefaultPalette = () => {
    setSettingsForm((prev) => ({
      ...prev,
      brandPrimary: DEFAULT_BRAND_PRIMARY,
      brandSecondary: DEFAULT_BRAND_SECONDARY,
      brandPalette: [DEFAULT_BRAND_PRIMARY, DEFAULT_BRAND_SECONDARY],
    }));
    onPreviewAppearance?.({
      brandPrimary: DEFAULT_BRAND_PRIMARY,
      brandSecondary: DEFAULT_BRAND_SECONDARY,
    });
    onShowToast('Paleta padrão dourada restaurada! Salve para confirmar.');
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = ev.target?.result;
      if (typeof result !== 'string') return;
      const img = new Image();
      img.onload = () => {
        const maxDim = 256;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          void applyLogoWithPalette(result);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/webp', 0.85);
        void applyLogoWithPalette(compressed.length < result.length ? compressed : result);
      };
      img.onerror = () => {
        void applyLogoWithPalette(result);
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  };

  const copyMondayToWeekdays = () => {
    const monday = settingsForm.hours[1];
    if (!monday) return;
    setSettingsForm((prev) => ({
      ...prev,
      hours: prev.hours.map((h, idx) =>
        [2, 3, 4, 5].includes(idx)
          ? {
              ...h,
              open: monday.open,
              start: monday.start,
              end: monday.end,
              lunchStart: monday.lunchStart,
              lunchEnd: monday.lunchEnd,
            }
          : h
      ),
    }));
    onShowToast('Horários de Segunda replicados para Ter–Sex!');
  };

  const handleSettingsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normPrimary = normalizeHexColor(settingsForm.brandPrimary, DEFAULT_BRAND_PRIMARY);
    const normSecondary = normalizeHexColor(
      settingsForm.brandSecondary,
      deriveSecondaryColor(normPrimary)
    );
    const normalizedPalette = (
      Array.isArray(settingsForm.brandPalette) && settingsForm.brandPalette.length > 0
        ? settingsForm.brandPalette
        : [normPrimary, normSecondary]
    ).map((hex) => normalizeHexColor(hex, normPrimary));

    const rawMaps = settingsForm.mapsUrl.trim();
    const safeMaps = rawMaps ? sanitizeSafeExternalUrl(rawMaps) : '';
    if (rawMaps && !safeMaps) {
      onShowToast('O link do Google Maps deve começar com https:// ou http://.', 'error');
      return;
    }

    onSaveSettings({
      ...settingsForm,
      name: settingsForm.name.trim(),
      phone: settingsForm.phone.trim(),
      slogan: settingsForm.slogan.trim(),
      cep: settingsForm.cep.trim(),
      street: settingsForm.street.trim(),
      number: settingsForm.number.trim(),
      neighborhood: settingsForm.neighborhood.trim(),
      city: settingsForm.city.trim(),
      state: settingsForm.state.trim().toUpperCase(),
      mapsUrl: safeMaps,
      adminUser: settingsForm.adminUser.trim(),
      themeMode: settingsForm.themeMode === 'light' ? 'light' : 'dark',
      brandPrimary: normPrimary,
      brandSecondary: normSecondary,
      brandPalette: normalizedPalette,
    });
    onPreviewAppearance?.(null);
  };

  const formatCepMask = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 8);
    if (digits.length > 5) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
    return digits;
  };

  const lookupAddressByCep = async (rawCep: string, force = false) => {
    const digits = rawCep.replace(/\D/g, '');
    if (digits.length !== 8) {
      if (force) {
        setCepFeedback({ type: 'error', message: 'Digite os 8 dígitos do CEP.' });
      }
      return;
    }
    if (!force && lastFetchedCepRef.current === digits) return;

    const seq = ++cepRequestSeqRef.current;
    setCepLoading(true);
    setCepFeedback(null);
    try {
      const response = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
      if (!response.ok) {
        throw new Error(`ViaCEP HTTP ${response.status}`);
      }
      const data = (await response.json()) as {
        erro?: boolean;
        logradouro?: string;
        bairro?: string;
        localidade?: string;
        uf?: string;
      };
      if (seq !== cepRequestSeqRef.current) return;
      if (data.erro) {
        lastFetchedCepRef.current = '';
        setCepFeedback({ type: 'error', message: 'CEP não encontrado.' });
        return;
      }

      lastFetchedCepRef.current = digits;
      setSettingsForm((prev) => ({
        ...prev,
        cep: formatCepMask(digits),
        street: data.logradouro?.trim() || prev.street,
        neighborhood: data.bairro?.trim() || prev.neighborhood,
        city: data.localidade?.trim() || prev.city,
        state: data.uf?.trim().toUpperCase() || prev.state,
      }));
      setCepFeedback({ type: 'ok', message: 'Endereço preenchido pelo CEP.' });
    } catch {
      if (seq !== cepRequestSeqRef.current) return;
      lastFetchedCepRef.current = '';
      setCepFeedback({
        type: 'error',
        message: 'Não foi possível consultar o CEP agora. Preencha manualmente.',
      });
    } finally {
      if (seq === cepRequestSeqRef.current) {
        setCepLoading(false);
      }
    }
  };

  const goToCreateBankAccount = () => {
    setCompletingAppointment(null);
    setPayingExpense(null);
    setFinancialEntryModalOpen(false);
    setActiveTab('financeiro');
    setFinanceSubTab('contas');
    setEditingBankAccount(null);
    setBankAccountModalOpen(true);
  };

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen]);

  const handleSelectTab = (tab: AdminTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const renderSidebarNavItems = (mobile = false) =>
    visibleNavItems.map((item) => {
      const isActive = activeTab === item.id;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => handleSelectTab(item.id)}
          data-tab={!mobile ? item.id : undefined}
          className={`${mobile ? 'w-full py-3 px-3.5' : 'admin-nav-btn px-3.5 py-2.5'} flex items-center gap-3 rounded-xl text-sm font-medium text-left whitespace-nowrap transition cursor-pointer ${
            isActive
              ? 'brand-nav-active'
              : 'text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
          }`}
        >
          <i className={`fa-solid ${item.icon} w-4 text-center shrink-0`} />
          <span className="truncate">{item.label}</span>
          {item.id === 'ausencias' &&
            state.absences.filter((abs) => abs.endDate >= todayStr).length > 0 && (
              <span className="ml-auto text-xs brand-pill px-2 py-0.5 rounded-full font-semibold shrink-0">
                {state.absences.filter((abs) => abs.endDate >= todayStr).length}
              </span>
            )}
          {item.id === 'clientes' && (
            <span
              id={!mobile ? 'sidebar-clients-count' : undefined}
              className="ml-auto text-xs bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-gray-200 px-2 py-0.5 rounded-full shrink-0"
            >
              {state.clients.length}
            </span>
          )}
          {item.id === 'financeiro' && pendingExpenses.length > 0 && (
            <span className="ml-auto text-xs bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-400 px-2 py-0.5 rounded-full font-semibold shrink-0">
              {pendingExpenses.length}
            </span>
          )}
          {item.id === 'empresas' && isMaster && visibleCompanies.length > 0 && (
            <span className="ml-auto text-xs bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300 px-2 py-0.5 rounded-full font-semibold shrink-0">
              {visibleCompanies.length}
            </span>
          )}
        </button>
      );
    });

  return (
    <div id="admin-panel" className="min-h-screen flex flex-col lg:flex-row overflow-x-hidden">
      {/* Drawer Menu Mobile (Hamburguer) */}
      <div
        className={`fixed inset-0 z-50 lg:hidden transition-opacity duration-200 ${
          mobileMenuOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden={!mobileMenuOpen}
      >
        <div
          className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm"
          onClick={() => setMobileMenuOpen(false)}
        />
        <aside
          id="mobile-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Menu do sistema"
          className={`relative z-10 h-full w-[82vw] max-w-[300px] bg-white dark:bg-[#13151A] border-r border-slate-200 dark:border-white/10 shadow-2xl flex flex-col transition-transform duration-200 ease-out ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="p-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl gold-gradient flex items-center justify-center font-bold overflow-hidden shrink-0">
                {state.settings.logo ? (
                  <img
                    src={state.settings.logo}
                    alt="Logo"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <i className="fa-solid fa-scissors" />
                )}
              </div>
              <div className="min-w-0">
                <h2 className="font-display font-bold text-sm text-slate-900 dark:text-white truncate">
                  {state.settings.name}
                </h2>
                <span className="text-[11px] brand-text font-medium truncate block">
                  {staffRole === 'proprietario'
                    ? 'Proprietário'
                    : staffRole === 'recepcionista'
                      ? 'Recepção'
                      : 'Barbeiro'}
                  {loggedUserName ? ` · ${loggedUserName}` : ''}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Fechar menu"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-gray-400 dark:hover:text-white dark:hover:bg-white/10 transition cursor-pointer shrink-0"
            >
              <i className="fa-solid fa-xmark text-lg" />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto p-3 flex flex-col gap-1">
            {renderSidebarNavItems(true)}
          </nav>

          <div className="p-3.5 border-t border-slate-200 dark:border-white/10 flex flex-col gap-2 shrink-0">
            {!isCloudConnected && onConnectGoogleCloud && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void onConnectGoogleCloud();
                }}
                className="w-full py-2.5 px-3 rounded-xl brand-pill text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <i className="fa-brands fa-google" /> Sincronizar Nuvem
              </button>
            )}
            {onToggleThemeMode && (
              <button
                type="button"
                onClick={onToggleThemeMode}
                className="w-full py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-gray-200 text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <i
                  className={`fa-solid ${
                    themeMode === 'dark' ? 'fa-sun text-amber-400' : 'fa-moon text-indigo-500'
                  }`}
                />
                {themeMode === 'dark' ? 'Alternar para Modo Claro' : 'Alternar para Modo Escuro'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onSwitchToClientView();
              }}
              className="w-full py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-gray-200 text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <i className="fa-solid fa-eye brand-text" /> Ver Página de Agendamento
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onLogout();
              }}
              className="w-full py-2.5 px-3 rounded-xl bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-500/20 text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <i className="fa-solid fa-right-from-bracket" /> Sair do Painel
            </button>
          </div>
        </aside>
      </div>

      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex w-64 bg-white dark:bg-[#13151A] border-r border-slate-200 dark:border-white/10 flex-col shrink-0">
        <div className="p-5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div
              id="admin-logo-box"
              className="w-10 h-10 rounded-xl gold-gradient flex items-center justify-center font-bold overflow-hidden shrink-0"
            >
              {state.settings.logo ? (
                <img
                  src={state.settings.logo}
                  alt="Logo"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <i className="fa-solid fa-scissors" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="admin-shop-name"
                className="font-display font-bold text-sm text-slate-900 dark:text-white truncate"
              >
                {state.settings.name}
              </h2>
              <span className="text-[11px] brand-text font-medium truncate block">
                {staffRole === 'proprietario'
                  ? 'Proprietário'
                  : staffRole === 'recepcionista'
                    ? 'Recepção'
                    : 'Barbeiro'}
                {loggedUserName ? ` · ${loggedUserName}` : ''}
              </span>
            </div>
          </div>
        </div>

        <nav className="p-3 flex flex-col gap-1 overflow-y-auto">
          {renderSidebarNavItems(false)}
        </nav>

        <div className="mt-auto p-4 border-t border-slate-200 dark:border-white/10 flex flex-col gap-2">
          <button
            type="button"
            onClick={onSwitchToClientView}
            className="w-full py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-gray-200 text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <i className="fa-solid fa-eye brand-text" /> Ver Página de Agendamento
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full py-2 px-3 rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <i className="fa-solid fa-right-from-bracket" /> Sair do Painel
          </button>
        </div>
      </aside>

      {/* Área Principal Admin */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar Admin */}
        <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#13151A]/95 backdrop-blur-md border-b border-slate-200 dark:border-white/10 px-3 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              id="btn-mobile-menu"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-drawer"
              className="lg:hidden w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white flex items-center justify-center shrink-0 transition cursor-pointer"
            >
              <i className="fa-solid fa-bars text-base" />
            </button>
            <div className="min-w-0">
              <h1
                id="admin-page-title"
                className="text-base sm:text-xl font-bold text-slate-900 dark:text-white truncate leading-tight"
              >
                {TAB_TITLES[activeTab]}
              </h1>
              <p
                id="admin-current-date"
                className="text-[11px] sm:text-xs text-slate-500 dark:text-gray-400 capitalize truncate"
              >
                {currentDateFormatted}
              </p>
            </div>
            {isMaster && activeTenantId !== INDIVIDUAL_TENANT_ID && activeCompanyObj && (
              <div className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 dark:bg-indigo-500/15 dark:border-indigo-500/30 text-xs dark:text-indigo-200 shrink-0">
                <i className="fa-solid fa-building text-indigo-600 dark:text-indigo-400" />
                <span>
                  Banco ativo: <strong>{activeCompanyObj.name}</strong>
                </span>
                {onSwitchTenant && (
                  <button
                    type="button"
                    onClick={() => onSwitchTenant(INDIVIDUAL_TENANT_ID)}
                    className="ml-1 text-[11px] font-semibold brand-text hover:underline cursor-pointer"
                  >
                    Voltar ao Master
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {!isCloudConnected && onConnectGoogleCloud && (
              <button
                type="button"
                onClick={() => void onConnectGoogleCloud()}
                className="hidden lg:flex px-3.5 py-2 rounded-xl brand-pill hover:opacity-90 text-xs sm:text-sm font-semibold items-center gap-2 transition cursor-pointer"
              >
                <i className="fa-brands fa-google" />
                <span>Sincronizar Nuvem</span>
              </button>
            )}
            <button
              type="button"
              id="btn-admin-new-booking"
              onClick={() => {
                setEditingAppointment(null);
                setNewBookingDefaultBarberId(
                  agendaBarberFilter !== 'all' ? agendaBarberFilter : undefined
                );
                setNewBookingDefaultDate(agendaDateFilter || todayStr);
                setShowNewBookingModal(true);
              }}
              className="px-3 sm:px-4 py-2 rounded-xl gold-gradient font-bold text-xs sm:text-sm flex items-center gap-1.5 sm:gap-2 shadow-md hover:brightness-110 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <i className="fa-solid fa-plus" />
              <span className="hidden sm:inline">Novo Encaixe</span>
              <span className="sm:hidden">Encaixe</span>
            </button>
            <button
              type="button"
              onClick={onSwitchToClientView}
              className="hidden lg:flex px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 dark:border-transparent dark:text-white text-xs sm:text-sm font-medium items-center gap-2 cursor-pointer"
            >
              <i className="fa-solid fa-calendar-check brand-text" />
              <span>Visão Cliente</span>
            </button>
            {onToggleThemeMode && (
              <button
                type="button"
                id="btn-admin-theme-toggle"
                onClick={onToggleThemeMode}
                title={themeMode === 'dark' ? 'Alternar para Modo Claro' : 'Alternar para Modo Escuro'}
                aria-label={
                  themeMode === 'dark' ? 'Alternar para Modo Claro' : 'Alternar para Modo Escuro'
                }
                className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 dark:border-white/10 dark:text-amber-300 flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <i className={`fa-solid ${themeMode === 'dark' ? 'fa-sun' : 'fa-moon'}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              className="hidden lg:flex px-3.5 py-2 rounded-xl bg-red-50 text-red-600 hover:bg-red-600 hover:text-white border border-red-200 dark:border-transparent dark:bg-red-500/15 dark:hover:bg-red-500 dark:text-red-400 dark:hover:text-white text-xs sm:text-sm font-semibold items-center gap-1.5 transition cursor-pointer"
            >
              <i className="fa-solid fa-right-from-bracket" />
              <span>Sair</span>
            </button>
          </div>
        </header>

        {/* Conteúdo das Abas */}
        <main className="flex-1 p-3 sm:p-6 pb-24 lg:pb-6 max-w-7xl w-full mx-auto space-y-5 sm:space-y-6">
          {isMaster && activeTenantId !== INDIVIDUAL_TENANT_ID && activeCompanyObj && (
            <div className="xl:hidden flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 dark:bg-indigo-500/15 dark:border-indigo-500/30 text-xs dark:text-indigo-200">
              <span className="flex items-center gap-2 min-w-0">
                <i className="fa-solid fa-building text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span className="truncate">
                  Banco ativo: <strong>{activeCompanyObj.name}</strong>
                </span>
              </span>
              {onSwitchTenant && (
                <button
                  type="button"
                  onClick={() => onSwitchTenant(INDIVIDUAL_TENANT_ID)}
                  className="text-[11px] font-semibold brand-text hover:underline cursor-pointer shrink-0"
                >
                  Voltar ao Master
                </button>
              )}
            </div>
          )}
          {/* ABA: DASHBOARD */}
          {activeTab === 'dashboard' && (
            <div id="tab-dashboard" className="admin-tab space-y-6 fade-in">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="card-surface rounded-2xl p-5">
                  <div className="flex items-center justify-between text-slate-500 dark:text-gray-400 text-xs font-semibold uppercase">
                    <span>Agendamentos Hoje</span>
                    <i className="fa-solid fa-calendar-day brand-text text-base" />
                  </div>
                  <p
                    id="kpi-today-count"
                    className="text-3xl font-bold text-slate-900 dark:text-white mt-2 tabular-nums"
                  >
                    {todayAppts.length}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-gray-400 mt-1">
                    Horários marcados para hoje
                  </p>
                </div>

                <div className="card-surface rounded-2xl p-5">
                  <div className="flex items-center justify-between text-slate-500 dark:text-gray-400 text-xs font-semibold uppercase">
                    <span>Faturamento Hoje</span>
                    <i className="fa-solid fa-sack-dollar text-emerald-600 dark:text-emerald-400 text-base" />
                  </div>
                  <p
                    id="kpi-today-rev"
                    className="text-3xl font-bold text-emerald-600 dark:text-emerald-400 mt-2 tabular-nums"
                  >
                    {formatBRL(todayRev)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-gray-400 mt-1">
                    Concluídos + Confirmados
                  </p>
                </div>

                <div className="card-surface rounded-2xl p-5">
                  <div className="flex items-center justify-between gap-2 text-slate-500 dark:text-gray-400 text-xs font-semibold uppercase">
                    <span>Faturamento no Mês</span>
                    <input
                      type="month"
                      id="kpi-month-picker"
                      aria-label="Selecionar mês do faturamento"
                      value={activeDashboardMonth}
                      onChange={(e) => setDashboardMonth(e.target.value || currentMonthStr)}
                      className="app-inset rounded-lg px-2 py-0.5 text-[11px] font-medium brand-text normal-case brand-focus"
                    />
                  </div>
                  <p
                    id="kpi-month-rev"
                    className="text-3xl font-bold text-emerald-600 dark:text-emerald-400 mt-2 tabular-nums"
                  >
                    {formatBRL(monthRevenue)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-gray-400 mt-1">
                    {monthCompletedAppts.length} atendimento(s) concluído(s)
                    {monthManualIncomes.length > 0
                      ? ` · ${monthManualIncomes.length} entrada(s)`
                      : ''}
                  </p>
                </div>

                <div className="card-surface rounded-2xl p-5">
                  <div className="flex items-center justify-between text-slate-500 dark:text-gray-400 text-xs font-semibold uppercase">
                    <span>Atendimentos Concluídos</span>
                    <i className="fa-solid fa-circle-check text-sky-600 dark:text-sky-400 text-base" />
                  </div>
                  <p
                    id="kpi-completed-count"
                    className="text-3xl font-bold text-slate-900 dark:text-white mt-2 tabular-nums"
                  >
                    {completedAll}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-gray-400 mt-1">
                    Total histórico finalizado
                  </p>
                </div>

                <div className="card-surface rounded-2xl p-5">
                  <div className="flex items-center justify-between text-slate-500 dark:text-gray-400 text-xs font-semibold uppercase">
                    <span>Ticket Médio</span>
                    <i className="fa-solid fa-receipt brand-text text-base" />
                  </div>
                  <p id="kpi-avg-ticket" className="text-3xl font-bold brand-text mt-2 tabular-nums">
                    {formatBRL(averageTicket)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-gray-400 mt-1 tabular-nums">
                    {completedAll > 0
                      ? `${formatBRL(overallRevenue)} ÷ ${completedAll} atendimento(s)`
                      : 'Sem atendimentos concluídos'}
                  </p>
                </div>

                <div className="card-surface rounded-2xl p-5">
                  <div className="flex items-center justify-between text-slate-500 dark:text-gray-400 text-xs font-semibold uppercase">
                    <span>Base de Clientes</span>
                    <i className="fa-solid fa-users text-purple-600 dark:text-purple-400 text-base" />
                  </div>
                  <p
                    id="kpi-clients-count"
                    className="text-3xl font-bold text-slate-900 dark:text-white mt-2 tabular-nums"
                  >
                    {state.clients.length}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-gray-400 mt-1">
                    Clientes cadastrados
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 card-surface rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-bold text-slate-900 dark:text-white">Agenda de Hoje</h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('agenda')}
                      className="text-xs brand-text hover:underline cursor-pointer"
                    >
                      Ver agenda completa
                    </button>
                  </div>
                  <div id="dashboard-today-list" className="space-y-3">
                    {todayAppts.length === 0 ? (
                      <p className="text-sm text-slate-500 dark:text-gray-400 py-4">
                        Nenhum agendamento ativo para hoje.
                      </p>
                    ) : (
                      todayAppts.map((a) => renderAppointmentCard(a))
                    )}
                  </div>
                </div>

                <div className="card-surface rounded-2xl p-5">
                  <h3 className="font-bold text-slate-900 dark:text-white mb-4">Status da Equipe</h3>
                  <div id="dashboard-team-list" className="space-y-3">
                    {state.barbers.map((b) => (
                      <div
                        key={b.id}
                        className="flex items-center justify-between p-3 rounded-xl app-inset"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg gold-gradient font-bold flex items-center justify-center text-sm">
                            {b.name.charAt(0)}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                              {b.name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-gray-400">
                              Comissão: {b.commission}%
                            </p>
                          </div>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                            b.active
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                              : 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400'
                          }`}
                        >
                          {b.active ? 'Ativo' : 'Folga'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ABA: MEU DIA OPERACIONAL */}
          {activeTab === 'meu-dia' && (() => {
            const activeBarberObj =
              state.barbers.find((b) => b.id === meuDiaBarberId) || state.barbers[0];
            const targetBarberId = activeBarberObj?.id || '';
            const dayAppts = state.appointments
              .filter((a) => a.barberId === targetBarberId && a.date === meuDiaDate)
              .sort((a, b) => a.time.localeCompare(b.time));
            const dayAbsences = state.absences.filter(
              (abs) =>
                (abs.barberId === 'all' || abs.barberId === targetBarberId) &&
                meuDiaDate >= abs.startDate &&
                meuDiaDate <= abs.endDate
            );
            const activeQueue = dayAppts.filter(
              (a) =>
                a.status === 'Aguardando' ||
                a.status === 'Confirmado' ||
                a.status === 'Cliente Chegou' ||
                a.status === 'Em Atendimento'
            );
            const doneToday = dayAppts.filter((a) => a.status === 'Concluído');
            const totalProduced = doneToday.reduce((s, a) => s + getAppointmentRevenue(a), 0);
            const totalMyComm = doneToday.reduce(
              (s, a) => s + getAppointmentCommission(a, barberMap),
              0
            );

            return (
              <div id="tab-meu-dia" className="admin-tab space-y-5 fade-in">
                <div className="card-surface rounded-2xl p-4 flex flex-wrap items-end justify-between gap-4">
                  <div className="flex flex-wrap items-end gap-3">
                    <div>
                      <label
                        htmlFor="meudia-barber"
                        className="block text-[11px] text-slate-500 dark:text-gray-400 mb-1"
                      >
                        Profissional
                      </label>
                      <select
                        id="meudia-barber"
                        value={targetBarberId}
                        disabled={isBarberRole && Boolean(loggedBarberId)}
                        onChange={(e) => setMeuDiaBarberId(e.target.value)}
                        className="app-inset rounded-xl px-3.5 py-2 text-sm text-slate-900 dark:text-white disabled:opacity-75 brand-focus"
                      >
                        {state.barbers.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="meudia-date"
                        className="block text-[11px] text-slate-500 dark:text-gray-400 mb-1"
                      >
                        Data de Atendimento
                      </label>
                      <input
                        id="meudia-date"
                        type="date"
                        value={meuDiaDate}
                        onChange={(e) => setMeuDiaDate(e.target.value || todayStr)}
                        className="app-inset rounded-xl px-3.5 py-2 text-sm text-slate-900 dark:text-white brand-focus"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setMeuDiaDate(todayStr)}
                      className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 dark:border-transparent dark:bg-white/10 dark:hover:bg-white/15 text-xs font-semibold dark:text-white cursor-pointer"
                    >
                      Hoje
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingAppointment(null);
                      setNewBookingDefaultBarberId(targetBarberId);
                      setNewBookingDefaultDate(meuDiaDate);
                      setShowNewBookingModal(true);
                    }}
                    className="px-4 py-2 rounded-xl gold-gradient font-bold text-xs sm:text-sm flex items-center gap-2 cursor-pointer"
                  >
                    <i className="fa-solid fa-plus" /> Encaixe neste Dia
                  </button>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="card-surface rounded-2xl p-4">
                    <span className="text-[11px] uppercase text-slate-500 dark:text-gray-400 font-semibold">
                      Fila Ativa
                    </span>
                    <p className="text-2xl font-bold brand-text mt-1 tabular-nums">
                      {activeQueue.length}
                    </p>
                  </div>
                  <div className="card-surface rounded-2xl p-4">
                    <span className="text-[11px] uppercase text-slate-500 dark:text-gray-400 font-semibold">
                      Concluídos
                    </span>
                    <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                      {doneToday.length}
                    </p>
                  </div>
                  <div className="card-surface rounded-2xl p-4">
                    <span className="text-[11px] uppercase text-slate-500 dark:text-gray-400 font-semibold">
                      Produção Recebida
                    </span>
                    <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                      {formatBRL(totalProduced)}
                    </p>
                  </div>
                  <div className="card-surface rounded-2xl p-4">
                    <span className="text-[11px] uppercase text-slate-500 dark:text-gray-400 font-semibold">
                      Minha Comissão
                    </span>
                    <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                      {formatBRL(totalMyComm)}
                    </p>
                  </div>
                </div>

                {dayAbsences.length > 0 && (
                  <div className="rounded-2xl p-4 bg-red-50 border border-red-200 dark:bg-red-950/35 dark:border-red-500/40 space-y-1">
                    <p className="text-xs font-bold text-red-700 dark:text-red-300 uppercase">
                      <i className="fa-solid fa-ban mr-1.5" /> Bloqueios / Ausências nesta data:
                    </p>
                    {dayAbsences.map((abs) => (
                      <p key={abs.id} className="text-xs text-red-700 dark:text-red-200">
                        <strong>{abs.absenceType || 'Folga'}</strong> ·{' '}
                        {abs.periodType === 'Dia Inteiro'
                          ? 'Dia Inteiro'
                          : `${abs.startTime} às ${abs.endTime}`}{' '}
                        — {abs.reason}
                      </p>
                    ))}
                  </div>
                )}

                <div className="card-surface rounded-2xl p-5 space-y-3">
                  <h3 className="font-bold text-slate-900 dark:text-white flex items-center justify-between">
                    <span>
                      Atendimentos de {activeBarberObj?.name || 'Profissional'} em{' '}
                      {meuDiaDate.split('-').reverse().join('/')}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-gray-400 tabular-nums">
                      {dayAppts.length} registro(s)
                    </span>
                  </h3>

                  {dayAppts.length === 0 ? (
                    <div className="py-10 text-center text-sm text-slate-500 dark:text-gray-400">
                      Nenhum atendimento agendado para esta data.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {dayAppts.map((a) => renderAppointmentCard(a))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* ABA: AGENDA */}
          {activeTab === 'agenda' && (
            <div id="tab-agenda" className="admin-tab space-y-5 fade-in">
              <div className="card-surface rounded-2xl p-4 flex flex-col lg:flex-row lg:flex-wrap lg:items-end justify-between gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-end gap-3 w-full lg:w-auto">
                  <div className="w-full sm:w-auto">
                    <label
                      htmlFor="agenda-filter-date"
                      className="block text-[11px] text-slate-500 dark:text-gray-400 mb-1"
                    >
                      Data
                    </label>
                    <input
                      type="date"
                      id="agenda-filter-date"
                      value={agendaDateFilter}
                      onChange={(e) => setAgendaDateFilter(e.target.value)}
                      className="w-full sm:w-auto app-inset rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-white brand-focus"
                    />
                  </div>
                  <div className="w-full sm:w-auto">
                    <label
                      htmlFor="agenda-filter-barber"
                      className="block text-[11px] text-slate-500 dark:text-gray-400 mb-1"
                    >
                      Profissional
                    </label>
                    <select
                      id="agenda-filter-barber"
                      value={agendaBarberFilter}
                      onChange={(e) => setAgendaBarberFilter(e.target.value)}
                      className="w-full sm:w-auto app-inset rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-white brand-focus"
                    >
                      <option value="all">Todos os Profissionais</option>
                      {state.barbers.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="w-full sm:w-auto">
                    <label
                      htmlFor="agenda-filter-status"
                      className="block text-[11px] text-slate-500 dark:text-gray-400 mb-1"
                    >
                      Status
                    </label>
                    <select
                      id="agenda-filter-status"
                      value={agendaStatusFilter}
                      onChange={(e) => setAgendaStatusFilter(e.target.value)}
                      className="w-full sm:w-auto app-inset rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-white brand-focus"
                    >
                      <option value="all">Todos</option>
                      <option value="Aguardando">Não Confirmado (Aguardando)</option>
                      <option value="Confirmado">Confirmado</option>
                      <option value="Cliente Chegou">Cliente Chegou</option>
                      <option value="Em Atendimento">Em Atendimento</option>
                      <option value="Concluído">Concluído</option>
                      <option value="Faltou">Faltou</option>
                      <option value="Cancelado">Cancelado</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAgendaDateFilter(todayStr)}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      agendaDateFilter === todayStr
                        ? 'brand-pill'
                        : 'app-inset text-slate-700 dark:text-gray-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Hoje
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAgendaDateFilter('');
                      setAgendaBarberFilter('all');
                      setAgendaStatusFilter('all');
                    }}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      agendaDateFilter === '' &&
                      agendaBarberFilter === 'all' &&
                      agendaStatusFilter === 'all'
                        ? 'brand-pill'
                        : 'app-inset text-slate-700 dark:text-gray-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Todos os Dias
                  </button>

                  <div className="flex items-center p-1 rounded-xl app-inset">
                    <button
                      type="button"
                      onClick={() => setAgendaViewMode('kanban')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                        agendaViewMode === 'kanban'
                          ? 'gold-gradient'
                          : 'text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <i className="fa-solid fa-columns mr-1" /> Diária
                    </button>
                    <button
                      type="button"
                      onClick={() => setAgendaViewMode('weekly')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                        agendaViewMode === 'weekly'
                          ? 'gold-gradient'
                          : 'text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <i className="fa-solid fa-calendar-week mr-1" /> Semanal
                    </button>
                    <button
                      type="button"
                      onClick={() => setAgendaViewMode('list')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                        agendaViewMode === 'list'
                          ? 'gold-gradient'
                          : 'text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <i className="fa-solid fa-list mr-1" /> Lista
                    </button>
                  </div>
                </div>
              </div>

              {agendaViewMode === 'kanban' ? (
                (() => {
                  const visibleBarbers = state.barbers.filter((b) => {
                    if (agendaBarberFilter !== 'all') return b.id === agendaBarberFilter;
                    if (b.active) return true;
                    return filteredAgenda.some((a) => a.barberId === b.id);
                  });

                  if (visibleBarbers.length === 0) {
                    return (
                      <div className="card-surface rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-gray-400">
                        Nenhum profissional cadastrado para exibir na agenda.
                      </div>
                    );
                  }

                  const gridLayoutClass =
                    visibleBarbers.length === 1
                      ? 'grid grid-cols-1 max-w-lg gap-4'
                      : visibleBarbers.length === 2
                        ? 'grid grid-cols-1 md:grid-cols-2 gap-4 items-start'
                        : visibleBarbers.length === 3
                          ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start'
                          : 'flex gap-4 overflow-x-auto pb-3 items-start';

                  return (
                    <div id="admin-agenda-kanban" className={gridLayoutClass}>
                      {visibleBarbers.map((barber) => {
                        const barberAppts = filteredAgenda.filter((a) => a.barberId === barber.id);
                        const upcomingAppts = barberAppts.filter(
                          (a) =>
                            a.status === 'Aguardando' ||
                            a.status === 'Confirmado' ||
                            a.status === 'Cliente Chegou' ||
                            a.status === 'Em Atendimento'
                        );
                        const finishedAppts = barberAppts.filter(
                          (a) =>
                            a.status === 'Concluído' ||
                            a.status === 'Cancelado' ||
                            a.status === 'Faltou'
                        );

                        const relevantAbsences = state.absences.filter((abs) => {
                          if (abs.barberId !== 'all' && abs.barberId !== barber.id) return false;
                          if (agendaDateFilter) {
                            return (
                              agendaDateFilter >= abs.startDate && agendaDateFilter <= abs.endDate
                            );
                          }
                          return abs.endDate >= todayStr;
                        });

                        type KanbanEntry =
                          | {
                              kind: 'appt';
                              sortKey: string;
                              appt: AppointmentItem;
                            }
                          | {
                              kind: 'absence';
                              sortKey: string;
                              absence: BarberAbsenceItem;
                            };

                        const activeTimeline: KanbanEntry[] = [
                          ...upcomingAppts.map((appt) => ({
                            kind: 'appt' as const,
                            sortKey: `${appt.date}_${appt.time}_1`,
                            appt,
                          })),
                          ...relevantAbsences.map((absence) => ({
                            kind: 'absence' as const,
                            sortKey: `${agendaDateFilter || absence.startDate}_${absence.startTime}_0`,
                            absence,
                          })),
                        ].sort((a, b) => a.sortKey.localeCompare(b.sortKey));

                        const colWidthClass =
                          visibleBarbers.length > 3
                            ? 'min-w-[270px] w-[84vw] sm:w-[320px] shrink-0'
                            : 'w-full';

                        return (
                          <div
                            key={barber.id}
                            className={`card-surface rounded-2xl p-4 space-y-3 ${colWidthClass}`}
                          >
                            {/* Cabeçalho da Coluna do Profissional */}
                            <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
                              <div className="min-w-0">
                                <h3 className="font-bold text-slate-900 dark:text-white text-base truncate">
                                  {barber.name}
                                </h3>
                                <p className="text-xs text-slate-500 dark:text-gray-400 tabular-nums">
                                  {upcomingAppts.length}{' '}
                                  {upcomingAppts.length === 1 ? 'próximo' : 'próximos'}
                                  {!barber.active && ' · Em folga'}
                                  {relevantAbsences.length > 0 &&
                                    ` · ${relevantAbsences.length} ausência(s)`}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingAppointment(null);
                                  setNewBookingDefaultBarberId(barber.id);
                                  setNewBookingDefaultDate(agendaDateFilter || todayStr);
                                  setShowNewBookingModal(true);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-white/10 dark:hover:bg-white/20 dark:text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
                              >
                                <i className="fa-solid fa-plus mr-1 brand-text" /> Encaixe
                              </button>
                            </div>

                            {/* Cards em sequência cronológica (de cima para baixo = próximos) */}
                            <div className="space-y-2.5">
                              {activeTimeline.length === 0 && finishedAppts.length === 0 ? (
                                <div className="py-8 px-3 rounded-xl border border-dashed border-slate-300 dark:border-white/10 text-center space-y-2">
                                  <p className="text-xs text-slate-500 dark:text-gray-400">
                                    Nenhum cliente na fila{' '}
                                    {agendaDateFilter
                                      ? `em ${agendaDateFilter.split('-').reverse().join('/')}`
                                      : 'para os filtros atuais'}
                                    .
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setNewBookingDefaultBarberId(barber.id);
                                      setNewBookingDefaultDate(agendaDateFilter || todayStr);
                                      setShowNewBookingModal(true);
                                    }}
                                    className="text-xs brand-text hover:underline font-medium cursor-pointer"
                                  >
                                    + Agendar horário
                                  </button>
                                </div>
                              ) : (
                                activeTimeline.map((entry) => {
                                  if (entry.kind === 'absence') {
                                    const abs = entry.absence;
                                    const startBr = abs.startDate.split('-').reverse().join('/');
                                    const endBr = abs.endDate.split('-').reverse().join('/');
                                    const absDateLabel =
                                      abs.startDate === abs.endDate
                                        ? startBr
                                        : `${startBr} a ${endBr}`;
                                    const absTimeLabel =
                                      abs.periodType === 'Dia Inteiro'
                                        ? 'Dia inteiro (Bloqueado)'
                                        : `${abs.startTime} às ${abs.endTime}`;

                                    return (
                                      <div
                                        key={`abs_${abs.id}`}
                                        aria-disabled="true"
                                        className="rounded-xl p-3.5 bg-red-50 border border-dashed border-red-300 dark:bg-red-950/35 dark:border-red-500/50 space-y-1.5 select-none cursor-not-allowed"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="font-mono tabular-nums font-bold text-sm text-red-700 dark:text-red-300">
                                            {absTimeLabel}
                                          </span>
                                          <span className="text-[11px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
                                            <i className="fa-solid fa-ban mr-1" /> Ausente
                                          </span>
                                        </div>
                                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                          {abs.reason || 'Indisponível'}
                                        </p>
                                        <p className="text-[11px] text-red-600 dark:text-red-300/80">
                                          {!agendaDateFilter && `${absDateLabel} · `}
                                          Horário bloqueado — não permite preenchimento
                                        </p>
                                      </div>
                                    );
                                  }

                                  const a = entry.appt;
                                  const isUnconfirmed = a.status === 'Aguardando';
                                  const isArrived = a.status === 'Cliente Chegou';
                                  const isInProgress = a.status === 'Em Atendimento';
                                  const dateShort = a.date.split('-').reverse().slice(0, 2).join('/');

                                  return (
                                    <div
                                      key={a.id}
                                      className={`rounded-xl p-3.5 border transition space-y-2.5 ${
                                        isUnconfirmed
                                          ? 'bg-amber-50 border-amber-300 dark:bg-amber-500/15 dark:border-amber-400/75'
                                          : isArrived
                                            ? 'bg-violet-50 border-violet-300 dark:bg-violet-500/15 dark:border-violet-400/60'
                                            : isInProgress
                                              ? 'bg-sky-50 border-sky-300 dark:bg-sky-500/10 dark:border-sky-400/50'
                                              : 'app-inset'
                                      }`}
                                    >
                                      {/* Horário previsto de chegada + situação */}
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-baseline gap-2">
                                          <span className="font-mono tabular-nums font-bold text-base brand-text">
                                            {a.time}
                                          </span>
                                          {!agendaDateFilter && (
                                            <span className="text-[11px] text-slate-500 dark:text-gray-400 tabular-nums">
                                              {dateShort}
                                            </span>
                                          )}
                                        </div>
                                        <span
                                          className={`text-[11px] font-semibold ${
                                            isUnconfirmed
                                              ? 'text-amber-700 dark:text-amber-300'
                                              : isArrived
                                                ? 'text-violet-700 dark:text-violet-300'
                                                : isInProgress
                                                  ? 'text-sky-700 dark:text-sky-300'
                                                  : 'text-sky-600 dark:text-sky-400'
                                          }`}
                                        >
                                          {isUnconfirmed ? 'Não confirmado' : a.status}
                                        </span>
                                      </div>

                                      {/* Nome do cliente + Tipo de corte */}
                                      <div>
                                        <h4 className="font-bold text-slate-900 dark:text-white text-sm leading-snug">
                                          {a.clientName}
                                        </h4>
                                        <p className="text-xs text-slate-600 dark:text-gray-300 mt-0.5">
                                          {a.serviceName}
                                        </p>
                                      </div>

                                      {/* Ações rápidas operacionais */}
                                      <div className="flex items-center gap-1.5 pt-2 border-t border-slate-200 dark:border-white/10">
                                        <button
                                          type="button"
                                          onClick={() => setCompletingAppointment(a)}
                                          title="Finalizar venda e receber pagamento"
                                          className="flex-1 py-1.5 px-2.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white dark:bg-emerald-500/15 dark:hover:bg-emerald-500 dark:text-emerald-400 dark:hover:text-black text-xs font-semibold transition cursor-pointer whitespace-nowrap"
                                        >
                                          <i className="fa-solid fa-check mr-1" /> Concluir
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => onUpdateApptStatus(a.id, 'Cancelado')}
                                          title="Cancelar ou marcar que não compareceu"
                                          className="py-1.5 px-2.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-600 hover:text-white dark:bg-red-500/15 dark:hover:bg-red-500 dark:text-red-400 dark:hover:text-white text-xs font-semibold transition cursor-pointer"
                                        >
                                          <i className="fa-solid fa-xmark" />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })
                              )}

                              {finishedAppts.length > 0 && (
                                <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-2">
                                  <p className="text-[11px] text-slate-500 dark:text-gray-400 font-medium">
                                    Finalizados / Cancelados ({finishedAppts.length})
                                  </p>
                                  {finishedAppts.map((a) => {
                                    const isDone = a.status === 'Concluído';
                                    const dateShort = a.date.split('-').reverse().slice(0, 2).join('/');
                                    return (
                                      <div
                                        key={a.id}
                                        className={`rounded-xl p-3 border space-y-1.5 ${
                                          isDone
                                            ? 'bg-emerald-50 border-emerald-200 dark:bg-emerald-500/5 dark:border-emerald-500/20 opacity-90'
                                            : 'bg-red-50 border-red-200 dark:bg-red-500/5 dark:border-red-500/20 opacity-75'
                                        }`}
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="font-mono tabular-nums font-bold text-xs text-slate-700 dark:text-gray-300">
                                            {a.time}
                                            {!agendaDateFilter ? ` · ${dateShort}` : ''}
                                          </span>
                                          <span
                                            className={`text-[11px] font-semibold ${
                                              isDone
                                                ? 'text-emerald-700 dark:text-emerald-400'
                                                : 'text-red-600 dark:text-red-400'
                                            }`}
                                          >
                                            {a.status}
                                          </span>
                                        </div>
                                        <div>
                                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                            {a.clientName}
                                          </p>
                                          <p className="text-[11px] text-slate-500 dark:text-gray-400 truncate">
                                            {a.serviceName}
                                          </p>
                                        </div>
                                        {isDone && (
                                          <div className="pt-1 flex justify-end">
                                            <button
                                              type="button"
                                              onClick={() => onRevertAppointment(a.id)}
                                              className="text-[11px] brand-text hover:underline font-medium cursor-pointer"
                                            >
                                              <i className="fa-solid fa-rotate-left mr-1" /> Estornar
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()
              ) : agendaViewMode === 'weekly' ? (
                (() => {
                  const weekDates = buildWeekDates(weeklyAnchorDate);
                  const weekStartBr = weekDates[0].split('-').reverse().slice(0, 2).join('/');
                  const weekEndBr = weekDates[6].split('-').reverse().slice(0, 2).join('/');
                  const weekdayShort = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

                  return (
                    <div id="admin-agenda-weekly" className="space-y-4">
                      <div className="card-surface rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setWeeklyAnchorDate(shiftDateStr(weeklyAnchorDate, -7))}
                            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 text-xs dark:text-white cursor-pointer"
                          >
                            <i className="fa-solid fa-chevron-left mr-1" /> Semana Anterior
                          </button>
                          <button
                            type="button"
                            onClick={() => setWeeklyAnchorDate(todayStr)}
                            className="px-3 py-1.5 rounded-lg brand-pill text-xs font-semibold cursor-pointer"
                          >
                            Semana Atual
                          </button>
                          <button
                            type="button"
                            onClick={() => setWeeklyAnchorDate(shiftDateStr(weeklyAnchorDate, 7))}
                            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 text-xs dark:text-white cursor-pointer"
                          >
                            Próxima Semana <i className="fa-solid fa-chevron-right ml-1" />
                          </button>
                        </div>
                        <span className="text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                          {weekStartBr} a {weekEndBr}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
                        {weekDates.map((dStr) => {
                          const [yy, mm, dd] = dStr.split('-').map(Number);
                          const dow = new Date(yy, (mm || 1) - 1, dd || 1).getDay();
                          const isTodayCell = dStr === todayStr;
                          const dayItems = state.appointments
                            .filter((a) => {
                              if (a.date !== dStr) return false;
                              if (agendaBarberFilter !== 'all' && a.barberId !== agendaBarberFilter) {
                                return false;
                              }
                              if (agendaStatusFilter !== 'all' && a.status !== agendaStatusFilter) {
                                return false;
                              }
                              return true;
                            })
                            .sort((a, b) => a.time.localeCompare(b.time));

                          const dayAbsences = state.absences.filter((abs) => {
                            if (dStr < abs.startDate || dStr > abs.endDate) return false;
                            if (agendaBarberFilter !== 'all' && abs.barberId !== 'all') {
                              return abs.barberId === agendaBarberFilter;
                            }
                            return true;
                          });

                          return (
                            <div
                              key={dStr}
                              className={`card-surface rounded-2xl p-3 flex flex-col gap-2.5 min-h-[220px] ${
                                isTodayCell ? 'brand-border' : ''
                              }`}
                            >
                              <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-2">
                                <div>
                                  <p
                                    className={`text-xs font-bold ${
                                      isTodayCell ? 'brand-text' : 'text-slate-900 dark:text-white'
                                    }`}
                                  >
                                    {weekdayShort[dow]} · {String(dd).padStart(2, '0')}/
                                    {String(mm).padStart(2, '0')}
                                  </p>
                                  <p className="text-[10px] text-slate-500 dark:text-gray-400 tabular-nums">
                                    {dayItems.length} horário(s)
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingAppointment(null);
                                    setNewBookingDefaultBarberId(
                                      agendaBarberFilter !== 'all' ? agendaBarberFilter : undefined
                                    );
                                    setNewBookingDefaultDate(dStr);
                                    setShowNewBookingModal(true);
                                  }}
                                  title="Novo agendamento neste dia"
                                  className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/20 dark:text-white text-xs flex items-center justify-center transition cursor-pointer"
                                >
                                  <i className="fa-solid fa-plus" />
                                </button>
                              </div>

                              {dayAbsences.map((abs) => (
                                <div
                                  key={`wk_abs_${abs.id}`}
                                  className="px-2 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 dark:bg-red-950/40 dark:border-red-500/40 text-[10px] dark:text-red-300"
                                >
                                  <strong>{abs.absenceType || 'Folga'}:</strong>{' '}
                                  {abs.barberId === 'all' ? 'Todos' : abs.barberName}
                                </div>
                              ))}

                              <div className="space-y-1.5 flex-1">
                                {dayItems.length === 0 ? (
                                  <p className="text-[11px] text-slate-400 dark:text-gray-500 italic py-4 text-center">
                                    Livre
                                  </p>
                                ) : (
                                  dayItems.map((a) => (
                                    <button
                                      key={a.id}
                                      type="button"
                                      onClick={() => {
                                        setEditingAppointment(a);
                                        setShowNewBookingModal(true);
                                      }}
                                      className={`w-full text-left p-2 rounded-lg border text-[11px] transition cursor-pointer ${
                                        a.status === 'Concluído'
                                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-200'
                                          : a.status === 'Cancelado' || a.status === 'Faltou'
                                            ? 'bg-red-50 border-red-200 text-slate-500 dark:bg-red-500/10 dark:border-red-500/20 dark:text-gray-400 opacity-70'
                                            : a.status === 'Cliente Chegou'
                                              ? 'bg-indigo-50 border-indigo-300 text-slate-900 dark:bg-indigo-500/15 dark:border-indigo-400/50 dark:text-white'
                                              : 'app-inset text-slate-800 dark:text-gray-200 hover:brand-border'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-1">
                                        <span className="font-mono font-bold brand-text tabular-nums">
                                          {a.time}
                                        </span>
                                        <span className="text-[10px] text-slate-500 dark:text-gray-400 truncate">
                                          {a.barberName.split(' ')[0]}
                                        </span>
                                      </div>
                                      <p className="font-semibold text-slate-900 dark:text-white truncate">
                                        {a.clientName}
                                      </p>
                                      <p className="text-[10px] text-slate-500 dark:text-gray-400 truncate">
                                        {a.serviceName} · {a.status}
                                      </p>
                                    </button>
                                  ))
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div id="admin-agenda-list" className="space-y-3">
                  {filteredAgenda.length > 0 ? (
                    filteredAgenda.map((a) => renderAppointmentCard(a))
                  ) : (
                    <div className="card-surface rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-gray-400">
                      Nenhum agendamento encontrado para os filtros selecionados.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ABA: SERVIÇOS */}
          {activeTab === 'servicos' && (
            <div id="tab-servicos" className="admin-tab space-y-5 fade-in">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-500 dark:text-gray-400">
                  Gerencie os cortes, combos e valores exibidos aos clientes.
                </p>
                <button
                  type="button"
                  id="btn-tour-new-service"
                  onClick={() => {
                    setEditingService(null);
                    setServiceModalOpen(true);
                  }}
                  className="px-4 py-2 rounded-xl gold-gradient font-bold text-sm flex items-center gap-2 cursor-pointer"
                >
                  <i className="fa-solid fa-plus" /> Novo Serviço
                </button>
              </div>
              <div
                id="admin-services-grid"
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
              >
                {state.services.map((s) => (
                  <div
                    key={s.id}
                    className="card-surface rounded-2xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="font-bold text-slate-900 dark:text-white">{s.name}</h4>
                        <span className="brand-text font-bold text-sm">{formatBRL(s.price)}</span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-gray-400 mt-1">
                        {s.desc || ''}
                      </p>
                      <span className="inline-block mt-2 text-[11px] text-slate-500 dark:text-gray-400">
                        <i className="fa-regular fa-clock mr-1" /> {s.duration} minutos
                      </span>
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingService(s);
                          setServiceModalOpen(true);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 text-xs dark:text-white cursor-pointer"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteService(s.id)}
                        className="px-3 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-600 hover:text-white dark:bg-red-500/15 dark:hover:bg-red-500 text-xs dark:text-red-400 dark:hover:text-white cursor-pointer"
                      >
                        Excluir
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ABA: BARBEIROS / EQUIPE */}
          {activeTab === 'equipe' && (
            <div id="tab-equipe" className="admin-tab space-y-6 fade-in">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-500 dark:text-gray-400">
                  Cadastre profissionais, configure jornadas/intervalos individuais e gerencie acessos da equipe.
                </p>
                <button
                  type="button"
                  id="btn-tour-new-barber"
                  onClick={() => {
                    setEditingBarber(null);
                    setBarberModalOpen(true);
                  }}
                  className="px-4 py-2 rounded-xl gold-gradient font-bold text-sm flex items-center gap-2 cursor-pointer"
                >
                  <i className="fa-solid fa-user-plus" /> Novo Barbeiro
                </button>
              </div>
              <div
                id="admin-barbers-grid"
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
              >
                {state.barbers.map((b) => {
                  const effectiveHours = getEffectiveBarberHours(b, state.settings.hours);
                  const openDaysCount = effectiveHours.filter((d) => d.open).length;
                  return (
                    <div
                      key={b.id}
                      className="card-surface rounded-2xl p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="flex items-start gap-3.5">
                        <div className="w-12 h-12 rounded-xl gold-gradient font-bold text-lg flex items-center justify-center shrink-0">
                          {b.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <h4 className="font-bold text-slate-900 dark:text-white truncate">
                            {b.name}
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-gray-400 truncate">
                            {b.role}
                          </p>
                          <p className="text-xs brand-text font-semibold mt-1 tabular-nums">
                            Comissão: {b.commission}% · {openDaysCount} dia(s)/semana
                          </p>
                          {(b.phone || b.email) && (
                            <p className="text-[11px] text-slate-500 dark:text-gray-400 truncate mt-0.5">
                              {[b.phone, b.email].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
                        <button
                          type="button"
                          onClick={() => onToggleBarberActive(b.id)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                            b.active
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                              : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-gray-400'
                          }`}
                        >
                          {b.active ? 'Ativo' : 'Em Folga'}
                        </button>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setScheduleBarber(b)}
                            className="px-2.5 py-1.5 rounded-lg brand-pill text-xs font-semibold transition cursor-pointer"
                          >
                            <i className="fa-solid fa-clock mr-1" /> Jornada
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBarber(b);
                              setBarberModalOpen(true);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 text-xs dark:text-white cursor-pointer"
                          >
                            <i className="fa-solid fa-pen" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setBarberToDelete(b)}
                            className="px-2.5 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-600 hover:text-white dark:bg-red-500/15 dark:hover:bg-red-500 text-xs dark:text-red-400 dark:hover:text-white transition cursor-pointer"
                          >
                            <i className="fa-solid fa-trash" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ABA: AUSÊNCIAS */}
          {activeTab === 'ausencias' && (
            <div id="tab-ausencias" className="admin-tab space-y-5 fade-in">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-500 dark:text-gray-400">
                  Cadastre viagens, folgas ou períodos indisponíveis. Os horários bloqueados somem
                  automaticamente da agenda online dos clientes.
                </p>
                <button
                  type="button"
                  id="btn-tour-new-absence"
                  onClick={() => {
                    setEditingAbsence(null);
                    setAbsenceModalOpen(true);
                  }}
                  className="px-4 py-2 rounded-xl gold-gradient font-bold text-sm flex items-center gap-2 cursor-pointer"
                >
                  <i className="fa-solid fa-plus" /> Cadastrar Ausência
                </button>
              </div>

              <div className="card-surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-gray-400 mb-1">
                      Filtrar Profissional
                    </label>
                    <select
                      value={absenceBarberFilter}
                      onChange={(e) => setAbsenceBarberFilter(e.target.value)}
                      className="app-inset rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-white brand-focus"
                    >
                      <option value="all">Todos</option>
                      <option value="team">Somente Equipe Geral</option>
                      {state.barbers.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-gray-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hidePastAbsences}
                    onChange={(e) => setHidePastAbsences(e.target.checked)}
                    className="accent-[var(--brand-primary)]"
                  />
                  Ocultar ausências já encerradas
                </label>
              </div>

              <div className="space-y-3">
                {(() => {
                  const filtered = state.absences
                    .filter((abs) => {
                      if (hidePastAbsences && abs.endDate < todayStr) return false;
                      if (absenceBarberFilter === 'team') return abs.barberId === 'all';
                      if (absenceBarberFilter !== 'all') {
                        return abs.barberId === absenceBarberFilter || abs.barberId === 'all';
                      }
                      return true;
                    })
                    .sort((a, b) => a.startDate.localeCompare(b.startDate));

                  if (filtered.length === 0) {
                    return (
                      <div className="card-surface rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-gray-400">
                        Nenhuma ausência cadastrada. Clique em &quot;Cadastrar Ausência&quot; para
                        bloquear datas ou horários.
                      </div>
                    );
                  }

                  return filtered.map((abs) => {
                    const isPast = abs.endDate < todayStr;
                    const isCurrent = abs.startDate <= todayStr && abs.endDate >= todayStr;
                    const startBr = abs.startDate.split('-').reverse().join('/');
                    const endBr = abs.endDate.split('-').reverse().join('/');
                    const dateDisplay =
                      abs.startDate === abs.endDate ? startBr : `${startBr} até ${endBr}`;
                    const timeLabel =
                      abs.periodType === 'Horário Personalizado'
                        ? `${abs.startTime} às ${abs.endTime}`
                        : `${abs.periodType} (${abs.startTime}–${abs.endTime})`;
                    const resolvedBarberName =
                      abs.barberId === 'all'
                        ? 'Todos os Barbeiros'
                        : state.barbers.find((b) => b.id === abs.barberId)?.name || abs.barberName;

                    return (
                      <div
                        key={abs.id}
                        className="card-surface rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4"
                      >
                        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                          <div className="w-11 h-11 rounded-xl brand-pill flex items-center justify-center text-base shrink-0">
                            <i className="fa-solid fa-calendar-xmark" />
                          </div>
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="font-bold text-slate-900 dark:text-white text-sm sm:text-base">
                                {resolvedBarberName}
                              </h4>
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-gray-200">
                                {abs.absenceType || 'Folga'}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                  isPast
                                    ? 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-gray-400'
                                    : isCurrent
                                      ? 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400'
                                      : 'brand-pill'
                                }`}
                              >
                                {isPast ? 'Encerrada' : isCurrent ? 'Em andamento' : 'Programada'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-gray-300">
                              <i className="fa-regular fa-calendar mr-1 brand-text" />
                              <strong>{dateDisplay}</strong> •{' '}
                              <i className="fa-regular fa-clock mr-1 brand-text" />
                              {timeLabel}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-gray-400">
                              Motivo:{' '}
                              <span className="text-slate-700 dark:text-gray-200">
                                {abs.reason}
                              </span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 ml-auto">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingAbsence(abs);
                              setAbsenceModalOpen(true);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 text-xs dark:text-white cursor-pointer"
                          >
                            <i className="fa-solid fa-pen mr-1" /> Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteAbsence(abs.id)}
                            className="px-3 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-600 hover:text-white dark:bg-red-500/15 dark:hover:bg-red-500 text-xs dark:text-red-400 dark:hover:text-white transition cursor-pointer"
                          >
                            <i className="fa-solid fa-trash mr-1" /> Excluir
                          </button>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          )}

          {/* ABA: CLIENTES */}
          {activeTab === 'clientes' && (
            <div id="tab-clientes" className="admin-tab space-y-5 fade-in">
              <div className="card-surface rounded-2xl p-4 flex flex-wrap items-end justify-between gap-3">
                <div className="flex-1 min-w-[240px]">
                  <label
                    htmlFor="client-search-input"
                    className="block text-[11px] text-slate-500 dark:text-gray-400 mb-1"
                  >
                    Buscar Cliente (Nome ou WhatsApp)
                  </label>
                  <div className="relative">
                    <i className="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-400 text-sm" />
                    <input
                      type="text"
                      id="client-search-input"
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      placeholder="Buscar cliente por nome ou WhatsApp..."
                      className="w-full app-inset rounded-xl pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-gray-500 brand-focus"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  id="btn-tour-new-client"
                  onClick={() => {
                    setEditingClient(null);
                    setClientModalOpen(true);
                  }}
                  className="px-4 py-2.5 rounded-xl gold-gradient font-bold text-sm flex items-center gap-2 cursor-pointer"
                >
                  <i className="fa-solid fa-user-plus" /> Novo Cliente
                </button>
              </div>

              <div className="card-surface rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-white/10 text-xs uppercase text-slate-500 dark:text-gray-400 bg-slate-50 dark:bg-white/[0.02]">
                        <th className="py-3.5 px-4">Cliente</th>
                        <th className="py-3.5 px-4">WhatsApp</th>
                        <th className="py-3.5 px-4">Consentimento</th>
                        <th className="py-3.5 px-4">Visitas</th>
                        <th className="py-3.5 px-4">Última Visita</th>
                        <th className="py-3.5 px-4 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody
                      id="admin-clients-tbody"
                      className="divide-y divide-slate-200 dark:divide-white/5 text-sm"
                    >
                      {filteredClients.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="py-8 text-center text-slate-500 dark:text-gray-400"
                          >
                            Nenhum cliente encontrado.
                          </td>
                        </tr>
                      ) : (
                        filteredClients.map((c) => {
                          const cleanWa = c.phone.replace(/\D/g, '');
                          const hasConsent = c.whatsappConsent !== false;
                          return (
                            <tr
                              key={c.id}
                              className="hover:bg-slate-50 dark:hover:bg-white/[0.02] transition"
                            >
                              <td className="py-3.5 px-4">
                                <span className="font-semibold text-slate-900 dark:text-white block">
                                  {c.name}
                                </span>
                                {c.notes && (
                                  <span className="text-[11px] text-slate-500 dark:text-gray-400">
                                    {c.notes}
                                  </span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-slate-700 dark:text-gray-300 tabular-nums">
                                {c.phone}
                              </td>
                              <td className="py-3.5 px-4">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                    hasConsent
                                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                                      : 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300'
                                  }`}
                                >
                                  {hasConsent ? 'Autorizado' : 'Sem consentimento'}
                                </span>
                              </td>
                              <td className="py-3.5 px-4">
                                <span className="px-2.5 py-0.5 rounded-full brand-pill text-xs font-bold tabular-nums">
                                  {c.visits}x
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-slate-500 dark:text-gray-400 text-xs tabular-nums">
                                {c.lastVisit ? c.lastVisit.split('-').reverse().join('/') : '-'}
                              </td>
                              <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingClient(c);
                                    setClientModalOpen(true);
                                  }}
                                  title="Editar cliente"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 dark:text-white text-xs font-semibold transition cursor-pointer"
                                >
                                  <i className="fa-solid fa-pen" /> Editar
                                </button>
                                <a
                                  href={`https://wa.me/55${cleanWa}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white dark:bg-emerald-500/15 dark:hover:bg-emerald-500 dark:text-emerald-400 dark:hover:text-black text-xs font-semibold transition"
                                >
                                  <i className="fa-brands fa-whatsapp" /> Chamar
                                </a>
                                <button
                                  type="button"
                                  onClick={() => setClientToDelete(c)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-600 hover:text-white dark:bg-red-500/15 dark:hover:bg-red-500 dark:text-red-400 dark:hover:text-white text-xs font-semibold transition cursor-pointer"
                                >
                                  <i className="fa-solid fa-trash" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ABA: FINANCEIRO (EXCLUSIVO DO PROPRIETÁRIO) */}
          {activeTab === 'financeiro' && isOwnerRole && (
            <div id="tab-financeiro" className="admin-tab space-y-6 fade-in">
              {/* Filtros Globais do Painel Financeiro */}
              <div className="card-surface rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                <div>
                  <label
                    htmlFor="fin-start-date"
                    className="block text-[11px] text-slate-500 dark:text-gray-400 mb-1"
                  >
                    Período Início
                  </label>
                  <input
                    id="fin-start-date"
                    type="date"
                    value={finStartDate}
                    onChange={(e) => setFinStartDate(e.target.value)}
                    className="w-full app-inset rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white brand-focus"
                  />
                </div>
                <div>
                  <label
                    htmlFor="fin-end-date"
                    className="block text-[11px] text-slate-500 dark:text-gray-400 mb-1"
                  >
                    Período Fim
                  </label>
                  <input
                    id="fin-end-date"
                    type="date"
                    value={finEndDate}
                    onChange={(e) => setFinEndDate(e.target.value)}
                    className="w-full app-inset rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white brand-focus"
                  />
                </div>
                <div>
                  <label
                    htmlFor="fin-barber-filter"
                    className="block text-[11px] text-slate-500 dark:text-gray-400 mb-1"
                  >
                    Barbeiro
                  </label>
                  <select
                    id="fin-barber-filter"
                    value={finBarberFilter}
                    onChange={(e) => setFinBarberFilter(e.target.value)}
                    className="w-full app-inset rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white brand-focus"
                  >
                    <option value="all">Todos os Barbeiros</option>
                    {state.barbers.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="fin-payment-filter"
                    className="block text-[11px] text-slate-500 dark:text-gray-400 mb-1"
                  >
                    Forma de Pagamento
                  </label>
                  <select
                    id="fin-payment-filter"
                    value={finPaymentFilter}
                    onChange={(e) => setFinPaymentFilter(e.target.value)}
                    className="w-full app-inset rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white brand-focus"
                  >
                    <option value="all">Todas as Formas</option>
                    <option value="PIX">PIX</option>
                    <option value="Cartão Débito">Cartão Débito</option>
                    <option value="Cartão Crédito">Cartão Crédito</option>
                    <option value="Dinheiro">Dinheiro</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFinStartDate(`${currentMonthStr}-01`);
                      setFinEndDate(todayStr);
                    }}
                    className="flex-1 py-2 px-2.5 rounded-xl brand-pill text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Mês Atual
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFinStartDate('');
                      setFinEndDate('');
                      setFinBarberFilter('all');
                      setFinPaymentFilter('all');
                    }}
                    className="py-2 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 text-xs dark:text-white cursor-pointer"
                  >
                    Limpar
                  </button>
                </div>
              </div>

              {/* KPIs Financeiros */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="card-surface rounded-2xl p-5">
                  <div className="flex items-center justify-between text-xs uppercase text-slate-500 dark:text-gray-400 font-semibold">
                    <span>Faturamento</span>
                    <i className="fa-solid fa-arrow-trend-up text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <p
                    id="fin-total-revenue"
                    className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-2 tabular-nums"
                  >
                    {formatBRL(totalRevenue)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-gray-400 mt-1 tabular-nums">
                    {completedAppts.length} atendimento(s)
                  </p>
                </div>

                <div className="card-surface rounded-2xl p-5">
                  <div className="flex items-center justify-between text-xs uppercase text-slate-500 dark:text-gray-400 font-semibold">
                    <span>Ticket Médio</span>
                    <i className="fa-solid fa-receipt text-sky-600 dark:text-sky-400" />
                  </div>
                  <p className="text-2xl font-bold text-slate-900 dark:text-white mt-2 tabular-nums">
                    {formatBRL(filteredTicketMedio)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-gray-400 mt-1">
                    Por atendimento no filtro
                  </p>
                </div>

                <div className="card-surface rounded-2xl p-5">
                  <div className="flex items-center justify-between text-xs uppercase text-slate-500 dark:text-gray-400 font-semibold">
                    <span>Comissões</span>
                    <i className="fa-solid fa-percent brand-text" />
                  </div>
                  <p
                    id="fin-total-commission"
                    className="text-2xl font-bold brand-text mt-2 tabular-nums"
                  >
                    {formatBRL(totalCommission)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-gray-400 mt-1">
                    Valores históricos congelados
                  </p>
                </div>

                <div className="card-surface rounded-2xl p-5">
                  <div className="flex items-center justify-between text-xs uppercase text-slate-500 dark:text-gray-400 font-semibold">
                    <span>Despesas Pagas</span>
                    <i className="fa-solid fa-file-invoice-dollar text-red-600 dark:text-red-400" />
                  </div>
                  <p className="text-2xl font-bold text-red-600 dark:text-red-400 mt-2 tabular-nums">
                    {formatBRL(totalPaidExpenses)}
                  </p>
                  <p className="text-xs brand-text mt-1 tabular-nums">
                    A pagar: {formatBRL(totalPendingExpenses)}
                  </p>
                </div>

                <div className="card-surface rounded-2xl p-5">
                  <div className="flex items-center justify-between text-xs uppercase text-slate-500 dark:text-gray-400 font-semibold">
                    <span>Valor Líquido</span>
                    <i className="fa-solid fa-building-columns text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <p
                    id="fin-net-profit"
                    className={`text-2xl font-bold mt-2 tabular-nums ${
                      netProfit >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {formatBRL(netProfit)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-gray-400 mt-1 tabular-nums">
                    Caixa/Bancos: {formatBRL(totalBankBalance)}
                  </p>
                </div>
              </div>

              {/* Submenu Financeiro */}
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
                <div className="flex items-center gap-2 overflow-x-auto pb-1 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setFinanceSubTab('resumo')}
                    className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0 ${
                      financeSubTab === 'resumo'
                        ? 'gold-gradient'
                        : 'card-surface text-slate-700 dark:text-gray-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <i className="fa-solid fa-chart-pie" /> Resumo &amp; Comissões
                  </button>
                  <button
                    type="button"
                    onClick={() => setFinanceSubTab('relatorios')}
                    className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0 ${
                      financeSubTab === 'relatorios'
                        ? 'gold-gradient'
                        : 'card-surface text-slate-700 dark:text-gray-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <i className="fa-solid fa-file-csv" /> Relatórios &amp; CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => setFinanceSubTab('lancamentos')}
                    className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0 ${
                      financeSubTab === 'lancamentos'
                        ? 'gold-gradient'
                        : 'card-surface text-slate-700 dark:text-gray-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <i className="fa-solid fa-money-bill-transfer" /> Lançamentos
                  </button>
                  <button
                    type="button"
                    onClick={() => setFinanceSubTab('despesas')}
                    className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0 ${
                      financeSubTab === 'despesas'
                        ? 'gold-gradient'
                        : 'card-surface text-slate-700 dark:text-gray-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <i className="fa-solid fa-receipt" /> Contas a Pagar
                    {pendingExpenses.length > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold ${
                          financeSubTab === 'despesas'
                            ? 'bg-black/20'
                            : 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-400'
                        }`}
                      >
                        {pendingExpenses.length}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFinanceSubTab('contas')}
                    className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0 ${
                      financeSubTab === 'contas'
                        ? 'gold-gradient'
                        : 'card-surface text-slate-700 dark:text-gray-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <i className="fa-solid fa-building-columns" /> Contas Bancárias
                  </button>
                  <button
                    type="button"
                    onClick={() => setFinanceSubTab('categorias')}
                    className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0 ${
                      financeSubTab === 'categorias'
                        ? 'gold-gradient'
                        : 'card-surface text-slate-700 dark:text-gray-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <i className="fa-solid fa-tags" /> Categorias
                  </button>
                </div>

                {(financeSubTab === 'resumo' || financeSubTab === 'lancamentos') && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingFinancialEntry(null);
                      setFinancialEntryModalOpen(true);
                    }}
                    className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-xl gold-gradient font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <i className="fa-solid fa-plus" /> Novo Lançamento
                  </button>
                )}

                {financeSubTab === 'despesas' && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingExpense(null);
                      setExpenseModalOpen(true);
                    }}
                    className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-xl gold-gradient font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <i className="fa-solid fa-plus" /> Nova Conta a Pagar
                  </button>
                )}

                {financeSubTab === 'contas' && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBankAccount(null);
                      setBankAccountModalOpen(true);
                    }}
                    className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-xl gold-gradient font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <i className="fa-solid fa-plus" /> Nova Conta Bancária
                  </button>
                )}

                {financeSubTab === 'categorias' && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCategory(null);
                      setCategoryModalOpen(true);
                    }}
                    className="px-4 py-2 rounded-xl gold-gradient font-bold text-xs sm:text-sm flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <i className="fa-solid fa-plus" /> Nova Categoria
                  </button>
                )}
              </div>

              {/* SUB-ABA 1: RESUMO & COMISSÕES */}
              {financeSubTab === 'resumo' && (
                <div className="space-y-6 fade-in">
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Saldos por Conta Bancária */}
                    <div className="card-surface rounded-2xl p-5">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="font-bold text-slate-900 dark:text-white">
                          Saldos das Contas Bancárias
                        </h3>
                        <button
                          type="button"
                          onClick={() => setFinanceSubTab('contas')}
                          className="text-xs brand-text hover:underline cursor-pointer"
                        >
                          Gerenciar contas
                        </button>
                      </div>
                      <div className="space-y-3">
                        {state.bankAccounts.length === 0 ? (
                          <p className="text-xs text-slate-500 dark:text-gray-400">
                            Nenhuma conta bancária cadastrada.
                          </p>
                        ) : (
                          state.bankAccounts.map((acc) => (
                            <div
                              key={acc.id}
                              className="flex items-center justify-between p-3.5 rounded-xl app-inset"
                            >
                              <div>
                                <p className="font-bold text-slate-900 dark:text-white text-sm">
                                  {acc.name}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-gray-400">
                                  {acc.type}
                                </p>
                              </div>
                              <span
                                className={`font-bold text-sm ${
                                  acc.balance >= 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-red-600 dark:text-red-400'
                                }`}
                              >
                                {formatBRL(acc.balance)}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Entradas por Forma de Pagamento */}
                    <div className="card-surface rounded-2xl p-5">
                      <h3 className="font-bold text-slate-900 dark:text-white mb-4">
                        Receitas por Forma de Pagamento
                      </h3>
                      <div className="space-y-3">
                        {(['PIX', 'Cartão Débito', 'Cartão Crédito', 'Dinheiro'] as const).map(
                          (method) => (
                            <div
                              key={method}
                              className="flex items-center justify-between p-3.5 rounded-xl app-inset"
                            >
                              <span className="text-sm font-medium text-slate-700 dark:text-gray-200">
                                {method}
                              </span>
                              <span className="font-bold text-slate-900 dark:text-white text-sm tabular-nums">
                                {formatBRL(paymentTotals[method]?.rev || 0)}
                              </span>
                            </div>
                          )
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Repasse de Comissões por Barbeiro */}
                  <div className="card-surface rounded-2xl p-5">
                    <h3 className="font-bold text-slate-900 dark:text-white mb-4">
                      Repasse de Comissões por Barbeiro
                    </h3>
                    <div id="fin-barbers-breakdown" className="space-y-3">
                      {barberBreakdown.length > 0 ? (
                        barberBreakdown.map((item) => (
                          <div
                            key={item.barber.id}
                            className="flex items-center justify-between p-3.5 rounded-xl app-inset"
                          >
                            <div>
                              <p className="font-bold text-slate-900 dark:text-white text-sm">
                                {item.barber.name}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-gray-400 tabular-nums">
                                {item.count} atendimento(s) • Produção: {formatBRL(item.rev)}
                              </p>
                            </div>
                            <span className="font-bold brand-text text-sm tabular-nums">
                              {formatBRL(item.comm)}
                            </span>
                          </div>
                        ))
                      ) : (
                        <p className="text-xs text-slate-500 dark:text-gray-400">
                          Nenhum dado disponível.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* SUB-ABA: RELATÓRIOS & EXPORTAÇÃO CSV */}
              {financeSubTab === 'relatorios' && (
                <div className="space-y-6 fade-in">
                  {/* Por Dia */}
                  <div className="card-surface rounded-2xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="font-bold text-slate-900 dark:text-white">Relatório por Dia</h3>
                      <button
                        type="button"
                        onClick={() =>
                          downloadCsvFile(
                            `relatorio_por_dia_${todayStr}.csv`,
                            ['Data', 'Atendimentos/Entradas', 'Faturamento (R$)', 'Comissões (R$)', 'Valor Líquido (R$)'],
                            dailyReportRows.map((r) => [
                              r.date.split('-').reverse().join('/'),
                              r.count,
                              r.rev.toFixed(2),
                              r.comm.toFixed(2),
                              r.net.toFixed(2),
                            ])
                          )
                        }
                        className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:hover:bg-emerald-500 dark:text-emerald-300 dark:hover:text-black text-xs font-bold flex items-center gap-2 transition cursor-pointer"
                      >
                        <i className="fa-solid fa-download" /> Exportar CSV (Por Dia)
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs sm:text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-gray-400 uppercase text-[11px]">
                            <th className="py-2.5 px-3">Data</th>
                            <th className="py-2.5 px-3">Qtd</th>
                            <th className="py-2.5 px-3">Faturamento</th>
                            <th className="py-2.5 px-3">Comissões</th>
                            <th className="py-2.5 px-3 text-right">Líquido</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-white/5 tabular-nums">
                          {dailyReportRows.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="py-5 text-center text-slate-500 dark:text-gray-400">
                                Nenhum lançamento no filtro selecionado.
                              </td>
                            </tr>
                          ) : (
                            dailyReportRows.map((r) => (
                              <tr key={r.date}>
                                <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                                  {r.date.split('-').reverse().join('/')}
                                </td>
                                <td className="py-2.5 px-3 text-slate-600 dark:text-gray-300">{r.count}</td>
                                <td className="py-2.5 px-3 text-emerald-600 dark:text-emerald-400 font-semibold">
                                  {formatBRL(r.rev)}
                                </td>
                                <td className="py-2.5 px-3 brand-text font-medium">{formatBRL(r.comm)}</td>
                                <td className="py-2.5 px-3 text-right font-bold text-slate-900 dark:text-white">
                                  {formatBRL(r.net)}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Por Meio de Pagamento */}
                  <div className="card-surface rounded-2xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="font-bold text-slate-900 dark:text-white">Relatório por Meio de Pagamento</h3>
                      <button
                        type="button"
                        onClick={() => {
                          const methods = ['PIX', 'Cartão Débito', 'Cartão Crédito', 'Dinheiro'];
                          downloadCsvFile(
                            `relatorio_por_pagamento_${todayStr}.csv`,
                            ['Meio de Pagamento', 'Qtd', 'Faturamento (R$)', 'Comissões (R$)', 'Valor Líquido (R$)'],
                            methods.map((m) => {
                              const row = paymentTotals[m] || { count: 0, rev: 0, comm: 0 };
                              return [
                                m,
                                row.count,
                                row.rev.toFixed(2),
                                row.comm.toFixed(2),
                                (row.rev - row.comm).toFixed(2),
                              ];
                            })
                          );
                        }}
                        className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:hover:bg-emerald-500 dark:text-emerald-300 dark:hover:text-black text-xs font-bold flex items-center gap-2 transition cursor-pointer"
                      >
                        <i className="fa-solid fa-download" /> Exportar CSV (Pagamento)
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs sm:text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-gray-400 uppercase text-[11px]">
                            <th className="py-2.5 px-3">Forma de Pagamento</th>
                            <th className="py-2.5 px-3">Qtd</th>
                            <th className="py-2.5 px-3">Faturamento</th>
                            <th className="py-2.5 px-3">Comissões</th>
                            <th className="py-2.5 px-3 text-right">Líquido</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-white/5 tabular-nums">
                          {(['PIX', 'Cartão Débito', 'Cartão Crédito', 'Dinheiro'] as const).map(
                            (m) => {
                              const row = paymentTotals[m] || { count: 0, rev: 0, comm: 0 };
                              return (
                                <tr key={m}>
                                  <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">{m}</td>
                                  <td className="py-2.5 px-3 text-slate-600 dark:text-gray-300">{row.count}</td>
                                  <td className="py-2.5 px-3 text-emerald-600 dark:text-emerald-400 font-semibold">
                                    {formatBRL(row.rev)}
                                  </td>
                                  <td className="py-2.5 px-3 brand-text font-medium">
                                    {formatBRL(row.comm)}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-bold text-slate-900 dark:text-white">
                                    {formatBRL(row.rev - row.comm)}
                                  </td>
                                </tr>
                              );
                            }
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Por Profissional */}
                  <div className="card-surface rounded-2xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="font-bold text-slate-900 dark:text-white">Relatório por Profissional</h3>
                      <button
                        type="button"
                        onClick={() =>
                          downloadCsvFile(
                            `relatorio_por_profissional_${todayStr}.csv`,
                            ['Profissional', 'Atendimentos', 'Produção (R$)', 'Comissão (R$)', 'Líquido Casa (R$)'],
                            barberBreakdown.map((b) => [
                              b.barber.name,
                              b.count,
                              b.rev.toFixed(2),
                              b.comm.toFixed(2),
                              b.net.toFixed(2),
                            ])
                          )
                        }
                        className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:hover:bg-emerald-500 dark:text-emerald-300 dark:hover:text-black text-xs font-bold flex items-center gap-2 transition cursor-pointer"
                      >
                        <i className="fa-solid fa-download" /> Exportar CSV (Profissionais)
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs sm:text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-gray-400 uppercase text-[11px]">
                            <th className="py-2.5 px-3">Profissional</th>
                            <th className="py-2.5 px-3">Atendimentos</th>
                            <th className="py-2.5 px-3">Produção</th>
                            <th className="py-2.5 px-3">Comissão</th>
                            <th className="py-2.5 px-3 text-right">Líquido Casa</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-white/5 tabular-nums">
                          {barberBreakdown.map((item) => (
                            <tr key={item.barber.id}>
                              <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                                {item.barber.name}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 dark:text-gray-300">{item.count}</td>
                              <td className="py-2.5 px-3 text-emerald-600 dark:text-emerald-400 font-semibold">
                                {formatBRL(item.rev)}
                              </td>
                              <td className="py-2.5 px-3 brand-text font-medium">
                                {formatBRL(item.comm)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold text-slate-900 dark:text-white">
                                {formatBRL(item.net)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* SUB-ABA: LANÇAMENTOS & EXTRATO */}
              {financeSubTab === 'lancamentos' && (
                <div className="space-y-5 fade-in">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="card-surface rounded-2xl p-4 flex items-center justify-between">
                      <div>
                        <span className="text-xs text-slate-500 dark:text-gray-400">Entradas no Extrato</span>
                        <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                          {formatBRL(ledgerInflows)}
                        </p>
                      </div>
                      <i className="fa-solid fa-arrow-down text-emerald-600 dark:text-emerald-400 text-xl" />
                    </div>
                    <div className="card-surface rounded-2xl p-4 flex items-center justify-between">
                      <div>
                        <span className="text-xs text-slate-500 dark:text-gray-400">Saídas no Extrato</span>
                        <p className="text-xl font-bold text-red-600 dark:text-red-400 mt-1 tabular-nums">
                          {formatBRL(ledgerOutflows)}
                        </p>
                      </div>
                      <i className="fa-solid fa-arrow-up text-red-600 dark:text-red-400 text-xl" />
                    </div>
                    <div className="card-surface rounded-2xl p-4 flex items-center justify-between">
                      <div>
                        <span className="text-xs text-slate-500 dark:text-gray-400">Resultado do Filtro</span>
                        <p
                          className={`text-xl font-bold mt-1 tabular-nums ${
                            ledgerNet >= 0 ? 'text-slate-900 dark:text-white' : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {formatBRL(ledgerNet)}
                        </p>
                      </div>
                      <i className="fa-solid fa-scale-balanced brand-text text-xl" />
                    </div>
                  </div>

                  {/* Filtros */}
                  <div className="card-surface rounded-2xl p-4 flex flex-wrap items-end gap-3">
                    <div className="flex-1 min-w-[200px]">
                      <label htmlFor="entry-search-input" className="block text-[11px] text-slate-500 dark:text-gray-400 mb-1">
                        Buscar Lançamento
                      </label>
                      <div className="relative">
                        <i className="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-400 text-xs" />
                        <input
                          id="entry-search-input"
                          type="text"
                          value={entrySearch}
                          onChange={(e) => setEntrySearch(e.target.value)}
                          placeholder="Descrição, categoria ou conta..."
                          className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl pl-9 pr-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-gray-500 brand-focus"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="entry-type-filter" className="block text-[11px] text-slate-500 dark:text-gray-400 mb-1">
                        Tipo de Movimentação
                      </label>
                      <select
                        id="entry-type-filter"
                        value={entryTypeFilter}
                        onChange={(e) =>
                          setEntryTypeFilter(e.target.value as 'all' | 'Entrada' | 'Saída')
                        }
                        className="bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white brand-focus"
                      >
                        <option value="all">Entradas e Saídas</option>
                        <option value="Entrada">Somente Entradas</option>
                        <option value="Saída">Somente Saídas</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="entry-account-filter" className="block text-[11px] text-slate-500 dark:text-gray-400 mb-1">
                        Conta Bancária
                      </label>
                      <select
                        id="entry-account-filter"
                        value={entryAccountFilter}
                        onChange={(e) => setEntryAccountFilter(e.target.value)}
                        className="bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white brand-focus"
                      >
                        <option value="all">Todas as Contas</option>
                        {state.bankAccounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Lista de Lançamentos */}
                  <div className="space-y-3">
                    {filteredLedger.length === 0 ? (
                      <div className="card-surface rounded-2xl p-8 text-center space-y-3">
                        <p className="text-sm text-slate-500 dark:text-gray-400">
                          Nenhum lançamento financeiro encontrado. Registre entradas, saídas,
                          despesas pagas ou finalize um atendimento para acompanhar a movimentação
                          das contas.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingFinancialEntry(null);
                            setFinancialEntryModalOpen(true);
                          }}
                          className="px-4 py-2 rounded-xl gold-gradient font-bold text-xs cursor-pointer"
                        >
                          <i className="fa-solid fa-plus mr-1.5" /> Registrar Primeiro Lançamento
                        </button>
                      </div>
                    ) : (
                      filteredLedger.map((item) => {
                        const isEntrada = item.type === 'Entrada';
                        return (
                          <div
                            key={item.uid}
                            className="p-4 rounded-xl card-surface flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm shrink-0 ${
                                  isEntrada
                                    ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400'
                                    : 'bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400'
                                }`}
                              >
                                <i
                                  className={`fa-solid ${
                                    isEntrada ? 'fa-arrow-down' : 'fa-arrow-up'
                                  }`}
                                />
                              </div>
                              <div className="min-w-0 space-y-0.5">
                                <h4 className="font-bold text-slate-900 dark:text-white text-sm truncate">
                                  {item.description}
                                </h4>
                                <p className="text-xs text-slate-500 dark:text-gray-400 flex flex-wrap items-center gap-x-1.5">
                                  <span>{item.date.split('-').reverse().join('/')}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{item.category}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{item.payment}</span>
                                  <span aria-hidden="true">·</span>
                                  <strong className="text-slate-700 dark:text-gray-200">{item.bankAccountName}</strong>
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2.5 ml-auto">
                              <span
                                className={`font-bold text-base tabular-nums mr-1 ${
                                  isEntrada ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                                }`}
                              >
                                {isEntrada ? '+' : '-'} {formatBRL(item.amount)}
                              </span>

                              {item.kind === 'manual' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingFinancialEntry(item.sourceEntry);
                                      setFinancialEntryModalOpen(true);
                                    }}
                                    title="Editar lançamento"
                                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 text-xs dark:text-white cursor-pointer"
                                  >
                                    <i className="fa-solid fa-pen" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteFinancialEntry(item.sourceEntry.id)}
                                    title="Excluir lançamento e estornar saldo"
                                    className="px-2.5 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-600 hover:text-white dark:bg-red-500/15 dark:hover:bg-red-500 text-xs dark:text-red-400 dark:hover:text-white transition cursor-pointer"
                                  >
                                    <i className="fa-solid fa-trash" />
                                  </button>
                                </>
                              )}

                              {item.kind === 'expense' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => onRevertExpense(item.sourceExpense.id)}
                                    title="Estornar baixa e voltar para Pendente"
                                    className="px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-600 hover:text-white dark:bg-amber-500/15 dark:hover:bg-amber-500 dark:text-amber-400 dark:hover:text-black text-xs font-semibold transition cursor-pointer"
                                  >
                                    <i className="fa-solid fa-rotate-left mr-1" /> Estornar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingExpense(item.sourceExpense);
                                      setExpenseModalOpen(true);
                                    }}
                                    title="Editar conta a pagar"
                                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 text-xs dark:text-white cursor-pointer"
                                  >
                                    <i className="fa-solid fa-pen" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteExpense(item.sourceExpense.id)}
                                    title="Excluir conta a pagar e estornar saldo"
                                    className="px-2.5 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-600 hover:text-white dark:bg-red-500/15 dark:hover:bg-red-500 text-xs dark:text-red-400 dark:hover:text-white transition cursor-pointer"
                                  >
                                    <i className="fa-solid fa-trash" />
                                  </button>
                                </>
                              )}

                              {item.kind === 'appointment' && (
                                <button
                                  type="button"
                                  onClick={() => onRevertAppointment(item.sourceAppt.id)}
                                  title="Estornar pagamento e reabrir atendimento"
                                  className="px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-600 hover:text-white dark:bg-amber-500/15 dark:hover:bg-amber-500 dark:text-amber-400 dark:hover:text-black text-xs font-semibold transition cursor-pointer"
                                >
                                  <i className="fa-solid fa-rotate-left mr-1" /> Estornar
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* SUB-ABA 2: DESPESAS & CONTAS A PAGAR */}
              {financeSubTab === 'despesas' && (
                <div className="space-y-5 fade-in">
                  {/* Resumo Contas a Pagar */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="card-surface rounded-2xl p-4 flex items-center justify-between">
                      <div>
                        <span className="text-xs text-slate-500 dark:text-gray-400">Contas a Pagar (Pendentes)</span>
                        <p className="text-xl font-bold brand-text mt-1 tabular-nums">
                          {formatBRL(totalPendingExpenses)}
                        </p>
                      </div>
                      <i className="fa-solid fa-clock brand-text text-xl" />
                    </div>
                    <div className="card-surface rounded-2xl p-4 flex items-center justify-between">
                      <div>
                        <span className="text-xs text-slate-500 dark:text-gray-400">Contas Vencidas</span>
                        <p className="text-xl font-bold text-red-600 dark:text-red-400 mt-1 tabular-nums">
                          {overdueExpensesCount} conta(s)
                        </p>
                      </div>
                      <i className="fa-solid fa-triangle-exclamation text-red-600 dark:text-red-400 text-xl" />
                    </div>
                    <div className="card-surface rounded-2xl p-4 flex items-center justify-between">
                      <div>
                        <span className="text-xs text-slate-500 dark:text-gray-400">Total Contas Pagas</span>
                        <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                          {formatBRL(totalPaidExpenses)}
                        </p>
                      </div>
                      <i className="fa-solid fa-circle-check text-emerald-600 dark:text-emerald-400 text-xl" />
                    </div>
                  </div>

                  {/* Filtros de Contas a Pagar */}
                  <div className="card-surface rounded-2xl p-4 flex flex-wrap items-end gap-3">
                    <div className="flex-1 min-w-[200px]">
                      <label htmlFor="expense-search-input" className="block text-[11px] text-slate-500 dark:text-gray-400 mb-1">
                        Buscar Conta a Pagar
                      </label>
                      <div className="relative">
                        <i className="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-400 text-xs" />
                        <input
                          id="expense-search-input"
                          type="text"
                          value={expenseSearch}
                          onChange={(e) => setExpenseSearch(e.target.value)}
                          placeholder="Descrição da conta a pagar..."
                          className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl pl-9 pr-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-gray-500 brand-focus"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="expense-status-filter" className="block text-[11px] text-slate-500 dark:text-gray-400 mb-1">
                        Status
                      </label>
                      <select
                        id="expense-status-filter"
                        value={expenseStatusFilter}
                        onChange={(e) =>
                          setExpenseStatusFilter(e.target.value as 'all' | 'Pendente' | 'Pago')
                        }
                        className="bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white brand-focus"
                      >
                        <option value="all">Todos os Status</option>
                        <option value="Pendente">Pendentes (A Pagar)</option>
                        <option value="Pago">Pagas</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="expense-category-filter" className="block text-[11px] text-slate-500 dark:text-gray-400 mb-1">
                        Categoria
                      </label>
                      <select
                        id="expense-category-filter"
                        value={expenseCategoryFilter}
                        onChange={(e) => setExpenseCategoryFilter(e.target.value)}
                        className="bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white brand-focus"
                      >
                        <option value="all">Todas as Categorias</option>
                        {state.expenseCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Lista de Contas a Pagar */}
                  <div className="space-y-3">
                    {filteredExpenses.length === 0 ? (
                      <div className="card-surface rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-gray-400">
                        Nenhuma conta a pagar encontrada. Clique em &quot;Nova Conta a Pagar&quot;
                        para registrar.
                      </div>
                    ) : (
                      filteredExpenses.map((exp) => {
                        const isOverdue = exp.status === 'Pendente' && exp.dueDate < todayStr;
                        const isDueToday = exp.status === 'Pendente' && exp.dueDate === todayStr;
                        return (
                          <div
                            key={exp.id}
                            className="p-4 rounded-xl card-surface flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="font-bold text-slate-900 dark:text-white text-sm">{exp.description}</h4>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                    exp.status === 'Pago'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-transparent'
                                      : isOverdue
                                        ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/20 dark:text-red-400 dark:border-transparent'
                                        : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-400 dark:border-transparent'
                                  }`}
                                >
                                  {exp.status === 'Pago'
                                    ? 'Pago'
                                    : isOverdue
                                      ? 'Vencida'
                                      : isDueToday
                                        ? 'Vence Hoje'
                                        : 'Pendente'}
                                </span>
                                <span className="text-xs text-slate-500 dark:text-gray-400">• {exp.category}</span>
                              </div>
                              <p className="text-xs text-slate-500 dark:text-gray-400">
                                Vencimento:{' '}
                                <strong className="text-slate-700 dark:text-gray-200">
                                  {exp.dueDate.split('-').reverse().join('/')}
                                </strong>
                                {exp.status === 'Pago' && (
                                  <>
                                    {' '}
                                    • Pago em{' '}
                                    <span className="text-emerald-600 dark:text-emerald-400">
                                      {(exp.paidDate || exp.dueDate).split('-').reverse().join('/')}
                                    </span>{' '}
                                    • Saiu de:{' '}
                                    <strong className="text-slate-900 dark:text-white">
                                      {exp.bankAccountName || 'Conta não informada'}
                                    </strong>
                                  </>
                                )}
                                {exp.notes ? ` • ${exp.notes}` : ''}
                              </p>
                            </div>

                            <div className="flex items-center gap-2.5">
                              <span className="font-bold text-base text-slate-900 dark:text-white mr-1 tabular-nums">
                                {formatBRL(exp.amount)}
                              </span>
                              {exp.status === 'Pendente' ? (
                                <button
                                  type="button"
                                  onClick={() => setPayingExpense(exp)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white border border-emerald-200 dark:border-transparent dark:bg-emerald-500/15 dark:hover:bg-emerald-500 dark:text-emerald-400 dark:hover:text-black text-xs font-bold transition cursor-pointer flex items-center gap-1.5"
                                >
                                  <i className="fa-solid fa-money-check-dollar" /> Dar Baixa
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onRevertExpense(exp.id)}
                                  title="Estornar baixa e voltar para Pendente"
                                  className="px-3 py-1.5 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-600 hover:text-white border border-amber-200 dark:border-transparent dark:bg-amber-500/15 dark:hover:bg-amber-500 dark:text-amber-400 dark:hover:text-black text-xs font-bold transition cursor-pointer flex items-center gap-1.5"
                                >
                                  <i className="fa-solid fa-rotate-left" /> Estornar
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingExpense(exp);
                                  setExpenseModalOpen(true);
                                }}
                                title="Editar"
                                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 text-xs dark:text-white cursor-pointer"
                              >
                                <i className="fa-solid fa-pen" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteExpense(exp.id)}
                                title="Excluir"
                                className="px-2.5 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-600 hover:text-white dark:bg-red-500/15 dark:hover:bg-red-500 text-xs dark:text-red-400 dark:hover:text-white transition cursor-pointer"
                              >
                                <i className="fa-solid fa-trash" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* SUB-ABA 3: CONTAS BANCÁRIAS */}
              {financeSubTab === 'contas' && (
                <div className="space-y-5 fade-in">
                  {state.bankAccounts.length === 0 ? (
                    <div className="card-surface rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-gray-400">
                      Nenhuma conta bancária cadastrada. Cadastre sua conta corrente ou caixa físico
                      para controlar entradas e saídas.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {state.bankAccounts.map((acc) => (
                        <div
                          key={acc.id}
                          className="card-surface rounded-2xl p-5 flex flex-col justify-between gap-4"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-11 h-11 rounded-xl gold-gradient flex items-center justify-center text-lg shrink-0">
                                <i
                                  className={`fa-solid ${
                                    acc.type === 'Dinheiro / Caixa'
                                      ? 'fa-cash-register'
                                      : 'fa-building-columns'
                                  }`}
                                />
                              </div>
                              <div className="min-w-0">
                                <h4 className="font-bold text-slate-900 dark:text-white truncate">{acc.name}</h4>
                                <p className="text-xs text-slate-500 dark:text-gray-400 truncate">{acc.type}</p>
                              </div>
                            </div>
                          </div>

                          <div>
                            <span className="text-[11px] uppercase text-slate-500 dark:text-gray-400 font-semibold">
                              Saldo Atual
                            </span>
                            <p
                              className={`text-2xl font-bold mt-0.5 tabular-nums ${
                                acc.balance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                              }`}
                            >
                              {formatBRL(acc.balance)}
                            </p>
                          </div>

                          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingBankAccount(acc);
                                setBankAccountModalOpen(true);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 text-xs dark:text-white cursor-pointer"
                            >
                              <i className="fa-solid fa-pen mr-1" /> Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteBankAccount(acc.id)}
                              className="px-3 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-600 hover:text-white dark:bg-red-500/15 dark:hover:bg-red-500 text-xs dark:text-red-400 dark:hover:text-white transition cursor-pointer"
                            >
                              <i className="fa-solid fa-trash mr-1" /> Excluir
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* SUB-ABA 4: CATEGORIAS (RECEITA E DESPESA) */}
              {financeSubTab === 'categorias' && (
                <div className="space-y-8 fade-in">
                  {/* Categorias de Receita */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <i className="fa-solid fa-arrow-down text-emerald-600 dark:text-emerald-400" /> Categorias de
                        Receita
                      </h3>
                      <span className="text-xs text-slate-500 dark:text-gray-400">
                        {state.incomeCategories.length} cadastrada(s)
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {state.incomeCategories.map((cat) => {
                        const usageCount = state.financialEntries.filter(
                          (f) => f.type === 'Entrada' && f.category === cat
                        ).length;
                        return (
                          <div
                            key={`rec_${cat}`}
                            className="card-surface rounded-2xl p-5 flex flex-col justify-between gap-4"
                          >
                            <div className="flex items-center gap-3.5">
                              <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30 flex items-center justify-center text-base shrink-0">
                                <i className="fa-solid fa-arrow-down" />
                              </div>
                              <div className="min-w-0">
                                <h4 className="font-bold text-slate-900 dark:text-white truncate">{cat}</h4>
                                <p className="text-xs text-slate-500 dark:text-gray-400">
                                  Receita · {usageCount} lançamento(s)
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCategory({ name: cat, kind: 'Receita' });
                                  setCategoryModalOpen(true);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 text-xs dark:text-white cursor-pointer"
                              >
                                <i className="fa-solid fa-pen mr-1" /> Alterar
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteCategory(cat, 'Receita')}
                                className="px-3 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-600 hover:text-white dark:bg-red-500/15 dark:hover:bg-red-500 text-xs dark:text-red-400 dark:hover:text-white transition cursor-pointer"
                              >
                                <i className="fa-solid fa-trash mr-1" /> Excluir
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Categorias de Despesa */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <i className="fa-solid fa-arrow-up text-red-600 dark:text-red-400" /> Categorias de Despesa
                      </h3>
                      <span className="text-xs text-slate-500 dark:text-gray-400">
                        {state.expenseCategories.length} cadastrada(s)
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {state.expenseCategories.map((cat) => {
                        const usageCount =
                          state.expenses.filter((e) => e.category === cat).length +
                          state.financialEntries.filter(
                            (f) => f.type === 'Saída' && f.category === cat
                          ).length;
                        return (
                          <div
                            key={`desp_${cat}`}
                            className="card-surface rounded-2xl p-5 flex flex-col justify-between gap-4"
                          >
                            <div className="flex items-center gap-3.5">
                              <div className="w-11 h-11 rounded-xl gold-gradient flex items-center justify-center text-base shrink-0">
                                <i className="fa-solid fa-tags" />
                              </div>
                              <div className="min-w-0">
                                <h4 className="font-bold text-slate-900 dark:text-white truncate">{cat}</h4>
                                <p className="text-xs text-slate-500 dark:text-gray-400">
                                  Despesa · {usageCount} registro(s)
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCategory({ name: cat, kind: 'Despesa' });
                                  setCategoryModalOpen(true);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 text-xs dark:text-white cursor-pointer"
                              >
                                <i className="fa-solid fa-pen mr-1" /> Alterar
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteCategory(cat, 'Despesa')}
                                className="px-3 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-600 hover:text-white dark:bg-red-500/15 dark:hover:bg-red-500 text-xs dark:text-red-400 dark:hover:text-white transition cursor-pointer"
                              >
                                <i className="fa-solid fa-trash mr-1" /> Excluir
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ABA: EMPRESAS & ACESSOS */}
          {activeTab === 'empresas' && !isSecondary && isOwnerRole && (
            <div id="tab-empresas" className="admin-tab space-y-6 fade-in">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                  Empresas & Controle de Acesso
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-gray-400 mt-1">
                  Novos clientes que entrarem com Google pela primeira vez criam seu próprio ambiente de Administrador automaticamente pelo Onboard. Acompanhe, gerencie ou suspenda empresas e acessos abaixo.
                </p>
              </div>

              {!isCloudConnected ? (
                <div className="card-surface rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
                      <i className="fa-solid fa-cloud-arrow-up brand-text" /> Conecte sua Conta Google
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-gray-400 mt-1">
                      Para criar bancos de dados isolados e gerenciar acessos por Gmail na nuvem, conecte uma conta Google autorizada.
                    </p>
                  </div>
                  {onConnectGoogleCloud && (
                    <button
                      type="button"
                      onClick={() => void onConnectGoogleCloud()}
                      className="px-5 py-2.5 rounded-xl gold-gradient font-bold text-sm flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                    >
                      <i className="fa-brands fa-google" /> Conectar Conta Google
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Card 1: Empresas / Clientes (Bancos Isolados) */}
                  <div className="card-surface rounded-2xl p-5 sm:p-6 space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="flex items-start gap-3.5">
                        <div className="w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-600 dark:bg-indigo-500/15 dark:border-indigo-500/30 dark:text-indigo-400 flex items-center justify-center shrink-0">
                          <i className="fa-solid fa-building text-lg" />
                        </div>
                        <div>
                          <h3 className="font-bold text-base text-slate-900 dark:text-white">
                            Empresas / Clientes (Bancos Isolados)
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5 max-w-3xl">
                            Não é necessário pré-liberar clientes: o primeiro acesso pelo Onboard já cria a empresa como Administrador. Você também pode criar ou ajustar empresas manualmente aqui.
                          </p>
                        </div>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-600 dark:bg-white/5 dark:border-white/10 dark:text-gray-300 tabular-nums shrink-0">
                        {visibleCompanies.length} empresa(s)
                      </span>
                    </div>

                    {isMaster && (
                      <form
                        onSubmit={(e) => void handleCreateCompanySubmit(e)}
                        className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
                      >
                        <div className="md:col-span-4">
                          <label
                            htmlFor="empresa-nome-input"
                            className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5"
                          >
                            Nome da empresa
                          </label>
                          <input
                            id="empresa-nome-input"
                            type="text"
                            required
                            value={newCompanyName}
                            onChange={(e) => setNewCompanyName(e.target.value)}
                            placeholder="Nome da empresa (ex.: Empresa do Thales)"
                            className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-gray-500 focus:outline-none focus:border-indigo-500 dark:focus:border-indigo-400"
                          />
                        </div>
                        <div className="md:col-span-4">
                          <label
                            htmlFor="empresa-admin-email-input"
                            className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5"
                          >
                            Gmail do Administrador Principal (opcional)
                          </label>
                          <input
                            id="empresa-admin-email-input"
                            type="email"
                            value={newCompanyOwnerEmail}
                            onChange={(e) => setNewCompanyOwnerEmail(e.target.value)}
                            placeholder="Gmail do Administrador Principal (opcional)"
                            className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-gray-500 focus:outline-none focus:border-indigo-500 dark:focus:border-indigo-400"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label
                            htmlFor="empresa-admin-nome-input"
                            className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5"
                          >
                            Nome do Admin
                          </label>
                          <input
                            id="empresa-admin-nome-input"
                            type="text"
                            value={newCompanyOwnerName}
                            onChange={(e) => setNewCompanyOwnerName(e.target.value)}
                            placeholder="Nome do Admin"
                            className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-gray-500 focus:outline-none focus:border-indigo-500 dark:focus:border-indigo-400"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <button
                            type="submit"
                            disabled={creatingCompany}
                            className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                          >
                            <i className="fa-solid fa-plus" />{' '}
                            {creatingCompany ? 'Criando...' : 'Criar Empresa'}
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#0B0C0E]/60 divide-y divide-slate-200 dark:divide-white/10 overflow-hidden">
                      {isMaster && (
                        <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <i className="fa-solid fa-crown text-amber-500 dark:text-amber-400 text-sm shrink-0" />
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                Meu Ambiente Pessoal (Master)
                              </p>
                              <p className="text-xs text-slate-500 dark:text-gray-400 truncate">
                                Exclusivo de {BOOTSTRAP_MASTER_EMAILS.join(', ')} — invisível para clientes
                              </p>
                            </div>
                          </div>
                          {activeTenantId === INDIVIDUAL_TENANT_ID ? (
                            <span className="px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-400 text-xs font-bold shrink-0">
                              Em uso agora
                            </span>
                          ) : (
                            onSwitchTenant && (
                              <button
                                type="button"
                                onClick={() => onSwitchTenant(INDIVIDUAL_TENANT_ID)}
                                className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 dark:border-transparent dark:text-white text-xs font-semibold transition cursor-pointer shrink-0"
                              >
                                Acessar
                              </button>
                            )
                          )}
                        </div>
                      )}

                      {visibleCompanies.length === 0 ? (
                        <div className="px-4 py-5 text-center text-xs sm:text-sm text-slate-500 dark:text-gray-400">
                          Nenhuma empresa criada ainda. Preencha o nome acima e o Gmail do administrador principal para começar.
                        </div>
                      ) : (
                        visibleCompanies.map((company) => {
                          const isCurrent = activeTenantId === company.id;
                          const isConfirmingDelete = confirmDeleteCompanyId === company.id;
                          return (
                            <div
                              key={company.id}
                              className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-600 dark:bg-indigo-500/15 dark:border-indigo-500/30 dark:text-indigo-300 flex items-center justify-center shrink-0">
                                  <i className="fa-solid fa-store text-xs" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                    {company.name}
                                  </p>
                                  <p className="text-xs text-slate-500 dark:text-gray-400 truncate">
                                    {company.ownerEmail
                                      ? `Admin Principal: ${
                                          company.ownerName ? `${company.ownerName} · ` : ''
                                        }${company.ownerEmail}`
                                      : 'Banco isolado ativo'}
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <span
                                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                                    company.suspended
                                      ? 'bg-red-50 border-red-200 text-red-700 dark:bg-red-500/15 dark:border-red-500/30 dark:text-red-400'
                                      : 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-400'
                                  }`}
                                >
                                  {company.suspended ? 'Suspensa' : 'Ativo'}
                                </span>

                                <button
                                  type="button"
                                  onClick={() => void handleCopyCompanyLink(company.id, company.name)}
                                  title="Copiar link exclusivo de agendamento desta empresa"
                                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 dark:bg-white/5 dark:hover:bg-white/10 dark:border-white/10 dark:text-gray-200 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                                >
                                  <i className="fa-solid fa-link brand-text" /> Copiar Link
                                </button>

                                {isCurrent ? (
                                  <span className="px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-400 text-xs font-bold">
                                    Em uso agora
                                  </span>
                                ) : (
                                  isMaster &&
                                  onSwitchTenant && (
                                    <button
                                      type="button"
                                      onClick={() => onSwitchTenant(company.id)}
                                      className="px-3.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-600 border border-indigo-200 text-indigo-700 hover:text-white dark:bg-indigo-500/20 dark:hover:bg-indigo-500 dark:border-indigo-500/40 dark:text-indigo-200 dark:hover:text-white text-xs font-semibold transition cursor-pointer"
                                    >
                                      Acessar
                                    </button>
                                  )
                                )}

                                {isMaster && onToggleCompanySuspended && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void onToggleCompanySuspended(
                                        company.id,
                                        !company.suspended
                                      )
                                    }
                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer border ${
                                      company.suspended
                                        ? 'bg-emerald-50 hover:bg-emerald-600 border-emerald-200 text-emerald-700 hover:text-white dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 dark:border-emerald-500/30 dark:text-emerald-300'
                                        : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700 dark:bg-white/5 dark:hover:bg-white/10 dark:border-white/10 dark:text-gray-300 dark:hover:text-white'
                                    }`}
                                  >
                                    {company.suspended ? 'Reativar' : 'Suspender'}
                                  </button>
                                )}

                                {isMaster &&
                                  onDeleteCompany &&
                                  (isConfirmingDelete ? (
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          void onDeleteCompany(company.id);
                                          setConfirmDeleteCompanyId(null);
                                        }}
                                        className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition cursor-pointer"
                                      >
                                        Confirmar Exclusão
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteCompanyId(null)}
                                        className="px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 dark:text-gray-300 text-xs font-semibold transition cursor-pointer"
                                      >
                                        Cancelar
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteCompanyId(company.id)}
                                      title="Excluir empresa"
                                      className="w-8 h-8 rounded-lg bg-red-50 hover:bg-red-600 text-red-600 hover:text-white dark:bg-red-500/10 dark:hover:bg-red-500 dark:text-red-400 dark:hover:text-white flex items-center justify-center transition cursor-pointer"
                                    >
                                      <i className="fa-solid fa-trash-can text-xs" />
                                    </button>
                                  ))}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Card 2: Usuários Gmail por Empresa */}
                  <div className="card-surface rounded-2xl p-5 sm:p-6 space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="flex items-start gap-3.5">
                        <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-400 flex items-center justify-center shrink-0">
                          <i className="fa-solid fa-envelope-circle-check text-lg" />
                        </div>
                        <div>
                          <h3 className="font-bold text-base text-slate-900 dark:text-white">
                            Usuários Gmail por Empresa
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">
                            Vincule cada Gmail à empresa correta e defina se é Administrador Principal ou Usuário Secundário.
                          </p>
                        </div>
                      </div>

                      <div>
                        <label htmlFor="filtro-usuarios-empresa" className="sr-only">
                          Filtrar usuários por empresa
                        </label>
                        <select
                          id="filtro-usuarios-empresa"
                          value={userCompanyFilter}
                          onChange={(e) => setUserCompanyFilter(e.target.value)}
                          className="bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 dark:focus:border-emerald-400"
                        >
                          {isMaster ? (
                            <>
                              <option value="all">Todas ({visibleUsers.length})</option>
                              <option value={INDIVIDUAL_TENANT_ID}>Individual</option>
                              {visibleCompanies.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </>
                          ) : (
                            <option value={accessProfile?.companyId || ''}>
                              {accessProfile?.companyName || 'Minha Empresa'} ({visibleUsers.length})
                            </option>
                          )}
                        </select>
                      </div>
                    </div>

                    <form
                      onSubmit={(e) => void handleSaveAccessUserSubmit(e)}
                      className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
                    >
                      <div className="md:col-span-3">
                        <label
                          htmlFor="usuario-gmail-input"
                          className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5"
                        >
                          E-mail Gmail
                        </label>
                        <input
                          id="usuario-gmail-input"
                          type="email"
                          required
                          value={newUserEmail}
                          onChange={(e) => setNewUserEmail(e.target.value)}
                          placeholder="ex.: cliente@gmail.com"
                          className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-gray-500 focus:outline-none focus:border-emerald-500 dark:focus:border-emerald-400"
                        />
                      </div>

                      <div className="md:col-span-3">
                        <label
                          htmlFor="usuario-nome-input"
                          className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5"
                        >
                          Nome / identificação
                        </label>
                        <input
                          id="usuario-nome-input"
                          type="text"
                          required
                          value={newUserName}
                          onChange={(e) => setNewUserName(e.target.value)}
                          placeholder="Nome / identificação"
                          className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-gray-500 focus:outline-none focus:border-emerald-500 dark:focus:border-emerald-400"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label
                          htmlFor="usuario-empresa-select"
                          className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5"
                        >
                          Empresa
                        </label>
                        <select
                          id="usuario-empresa-select"
                          value={isMaster ? newUserCompanyId : accessProfile?.companyId || ''}
                          disabled={!isMaster}
                          onChange={(e) => setNewUserCompanyId(e.target.value)}
                          className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3 py-2.5 text-sm text-slate-900 dark:text-white disabled:opacity-70 focus:outline-none focus:border-emerald-500 dark:focus:border-emerald-400"
                        >
                          {isMaster && <option value={INDIVIDUAL_TENANT_ID}>Individual</option>}
                          {visibleCompanies.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="md:col-span-2">
                        <label
                          htmlFor="usuario-papel-select"
                          className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5"
                        >
                          Nível de Acesso
                        </label>
                        <select
                          id="usuario-papel-select"
                          value={isMaster ? newUserRole : 'secundario'}
                          disabled={!isMaster}
                          onChange={(e) => setNewUserRole(e.target.value as CompanyUserRole)}
                          className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3 py-2.5 text-sm text-slate-900 dark:text-white disabled:opacity-70 focus:outline-none focus:border-emerald-500 dark:focus:border-emerald-400"
                        >
                          <option value="secundario">Secundário</option>
                          {isMaster && (
                            <option value="principal">Administrador Principal</option>
                          )}
                        </select>
                      </div>

                      <div className="md:col-span-2">
                        <button
                          type="submit"
                          disabled={savingAccessUser}
                          className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                        >
                          <i className="fa-solid fa-plus" />{' '}
                          {savingAccessUser ? 'Liberando...' : 'Liberar'}
                        </button>
                      </div>
                    </form>

                    <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#0B0C0E]/60 divide-y divide-slate-200 dark:divide-white/10 overflow-hidden">
                      {isMaster &&
                        (userCompanyFilter === 'all' ||
                          userCompanyFilter === INDIVIDUAL_TENANT_ID) &&
                        BOOTSTRAP_MASTER_EMAILS.map((masterEmail) => (
                          <div
                            key={masterEmail}
                            className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <i className="fa-solid fa-crown text-amber-500 dark:text-amber-400 text-sm shrink-0" />
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                  {masterEmail}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-gray-400 truncate">
                                  Proprietário Master (Bootstrap) — invisível nas listas dos clientes
                                </p>
                              </div>
                            </div>
                            <span className="px-3 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 dark:bg-indigo-500/15 dark:border-indigo-500/30 dark:text-indigo-300 text-xs font-bold shrink-0">
                              Master
                            </span>
                          </div>
                        ))}

                      {filteredAccessUsers.length === 0 ? (
                        <div className="px-4 py-5 text-center text-xs sm:text-sm text-slate-500 dark:text-gray-400">
                          Nenhum e-mail encontrado neste filtro.
                        </div>
                      ) : (
                        filteredAccessUsers.map((userItem) => {
                          const resolvedCompanyName =
                            userItem.companyId === INDIVIDUAL_TENANT_ID
                              ? 'Individual'
                              : companies.find((c) => c.id === userItem.companyId)?.name ||
                                userItem.companyName;
                          const canDelete =
                            Boolean(onDeleteAccessUser) &&
                            (isMaster ||
                              (userItem.role === 'secundario' &&
                                userItem.email.toLowerCase() !==
                                  (cloudUserEmail || '').toLowerCase()));
                          const isConfirmingRemove =
                            confirmDeleteUserEmail === userItem.email;

                          return (
                            <div
                              key={userItem.email}
                              className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-600 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300 flex items-center justify-center shrink-0">
                                  <i className="fa-solid fa-user-check text-xs" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                    {userItem.email}
                                  </p>
                                  <p className="text-xs text-slate-500 dark:text-gray-400 truncate">
                                    {userItem.name} ·{' '}
                                    <span className="text-slate-700 dark:text-gray-300 font-medium">
                                      {resolvedCompanyName}
                                    </span>
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <span
                                  className={`px-3 py-1 rounded-lg text-xs font-bold border ${
                                    userItem.role === 'principal'
                                      ? 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-300'
                                      : 'bg-white border-slate-200 text-slate-700 dark:bg-white/5 dark:border-white/10 dark:text-gray-300'
                                  }`}
                                >
                                  {userItem.role === 'principal'
                                    ? 'Administrador Principal'
                                    : 'Secundário'}
                                </span>

                                <span
                                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                                    userItem.suspended
                                      ? 'bg-red-50 border-red-200 text-red-700 dark:bg-red-500/15 dark:border-red-500/30 dark:text-red-400'
                                      : 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-400'
                                  }`}
                                >
                                  {userItem.suspended ? 'Suspenso' : 'Ativo'}
                                </span>

                                {onToggleAccessUserSuspended && canDelete && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void onToggleAccessUserSuspended(
                                        userItem.email,
                                        !userItem.suspended
                                      )
                                    }
                                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer border ${
                                      userItem.suspended
                                        ? 'bg-emerald-50 hover:bg-emerald-600 border-emerald-200 text-emerald-700 hover:text-white dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 dark:border-emerald-500/30 dark:text-emerald-300'
                                        : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700 dark:bg-white/5 dark:hover:bg-white/10 dark:border-white/10 dark:text-gray-300 dark:hover:text-white'
                                    }`}
                                  >
                                    {userItem.suspended ? 'Reativar' : 'Suspender'}
                                  </button>
                                )}

                                {canDelete &&
                                  (isConfirmingRemove ? (
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          void onDeleteAccessUser?.(userItem.email);
                                          setConfirmDeleteUserEmail(null);
                                        }}
                                        className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition cursor-pointer"
                                      >
                                        Remover
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteUserEmail(null)}
                                        className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 dark:text-gray-300 text-xs font-semibold transition cursor-pointer"
                                      >
                                        Cancelar
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteUserEmail(userItem.email)}
                                      title="Remover acesso deste Gmail"
                                      className="w-8 h-8 rounded-lg bg-red-50 hover:bg-red-600 text-red-600 hover:text-white dark:bg-red-500/10 dark:hover:bg-red-500 dark:text-red-400 dark:hover:text-white flex items-center justify-center transition cursor-pointer"
                                    >
                                      <i className="fa-solid fa-trash-can text-xs" />
                                    </button>
                                  ))}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Card 3: Administradores da Plataforma (Master) */}
                  {isMaster && (
                    <div className="card-surface rounded-2xl p-5 sm:p-6 space-y-5">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="flex items-start gap-3.5">
                          <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-400 flex items-center justify-center shrink-0">
                            <i className="fa-solid fa-shield-halved text-lg" />
                          </div>
                          <div>
                            <h3 className="font-bold text-base text-slate-900 dark:text-white">
                              Administradores da Plataforma (Master)
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5 max-w-3xl">
                              Delegue acesso global de gestão da plataforma a sócios ou equipe técnica sem depender apenas da variável de ambiente.
                            </p>
                          </div>
                        </div>
                        <span className="px-3 py-1 rounded-full bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-600 dark:bg-white/5 dark:border-white/10 dark:text-gray-300 tabular-nums shrink-0">
                          {BOOTSTRAP_MASTER_EMAILS.length + platformMasters.length} Master(s)
                        </span>
                      </div>

                      <form
                        onSubmit={(e) => void handleAddMasterSubmit(e)}
                        className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
                      >
                        <div className="md:col-span-5">
                          <label
                            htmlFor="master-email-input"
                            className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5"
                          >
                            E-mail Google do novo Master
                          </label>
                          <input
                            id="master-email-input"
                            type="email"
                            required
                            value={newMasterEmail}
                            onChange={(e) => setNewMasterEmail(e.target.value)}
                            placeholder="E-mail Google do novo Master"
                            className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-gray-500 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
                          />
                        </div>

                        <div className="md:col-span-4">
                          <label
                            htmlFor="master-name-input"
                            className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5"
                          >
                            Nome / função (ex.: Sócio, CTO)
                          </label>
                          <input
                            id="master-name-input"
                            type="text"
                            value={newMasterName}
                            onChange={(e) => setNewMasterName(e.target.value)}
                            placeholder="Nome / função (ex.: Sócio, CTO)"
                            className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-gray-500 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
                          />
                        </div>

                        <div className="md:col-span-3">
                          <button
                            type="submit"
                            disabled={savingMaster}
                            className="w-full py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                          >
                            <i className="fa-solid fa-plus" />{' '}
                            {savingMaster ? 'Adicionando...' : 'Adicionar Master'}
                          </button>
                        </div>
                      </form>

                      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#0B0C0E]/60 divide-y divide-slate-200 dark:divide-white/10 overflow-hidden">
                        {/* Proprietários Bootstrap Permanentes */}
                        {BOOTSTRAP_MASTER_EMAILS.map((masterEmail) => (
                          <div
                            key={masterEmail}
                            className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <i className="fa-solid fa-crown text-amber-500 dark:text-amber-400 text-sm shrink-0" />
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                  {masterEmail}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-gray-400 truncate">
                                  Proprietário Bootstrap (permanente)
                                </p>
                              </div>
                            </div>
                            <span className="px-3 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-300 text-xs font-bold shrink-0">
                              Bootstrap
                            </span>
                          </div>
                        ))}

                        {platformMasters.map((masterItem) => {
                          const isConfirmingDelete = confirmDeleteMasterEmail === masterItem.email;
                          const isSelf =
                            masterItem.email.toLowerCase() ===
                            (cloudUserEmail || '').toLowerCase();

                          return (
                            <div
                              key={masterItem.email}
                              className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 text-amber-600 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-400 flex items-center justify-center shrink-0">
                                  <i className="fa-solid fa-circle-check text-xs" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                    {masterItem.email}
                                  </p>
                                  <p className="text-xs text-slate-500 dark:text-gray-400 truncate">
                                    {masterItem.name &&
                                    masterItem.name !== 'Master da Plataforma'
                                      ? `${masterItem.name} · Master da Plataforma`
                                      : 'Master da Plataforma'}
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <span
                                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                                    masterItem.active
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-400'
                                      : 'bg-red-50 border-red-200 text-red-700 dark:bg-red-500/15 dark:border-red-500/30 dark:text-red-400'
                                  }`}
                                >
                                  {masterItem.active ? 'Ativo' : 'Suspenso'}
                                </span>

                                {!isSelf && onTogglePlatformMasterActive && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void onTogglePlatformMasterActive(
                                        masterItem.email,
                                        !masterItem.active
                                      )
                                    }
                                    className="px-3 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 dark:bg-white/5 dark:hover:bg-white/10 dark:border-white/10 dark:text-gray-300 dark:hover:text-white text-xs font-semibold transition cursor-pointer"
                                  >
                                    {masterItem.active ? 'Suspender' : 'Reativar'}
                                  </button>
                                )}

                                {!isSelf &&
                                  onDeletePlatformMaster &&
                                  (isConfirmingDelete ? (
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          void onDeletePlatformMaster(masterItem.email);
                                          setConfirmDeleteMasterEmail(null);
                                        }}
                                        className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition cursor-pointer"
                                      >
                                        Remover
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteMasterEmail(null)}
                                        className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 dark:text-gray-300 text-xs font-semibold transition cursor-pointer"
                                      >
                                        Cancelar
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmDeleteMasterEmail(masterItem.email)
                                      }
                                      title="Remover Master da Plataforma"
                                      className="w-8 h-8 rounded-lg bg-red-50 hover:bg-red-600 text-red-600 hover:text-white dark:bg-red-500/10 dark:hover:bg-red-500 dark:text-red-400 dark:hover:text-white flex items-center justify-center transition cursor-pointer"
                                    >
                                      <i className="fa-solid fa-trash-can text-xs" />
                                    </button>
                                  ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ABA: CONFIGURAÇÕES */}
          {activeTab === 'configuracoes' && isOwnerRole && (
            <div id="tab-configuracoes" className="admin-tab space-y-6 fade-in">
              <form onSubmit={handleSettingsSubmit} className="space-y-6">
                {/* Identidade Visual e Logomarca */}
                <div className="card-surface rounded-2xl p-6 space-y-5">
                  <h3 className="font-bold text-lg text-slate-900 dark:text-white border-b border-slate-200 dark:border-white/10 pb-3 flex items-center gap-2">
                    <i className="fa-solid fa-store brand-text" /> Identidade da Barbearia &amp;
                    Logomarca
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-2">
                        Logomarca
                      </label>
                      <div className="border-2 border-dashed border-slate-300 dark:border-white/15 rounded-2xl p-4 text-center hover:border-[var(--brand-primary)] transition">
                        {settingsForm.logo ? (
                          <img
                            id="settings-logo-preview"
                            src={settingsForm.logo}
                            alt="Logo"
                            referrerPolicy="no-referrer"
                            className="w-24 h-24 object-cover rounded-xl mx-auto mb-3 border border-slate-200 dark:border-white/10"
                          />
                        ) : (
                          <div
                            id="settings-logo-placeholder"
                            className="w-20 h-20 rounded-xl gold-gradient flex items-center justify-center text-2xl mx-auto mb-3"
                          >
                            <i className="fa-solid fa-scissors" />
                          </div>
                        )}
                        <input
                          ref={logoInputRef}
                          type="file"
                          id="settings-logo-file"
                          accept="image/*"
                          onChange={handleLogoUpload}
                          className="hidden"
                        />
                        <div className="flex flex-wrap justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => logoInputRef.current?.click()}
                            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 text-xs font-semibold dark:text-white cursor-pointer"
                          >
                            Escolher Imagem
                          </button>
                          {settingsForm.logo && (
                            <button
                              type="button"
                              id="btn-extract-logo-palette"
                              disabled={extractingPalette}
                              onClick={() => void handleExtractPaletteFromCurrentLogo()}
                              className="px-3 py-1.5 rounded-lg brand-pill hover:brightness-110 disabled:opacity-60 text-xs font-semibold cursor-pointer flex items-center gap-1"
                            >
                              <i className="fa-solid fa-wand-magic-sparkles" />{' '}
                              {extractingPalette ? 'Extraindo...' : 'Extrair Paleta'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSettingsForm((prev) => ({ ...prev, logo: '' }))}
                            className="px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-500/15 dark:hover:bg-red-500/25 text-xs font-semibold dark:text-red-400 cursor-pointer"
                          >
                            Remover
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5">
                          Nome da Barbearia *
                        </label>
                        <input
                          type="text"
                          id="set-shop-name"
                          required
                          value={settingsForm.name}
                          onChange={(e) =>
                            setSettingsForm((prev) => ({ ...prev, name: e.target.value }))
                          }
                          className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white brand-focus"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5">
                          WhatsApp Oficial *
                        </label>
                        <input
                          type="text"
                          id="set-shop-phone"
                          required
                          placeholder="5538999999999"
                          value={settingsForm.phone}
                          onChange={(e) =>
                            setSettingsForm((prev) => ({ ...prev, phone: e.target.value }))
                          }
                          className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white brand-focus"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5">
                          Slogan / Subtítulo
                        </label>
                        <input
                          type="text"
                          id="set-shop-slogan"
                          value={settingsForm.slogan}
                          onChange={(e) =>
                            setSettingsForm((prev) => ({ ...prev, slogan: e.target.value }))
                          }
                          className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white brand-focus"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Aparência, Modo Claro/Escuro & Paleta da Marca */}
                <div id="settings-appearance-card" className="card-surface rounded-2xl p-6 space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
                    <div>
                      <h3 className="font-bold text-lg text-slate-900 dark:text-white flex items-center gap-2">
                        <i className="fa-solid fa-palette brand-text" /> Aparência, Modo Claro/Escuro &amp; Paleta da Marca
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">
                        Alterne entre modo claro e escuro e gere uma paleta personalizada automaticamente a partir da sua logomarca.
                      </p>
                    </div>
                    <button
                      type="button"
                      id="btn-reset-default-palette"
                      onClick={handleResetDefaultPalette}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 dark:text-gray-200 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5"
                    >
                      <i className="fa-solid fa-rotate-left" /> Restaurar Dourado Padrão
                    </button>
                  </div>

                  {/* Seletor de Modo Claro / Escuro */}
                  <div className="space-y-2.5">
                    <span className="block text-xs font-semibold text-slate-600 dark:text-gray-400">
                      Modo de Exibição (Tema do Sistema &amp; Portal do Cliente)
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        id="btn-theme-light"
                        onClick={() => {
                          setSettingsForm((prev) => ({ ...prev, themeMode: 'light' }));
                          onPreviewAppearance?.({ themeMode: 'light' });
                        }}
                        className={`p-4 rounded-xl border text-left flex items-center gap-3.5 transition cursor-pointer ${
                          (settingsForm.themeMode || themeMode) === 'light'
                            ? 'brand-card-selected'
                            : 'app-inset hover:opacity-90'
                        }`}
                      >
                        <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center text-lg shrink-0">
                          <i className="fa-solid fa-sun" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-bold text-sm text-slate-900 dark:text-white">Modo Claro</p>
                            {(settingsForm.themeMode || themeMode) === 'light' && (
                              <span className="px-2 py-0.5 rounded-md brand-pill text-[10px] font-bold">
                                Selecionado
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">
                            Fundo limpo e claro para uso diurno em recepção e computador.
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        id="btn-theme-dark"
                        onClick={() => {
                          setSettingsForm((prev) => ({ ...prev, themeMode: 'dark' }));
                          onPreviewAppearance?.({ themeMode: 'dark' });
                        }}
                        className={`p-4 rounded-xl border text-left flex items-center gap-3.5 transition cursor-pointer ${
                          (settingsForm.themeMode || themeMode) === 'dark'
                            ? 'brand-card-selected'
                            : 'app-inset hover:opacity-90'
                        }`}
                      >
                        <div className="w-10 h-10 rounded-xl bg-slate-800 text-amber-400 flex items-center justify-center text-lg shrink-0">
                          <i className="fa-solid fa-moon" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-bold text-sm text-slate-900 dark:text-white">Modo Escuro</p>
                            {(settingsForm.themeMode || themeMode) === 'dark' && (
                              <span className="px-2 py-0.5 rounded-md brand-pill text-[10px] font-bold">
                                Selecionado
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">
                            Visual noturno de alto contraste para ambientes com pouca luz.
                          </p>
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Paleta Extraída da Logomarca */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="block text-xs font-semibold text-slate-600 dark:text-gray-400">
                          Paleta Extraída da Logomarca
                        </span>
                        <p className="text-[11px] text-slate-500 dark:text-gray-400">
                          Clique em uma cor para aplicá-la como Cor Principal (ou use &quot;2ª&quot; para definir a Cor Secundária).
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleExtractPaletteFromCurrentLogo()}
                        disabled={!settingsForm.logo || extractingPalette}
                        className="px-3.5 py-1.5 rounded-xl gold-gradient disabled:opacity-50 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <i className="fa-solid fa-wand-magic-sparkles" />
                        {extractingPalette ? 'Analisando Logomarca...' : 'Gerar Paleta da Logomarca'}
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-3">
                      {(settingsForm.brandPalette && settingsForm.brandPalette.length > 0
                        ? settingsForm.brandPalette
                        : [DEFAULT_BRAND_PRIMARY, DEFAULT_BRAND_SECONDARY]
                      ).map((swatchHex, idx) => {
                        const normHex = normalizeHexColor(swatchHex, DEFAULT_BRAND_PRIMARY);
                        const isPrimary =
                          normalizeHexColor(settingsForm.brandPrimary, DEFAULT_BRAND_PRIMARY) ===
                          normHex;
                        const isSecondary =
                          normalizeHexColor(
                            settingsForm.brandSecondary,
                            DEFAULT_BRAND_SECONDARY
                          ) === normHex;
                        return (
                          <div
                            key={`${normHex}_${idx}`}
                            className={`p-2 rounded-xl border flex items-center gap-2.5 transition ${
                              isPrimary || isSecondary ? 'brand-card-selected' : 'app-inset'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                const derivedSec = deriveSecondaryColor(normHex);
                                setSettingsForm((prev) => ({
                                  ...prev,
                                  brandPrimary: normHex,
                                  brandSecondary: derivedSec,
                                }));
                                onPreviewAppearance?.({
                                  brandPrimary: normHex,
                                  brandSecondary: derivedSec,
                                });
                              }}
                              title={`Definir ${normHex} como Cor Principal`}
                              className="flex items-center gap-2 cursor-pointer"
                            >
                              <span
                                className="w-7 h-7 rounded-lg border border-black/15 dark:border-white/20 shadow-sm shrink-0"
                                style={{ backgroundColor: normHex }}
                              />
                              <span className="text-xs font-mono font-bold text-slate-800 dark:text-gray-200 uppercase">
                                {normHex}
                              </span>
                            </button>
                            {isPrimary && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-[10px] font-bold">
                                1ª Cor
                              </span>
                            )}
                            {!isPrimary && isSecondary && (
                              <span className="px-1.5 py-0.5 rounded brand-pill text-[10px] font-bold">
                                2ª Cor
                              </span>
                            )}
                            {!isPrimary && !isSecondary && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSettingsForm((prev) => ({
                                    ...prev,
                                    brandSecondary: normHex,
                                  }));
                                  onPreviewAppearance?.({ brandSecondary: normHex });
                                }}
                                title={`Definir ${normHex} como Cor Secundária`}
                                className="px-1.5 py-0.5 rounded bg-slate-200 hover:bg-slate-300 text-slate-700 dark:bg-white/10 dark:hover:bg-white/20 dark:text-gray-300 text-[10px] font-bold cursor-pointer"
                              >
                                Usar 2ª
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Personalização Manual & Preview */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
                    <div className="p-4 rounded-xl app-inset flex items-center justify-between gap-3">
                      <div>
                        <label
                          htmlFor="set-brand-primary"
                          className="block text-xs font-bold text-slate-800 dark:text-white"
                        >
                          Cor Principal
                        </label>
                        <p className="text-[11px] text-slate-500 dark:text-gray-400 font-mono uppercase">
                          {normalizeHexColor(settingsForm.brandPrimary, DEFAULT_BRAND_PRIMARY)}
                        </p>
                      </div>
                      <input
                        id="set-brand-primary"
                        type="color"
                        value={normalizeHexColor(settingsForm.brandPrimary, DEFAULT_BRAND_PRIMARY)}
                        onChange={(e) => {
                          const val = normalizeHexColor(e.target.value, DEFAULT_BRAND_PRIMARY);
                          setSettingsForm((prev) => ({ ...prev, brandPrimary: val }));
                          onPreviewAppearance?.({ brandPrimary: val });
                        }}
                        className="w-12 h-10 rounded-lg border border-slate-300 dark:border-white/20 cursor-pointer bg-transparent p-0.5"
                      />
                    </div>

                    <div className="p-4 rounded-xl app-inset flex items-center justify-between gap-3">
                      <div>
                        <label
                          htmlFor="set-brand-secondary"
                          className="block text-xs font-bold text-slate-800 dark:text-white"
                        >
                          Cor Secundária (Degradê)
                        </label>
                        <p className="text-[11px] text-slate-500 dark:text-gray-400 font-mono uppercase">
                          {normalizeHexColor(
                            settingsForm.brandSecondary,
                            DEFAULT_BRAND_SECONDARY
                          )}
                        </p>
                      </div>
                      <input
                        id="set-brand-secondary"
                        type="color"
                        value={normalizeHexColor(
                          settingsForm.brandSecondary,
                          DEFAULT_BRAND_SECONDARY
                        )}
                        onChange={(e) => {
                          const val = normalizeHexColor(e.target.value, DEFAULT_BRAND_SECONDARY);
                          setSettingsForm((prev) => ({ ...prev, brandSecondary: val }));
                          onPreviewAppearance?.({ brandSecondary: val });
                        }}
                        className="w-12 h-10 rounded-lg border border-slate-300 dark:border-white/20 cursor-pointer bg-transparent p-0.5"
                      />
                    </div>

                    <div className="p-4 rounded-xl app-inset flex flex-col justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-gray-400 uppercase">
                        Pré-visualização ao vivo
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-3 py-1.5 rounded-lg gold-gradient text-xs font-bold">
                          Botão Principal
                        </span>
                        <span className="px-2.5 py-1 rounded-lg brand-pill text-xs font-bold">
                          Destaque
                        </span>
                        <span className="text-xs font-bold brand-text">Texto / Valor</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Endereço Completo */}
                <div className="card-surface rounded-2xl p-6 space-y-4">
                  <h3 className="font-bold text-lg text-slate-900 dark:text-white border-b border-slate-200 dark:border-white/10 pb-3 flex items-center gap-2">
                    <i className="fa-solid fa-location-dot brand-text" /> Endereço Completo
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5">
                        CEP
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type="text"
                          id="set-cep"
                          inputMode="numeric"
                          maxLength={9}
                          placeholder="00000-000"
                          value={settingsForm.cep}
                          onChange={(e) => {
                            const formatted = formatCepMask(e.target.value);
                            setSettingsForm((prev) => ({ ...prev, cep: formatted }));
                            const digits = formatted.replace(/\D/g, '');
                            if (digits.length === 8) {
                              void lookupAddressByCep(digits);
                            } else {
                              lastFetchedCepRef.current = '';
                              setCepFeedback(null);
                            }
                          }}
                          onBlur={() => {
                            const digits = settingsForm.cep.replace(/\D/g, '');
                            if (digits.length === 8) {
                              void lookupAddressByCep(digits);
                            }
                          }}
                          className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl pl-3.5 pr-9 py-2.5 text-sm text-slate-900 dark:text-white brand-focus tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => void lookupAddressByCep(settingsForm.cep, true)}
                          disabled={cepLoading}
                          title="Buscar endereço pelo CEP"
                          aria-label="Buscar endereço pelo CEP"
                          className="absolute right-2.5 text-slate-400 hover:text-slate-700 dark:text-gray-400 dark:hover:text-white transition cursor-pointer disabled:opacity-60"
                        >
                          <i
                            className={
                              cepLoading
                                ? 'fa-solid fa-spinner fa-spin text-xs'
                                : 'fa-solid fa-magnifying-glass text-xs'
                            }
                          />
                        </button>
                      </div>
                      {cepFeedback && (
                        <p
                          className={`mt-1 text-[11px] leading-tight ${
                            cepFeedback.type === 'ok'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {cepFeedback.message}
                        </p>
                      )}
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5">
                        Rua / Avenida
                      </label>
                      <input
                        type="text"
                        id="set-street"
                        value={settingsForm.street}
                        onChange={(e) =>
                          setSettingsForm((prev) => ({ ...prev, street: e.target.value }))
                        }
                        className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white brand-focus"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5">
                        Número
                      </label>
                      <input
                        type="text"
                        id="set-number"
                        value={settingsForm.number}
                        onChange={(e) =>
                          setSettingsForm((prev) => ({ ...prev, number: e.target.value }))
                        }
                        className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white brand-focus"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5">
                        Bairro
                      </label>
                      <input
                        type="text"
                        id="set-neighborhood"
                        value={settingsForm.neighborhood}
                        onChange={(e) =>
                          setSettingsForm((prev) => ({ ...prev, neighborhood: e.target.value }))
                        }
                        className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white brand-focus"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5">
                        Cidade
                      </label>
                      <input
                        type="text"
                        id="set-city"
                        value={settingsForm.city}
                        onChange={(e) =>
                          setSettingsForm((prev) => ({ ...prev, city: e.target.value }))
                        }
                        className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white brand-focus"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5">
                        Estado (UF)
                      </label>
                      <input
                        type="text"
                        id="set-state"
                        maxLength={2}
                        value={settingsForm.state}
                        onChange={(e) =>
                          setSettingsForm((prev) => ({ ...prev, state: e.target.value }))
                        }
                        className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white uppercase brand-focus"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1.5">
                        Link Google Maps
                      </label>
                      <input
                        type="url"
                        id="set-maps-url"
                        placeholder="https://maps.google.com/..."
                        value={settingsForm.mapsUrl}
                        onChange={(e) =>
                          setSettingsForm((prev) => ({ ...prev, mapsUrl: e.target.value }))
                        }
                        className="w-full bg-white dark:bg-[#0B0C0E] border border-slate-200 dark:border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white brand-focus"
                      />
                    </div>
                  </div>
                </div>

                {/* Dias e Horários de Funcionamento */}
                <div className="card-surface rounded-2xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
                    <h3 className="font-bold text-lg text-slate-900 dark:text-white flex items-center gap-2">
                      <i className="fa-solid fa-clock brand-text" /> Dias e Horários de
                      Funcionamento
                    </h3>
                    <button
                      type="button"
                      onClick={copyMondayToWeekdays}
                      className="text-xs brand-text hover:underline font-medium cursor-pointer"
                    >
                      Replicar Segunda para Ter–Sex
                    </button>
                  </div>
                  <div id="settings-hours-list" className="space-y-2.5">
                    {settingsForm.hours.map((h, idx) => (
                      <div
                        key={h.day}
                        className="p-3 rounded-xl app-inset flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm"
                      >
                        <label className="flex items-center gap-2.5 min-w-[150px] font-semibold text-slate-900 dark:text-white cursor-pointer">
                          <input
                            type="checkbox"
                            checked={h.open}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setSettingsForm((prev) => ({
                                ...prev,
                                hours: prev.hours.map((item, i) =>
                                  i === idx ? { ...item, open: checked } : item
                                ),
                              }));
                            }}
                            style={{ accentColor: 'var(--brand-primary)' }}
                            className="w-4 h-4"
                          />
                          <span>{h.day}</span>
                        </label>
                        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 text-xs w-full sm:w-auto">
                          <label className="flex flex-col gap-1 text-slate-500 dark:text-gray-400">
                            <span className="text-[11px]">Abertura</span>
                            <input
                              type="time"
                              value={h.start}
                              onChange={(e) => {
                                const val = e.target.value;
                                setSettingsForm((prev) => ({
                                  ...prev,
                                  hours: prev.hours.map((item, i) =>
                                    i === idx ? { ...item, start: val } : item
                                  ),
                                }));
                              }}
                              className="bg-white dark:bg-[#13151A] border border-slate-200 dark:border-white/15 rounded-lg px-2 py-1 text-slate-900 dark:text-white"
                            />
                          </label>
                          <label className="flex flex-col gap-1 text-slate-500 dark:text-gray-400">
                            <span className="text-[11px]">Fechamento</span>
                            <input
                              type="time"
                              value={h.end}
                              onChange={(e) => {
                                const val = e.target.value;
                                setSettingsForm((prev) => ({
                                  ...prev,
                                  hours: prev.hours.map((item, i) =>
                                    i === idx ? { ...item, end: val } : item
                                  ),
                                }));
                              }}
                              className="bg-white dark:bg-[#13151A] border border-slate-200 dark:border-white/15 rounded-lg px-2 py-1 text-slate-900 dark:text-white"
                            />
                          </label>
                          <label className="flex flex-col gap-1 text-slate-500 dark:text-gray-400">
                            <span className="text-[11px]">Início Almoço</span>
                            <input
                              type="time"
                              value={h.lunchStart}
                              onChange={(e) => {
                                const val = e.target.value;
                                setSettingsForm((prev) => ({
                                  ...prev,
                                  hours: prev.hours.map((item, i) =>
                                    i === idx ? { ...item, lunchStart: val } : item
                                  ),
                                }));
                              }}
                              className="bg-white dark:bg-[#13151A] border border-slate-200 dark:border-white/15 rounded-lg px-2 py-1 text-slate-900 dark:text-white"
                            />
                          </label>
                          <label className="flex flex-col gap-1 text-slate-500 dark:text-gray-400">
                            <span className="text-[11px]">Fim Almoço</span>
                            <input
                              type="time"
                              value={h.lunchEnd}
                              onChange={(e) => {
                                const val = e.target.value;
                                setSettingsForm((prev) => ({
                                  ...prev,
                                  hours: prev.hours.map((item, i) =>
                                    i === idx ? { ...item, lunchEnd: val } : item
                                  ),
                                }));
                              }}
                              className="bg-white dark:bg-[#13151A] border border-slate-200 dark:border-white/15 rounded-lg px-2 py-1 text-slate-900 dark:text-white"
                            />
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Sincronização na Nuvem */}
                <div className="card-surface rounded-2xl p-6 space-y-4">
                  <h3 className="font-bold text-lg text-slate-900 dark:text-white border-b border-slate-200 dark:border-white/10 pb-3 flex items-center gap-2">
                    <i className="fa-solid fa-cloud brand-text" /> Sincronização na Nuvem
                  </h3>
                  {isCloudConnected ? (
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="text-sm text-slate-900 dark:text-white font-semibold">
                          Conta conectada: <span className="brand-text">{cloudUserEmail}</span>
                        </p>
                        <p className="text-xs text-slate-500 dark:text-gray-400 mt-1">
                          Todos os agendamentos, clientes, contas bancárias, lançamentos e configurações são salvos automaticamente na nuvem.
                        </p>
                      </div>
                      {onForcePushLocalToCloud && (
                        <button
                          type="button"
                          onClick={() => void onForcePushLocalToCloud()}
                          className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 dark:text-white text-xs font-semibold transition cursor-pointer flex items-center gap-2"
                        >
                          <i className="fa-solid fa-cloud-arrow-up brand-text" />
                          Reenviar Dados para a Nuvem
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="text-sm text-slate-900 dark:text-white font-semibold">
                          Sincronização em nuvem desativada neste navegador
                        </p>
                        <p className="text-xs text-slate-500 dark:text-gray-400 mt-1">
                          Entre com sua conta Google autorizada para manter os dados sincronizados em todos os seus aparelhos.
                        </p>
                      </div>
                      {onConnectGoogleCloud && (
                        <button
                          type="button"
                          onClick={() => void onConnectGoogleCloud()}
                          className="px-4 py-2.5 rounded-xl gold-gradient font-bold text-xs transition cursor-pointer flex items-center gap-2"
                        >
                          <i className="fa-brands fa-google" /> Conectar Conta Google
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-6 py-3 rounded-xl gold-gradient font-bold text-sm shadow-lg hover:brightness-110 transition cursor-pointer"
                  >
                    <i className="fa-solid fa-floppy-disk mr-1.5" /> Salvar Todas as Configurações
                  </button>
                </div>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* Modais Auxiliares */}
      <NewBookingModal
        isOpen={showNewBookingModal}
        services={state.services}
        barbers={state.barbers}
        appointments={state.appointments}
        absences={state.absences}
        hours={state.settings.hours}
        defaultBarberId={newBookingDefaultBarberId}
        defaultDate={newBookingDefaultDate}
        editingAppointment={editingAppointment}
        onClose={() => {
          setShowNewBookingModal(false);
          setEditingAppointment(null);
          setNewBookingDefaultBarberId(undefined);
          setNewBookingDefaultDate(undefined);
        }}
        onSave={(data) => {
          onSaveBooking(data);
          setShowNewBookingModal(false);
          setEditingAppointment(null);
          setNewBookingDefaultBarberId(undefined);
          setNewBookingDefaultDate(undefined);
        }}
      />

      <CompleteAppointmentModal
        appointment={completingAppointment}
        barbers={state.barbers}
        bankAccounts={state.bankAccounts}
        onClose={() => setCompletingAppointment(null)}
        onConfirm={(appointmentId, payment, bankAccountId, finalPrice, commissionRate) => {
          onCompleteAppointment(appointmentId, payment, bankAccountId, finalPrice, commissionRate);
          setCompletingAppointment(null);
        }}
        onGoToCreateAccount={goToCreateBankAccount}
      />

      <BankAccountModal
        isOpen={bankAccountModalOpen}
        editingAccount={editingBankAccount}
        onClose={() => setBankAccountModalOpen(false)}
        onSave={(acc, isEdit) => {
          onSaveBankAccount(acc, isEdit);
          setBankAccountModalOpen(false);
        }}
      />

      <ExpenseModal
        isOpen={expenseModalOpen}
        editingExpense={editingExpense}
        bankAccounts={state.bankAccounts}
        categories={state.expenseCategories}
        onClose={() => setExpenseModalOpen(false)}
        onOpenCategoryManager={() => {
          setManageCategoriesDefaultKind('Despesa');
          setManageCategoriesModalOpen(true);
        }}
        onSave={(data) => {
          onSaveExpense(data);
          setExpenseModalOpen(false);
        }}
      />

      <ExpenseCategoryModal
        isOpen={categoryModalOpen}
        editingCategory={editingCategory}
        onClose={() => setCategoryModalOpen(false)}
        onSave={(newName, kind, oldName) =>
          oldName ? onEditCategory(oldName, newName, kind) : onAddCategory(newName, kind)
        }
      />

      <ExpenseCategoriesManagerModal
        isOpen={manageCategoriesModalOpen}
        incomeCategories={state.incomeCategories}
        expenseCategories={state.expenseCategories}
        defaultKind={manageCategoriesDefaultKind}
        onClose={() => setManageCategoriesModalOpen(false)}
        onAddCategory={onAddCategory}
        onEditCategory={onEditCategory}
        onDeleteCategory={onDeleteCategory}
      />

      <PayExpenseModal
        expense={payingExpense}
        bankAccounts={state.bankAccounts}
        onClose={() => setPayingExpense(null)}
        onConfirm={(expenseId, bankAccountId, paidDate) => {
          onPayExpense(expenseId, bankAccountId, paidDate);
          setPayingExpense(null);
        }}
        onGoToCreateAccount={goToCreateBankAccount}
      />

      <FinancialEntryModal
        isOpen={financialEntryModalOpen}
        editingEntry={editingFinancialEntry}
        bankAccounts={state.bankAccounts}
        incomeCategories={state.incomeCategories}
        expenseCategories={state.expenseCategories}
        onClose={() => setFinancialEntryModalOpen(false)}
        onOpenCategoryManager={(kind) => {
          setManageCategoriesDefaultKind(kind);
          setManageCategoriesModalOpen(true);
        }}
        onSave={(entry, isEdit) => {
          onSaveFinancialEntry(entry, isEdit);
          setFinancialEntryModalOpen(false);
        }}
        onGoToCreateAccount={goToCreateBankAccount}
      />

      <ServiceModal
        isOpen={serviceModalOpen}
        editingService={editingService}
        onClose={() => setServiceModalOpen(false)}
        onSave={(srv, isEdit) => {
          onSaveService(srv, isEdit);
          setServiceModalOpen(false);
        }}
      />

      <BarberModal
        isOpen={barberModalOpen}
        editingBarber={editingBarber}
        onClose={() => setBarberModalOpen(false)}
        onSave={async (data) => {
          await onSaveBarber(data);
          setBarberModalOpen(false);
        }}
      />

      <BarberScheduleModal
        barber={scheduleBarber}
        shopHours={state.settings.hours}
        onClose={() => setScheduleBarber(null)}
        onSave={(barberId, workHours) => {
          onSaveBarberSchedule(barberId, workHours);
          setScheduleBarber(null);
        }}
      />

      <ClientModal
        isOpen={clientModalOpen}
        editingClient={editingClient}
        onClose={() => {
          setClientModalOpen(false);
          setEditingClient(null);
        }}
        onSave={(client, isEdit) => {
          onSaveClient(client, isEdit);
          setClientModalOpen(false);
          setEditingClient(null);
        }}
      />

      <DeleteBarberModal
        barber={barberToDelete}
        allBarbers={state.barbers}
        appointments={state.appointments}
        onClose={() => setBarberToDelete(null)}
        onConfirm={(id, action) => {
          onConfirmDeleteBarber(id, action);
          setBarberToDelete(null);
        }}
      />

      <DeleteClientModal
        client={clientToDelete}
        onClose={() => setClientToDelete(null)}
        onConfirm={(id, mode) => {
          onConfirmDeleteClient(id, mode);
          setClientToDelete(null);
        }}
      />

      <AbsenceModal
        isOpen={absenceModalOpen}
        editingAbsence={editingAbsence}
        barbers={state.barbers}
        onClose={() => setAbsenceModalOpen(false)}
        onSave={(absence, isEdit) => {
          onSaveAbsence(absence, isEdit);
          setAbsenceModalOpen(false);
        }}
      />

      <BarberAppOnboardingModal
        isOpen={onboardingOpen}
        userEmail={cloudUserEmail}
        defaultShopName={userShopName || state.settings.name}
        defaultOwnerName={userDisplayName}
        defaultPhone={userPhone || state.settings.phone}
        onCompleteRegistration={async (data) => {
          if (onSaveFirstLoginContact) {
            await onSaveFirstLoginContact(data);
          }
        }}
        onSkipAll={handleSkipAllTutorial}
        onStartSpotlightTour={handleStartFieldTour}
      />

      <BarberAppFieldTourOverlay
        isOpen={fieldTourOpen}
        stepIndex={fieldTourStep}
        steps={visibleTourSteps}
        onPrev={() => setFieldTourStep((prev) => Math.max(0, prev - 1))}
        onNext={() =>
          setFieldTourStep((prev) => Math.min(visibleTourSteps.length - 1, prev + 1))
        }
        onFinish={handleSkipAllTutorial}
      />

      <GeminiHelpAssistant activeTab={activeTab} shopName={state.settings.name} />
    </div>
  );
}
