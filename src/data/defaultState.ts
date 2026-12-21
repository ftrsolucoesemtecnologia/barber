import {
  AppState,
  AppointmentItem,
  BankAccountItem,
  BarberAbsenceItem,
  BarberItem,
  DayHours,
  ExpenseItem,
  StaffUserItem,
  WhatsAppMessageType,
  WhatsAppSettings,
} from '../types/barber';

export const STORAGE_KEY = 'fsena_barber_app_v2';
export const AUTH_KEY = 'fsena_admin_auth';
export const STAFF_SESSION_KEY = 'fsena_staff_session_v1';
export const INDIVIDUAL_TENANT_ID = 'individual';

export function getTenantStorageKey(tenantId: string): string {
  if (!tenantId || tenantId === INDIVIDUAL_TENANT_ID) return STORAGE_KEY;
  return `${STORAGE_KEY}__${tenantId}`;
}

export function getTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const safeStorage = (() => {
  const mem: Record<string, string> = {};
  return {
    get(key: string): string | null {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return mem[key] ?? null;
      }
    },
    set(key: string, val: string): void {
      try {
        window.localStorage.setItem(key, val);
      } catch {
        mem[key] = val;
      }
    },
    remove(key: string): void {
      try {
        window.localStorage.removeItem(key);
      } catch {
        delete mem[key];
      }
    },
  };
})();

export const safeSession = (() => {
  const mem: Record<string, string> = {};
  return {
    get(key: string): string | null {
      try {
        return window.sessionStorage.getItem(key);
      } catch {
        return mem[key] ?? null;
      }
    },
    set(key: string, val: string): void {
      try {
        window.sessionStorage.setItem(key, val);
      } catch {
        mem[key] = val;
      }
    },
    remove(key: string): void {
      try {
        window.sessionStorage.removeItem(key);
      } catch {
        delete mem[key];
      }
    },
  };
})();

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

export async function hashStaffPassword(password: string, customSalt?: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  const saltBytes = customSalt
    ? fromHex(customSalt)
    : globalThis.crypto.getRandomValues(new Uint8Array(16));
  const saltHex = toHex(saltBytes);
  const encoded = new TextEncoder().encode(String(password));

  if (subtle) {
    const keyMaterial = await subtle.importKey('raw', encoded, 'PBKDF2', false, ['deriveBits']);
    const derived = await subtle.deriveBits(
      { name: 'PBKDF2', salt: saltBytes.buffer as ArrayBuffer, iterations: 10000, hash: 'SHA-256' },
      keyMaterial,
      256
    );
    return `pbkdf2$${saltHex}$${toHex(new Uint8Array(derived))}`;
  }

  return `pbkdf2$${saltHex}$${toHex(encoded)}`;
}

export async function verifyStaffPassword(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash) return false;
  if (storedHash.startsWith('pbkdf2$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const [, saltHex] = parts;
    const candidate = await hashStaffPassword(password, saltHex);
    return candidate === storedHash;
  }
  return false;
}

export function getDefaultHours(): DayHours[] {
  return [
    { day: 'Domingo', open: false, start: '09:00', end: '14:00', lunchStart: '', lunchEnd: '' },
    { day: 'Segunda-feira', open: true, start: '09:00', end: '19:00', lunchStart: '12:00', lunchEnd: '13:00' },
    { day: 'Terça-feira', open: true, start: '09:00', end: '19:00', lunchStart: '12:00', lunchEnd: '13:00' },
    { day: 'Quarta-feira', open: true, start: '09:00', end: '19:00', lunchStart: '12:00', lunchEnd: '13:00' },
    { day: 'Quinta-feira', open: true, start: '09:00', end: '20:00', lunchStart: '12:00', lunchEnd: '13:00' },
    { day: 'Sexta-feira', open: true, start: '09:00', end: '20:00', lunchStart: '12:00', lunchEnd: '13:00' },
    { day: 'Sábado', open: true, start: '08:00', end: '18:00', lunchStart: '12:00', lunchEnd: '13:00' },
  ];
}

export function getDefaultWhatsAppSettings(): WhatsAppSettings {
  return {
    simulationMode: true,
    autoProcess: false,
    reminderHoursBefore: 2,
  };
}

// Pre-computed PBKDF2 hashes for initial local demo staff accounts (PIN padrão: 1234)
// Users can reset passwords any time in the Equipe & Acessos UI.
const DEFAULT_DEMO_PIN_HASH =
  'pbkdf2$73656e61626172626572323032367361$556f89f2e1743c09d6e4a8c57bc28816f101b332cc8305de8115f63150e23368';

export function getDefaultStaffUsers(): StaffUserItem[] {
  return [
    {
      id: 'st_owner',
      name: 'Fábio Sena (Proprietário)',
      username: 'admin',
      passwordHash: '',
      role: 'proprietario',
      active: true,
      barberId: 'b1',
    },
    {
      id: 'st_rec',
      name: 'Camila Martins (Recepção)',
      username: 'recepcao',
      passwordHash: '',
      role: 'recepcionista',
      active: true,
    },
    {
      id: 'st_b1',
      name: 'Fábio Sena',
      username: 'fabio',
      passwordHash: '',
      role: 'barbeiro',
      active: true,
      barberId: 'b1',
    },
    {
      id: 'st_b2',
      name: 'Lucas Andrade',
      username: 'lucas',
      passwordHash: '',
      role: 'barbeiro',
      active: true,
      barberId: 'b2',
    },
    {
      id: 'st_b3',
      name: 'Rafael Costa',
      username: 'rafael',
      passwordHash: '',
      role: 'barbeiro',
      active: true,
      barberId: 'b3',
    },
  ];
}

export { DEFAULT_DEMO_PIN_HASH };

export function getDefaultBankAccounts(): BankAccountItem[] {
  return [
    {
      id: 'bk1',
      name: 'Caixa da Barbearia',
      type: 'Dinheiro / Caixa',
      balance: 250,
    },
    {
      id: 'bk2',
      name: 'Nubank',
      type: 'Conta Corrente',
      balance: 1480,
    },
  ];
}

export function getDefaultExpenseCategories(): string[] {
  return [
    'Aluguel',
    'Energia / Água / Internet',
    'Produtos / Estoque',
    'Manutenção',
    'Impostos',
    'Comissões / Pessoal',
    'Outros',
  ];
}

export function getDefaultIncomeCategories(): string[] {
  return [
    'Venda de Produtos',
    'Serviço Extra',
    'Aporte / Depósito',
    'Receita Diversa',
  ];
}

export function getDefaultExpenses(todayStr: string): ExpenseItem[] {
  return [
    {
      id: 'ex1',
      description: 'Aluguel do Salão',
      category: 'Aluguel',
      amount: 1200,
      dueDate: todayStr,
      status: 'Pendente',
      notes: 'Vencimento mensal do imóvel',
    },
    {
      id: 'ex2',
      description: 'Reposição de Lâminas e Pomadas',
      category: 'Produtos / Estoque',
      amount: 185,
      dueDate: todayStr,
      status: 'Pago',
      paidDate: todayStr,
      bankAccountId: 'bk2',
      bankAccountName: 'Nubank',
      notes: 'Fornecedor local',
    },
  ];
}

export function createDefaultState(): AppState {
  const todayStr = getTodayStr();
  const hours = getDefaultHours();
  return {
    settings: {
      name: 'FSena Barber',
      slogan: 'Cortes clássicos, degradê e barboterapia premium',
      phone: '5538999999999',
      logo: '',
      cep: '39400-000',
      street: 'Av. Deputado Esteves Rodrigues',
      number: '1250',
      neighborhood: 'Centro',
      city: 'Montes Claros',
      state: 'MG',
      mapsUrl: '',
      adminUser: 'admin',
      adminPass: '1234',
      hours,
      themeMode: 'dark',
      brandPrimary: '#f59e0b',
      brandSecondary: '#b45309',
      brandPalette: ['#f59e0b', '#b45309'],
    },
    services: [
      { id: 's1', name: 'Corte Degradê / Social', price: 40, duration: 30, desc: 'Acabamento na navalha e finalização com pomada.' },
      { id: 's2', name: 'Barba Completa (Barboterapia)', price: 35, duration: 30, desc: 'Toalha quente, ozônio, óleo hidratante e alinhamento.' },
      { id: 's3', name: 'Combo Corte + Barba', price: 65, duration: 60, desc: 'O pacote completo com sobrancelha de cortesia.' },
      { id: 's4', name: 'Pezinho & Sobrancelha', price: 20, duration: 15, desc: 'Acabamento rápido e design na navalha.' },
    ],
    barbers: [
      { id: 'b1', name: 'Fábio Sena', role: 'Master Barber & Fundador', commission: 60, active: true },
      { id: 'b2', name: 'Lucas Andrade', role: 'Especialista em Degradê', commission: 50, active: true },
      { id: 'b3', name: 'Rafael Costa', role: 'Barboterapia & Clássicos', commission: 50, active: true },
    ],
    clients: [
      {
        id: 'c1',
        name: 'João Pedro Almeida',
        phone: '(38) 99812-3344',
        visits: 4,
        lastVisit: todayStr,
        whatsappConsent: true,
        whatsappConsentAt: todayStr,
      },
      {
        id: 'c2',
        name: 'Mateus Oliveira',
        phone: '(38) 99123-7788',
        visits: 2,
        lastVisit: todayStr,
        whatsappConsent: true,
        whatsappConsentAt: todayStr,
      },
    ],
    appointments: [
      {
        id: 'a1',
        clientId: 'c1',
        clientName: 'João Pedro Almeida',
        clientPhone: '(38) 99812-3344',
        serviceId: 's3',
        serviceName: 'Combo Corte + Barba',
        price: 65,
        finalPrice: 65,
        commissionRate: 60,
        commissionAmount: 39,
        duration: 60,
        barberId: 'b1',
        barberName: 'Fábio Sena',
        date: todayStr,
        time: '10:00',
        status: 'Concluído',
        payment: 'PIX',
        bankAccountId: 'bk2',
        bankAccountName: 'Nubank',
        whatsappConsent: true,
      },
      {
        id: 'a2',
        clientId: 'c2',
        clientName: 'Mateus Oliveira',
        clientPhone: '(38) 99123-7788',
        serviceId: 's1',
        serviceName: 'Corte Degradê / Social',
        price: 40,
        duration: 30,
        barberId: 'b2',
        barberName: 'Lucas Andrade',
        date: todayStr,
        time: '14:30',
        status: 'Confirmado',
        payment: 'Cartão Débito',
        whatsappConsent: true,
      },
    ],
    absences: [],
    bankAccounts: getDefaultBankAccounts(),
    expenses: getDefaultExpenses(todayStr),
    expenseCategories: getDefaultExpenseCategories(),
    incomeCategories: getDefaultIncomeCategories(),
    financialEntries: [],
    staffUsers: getDefaultStaffUsers(),
    whatsappQueue: [],
    whatsappLogs: [],
    whatsappSettings: getDefaultWhatsAppSettings(),
  };
}

export function createCompanyStarterState(
  companyName = 'Nova Barbearia',
  ownerName = ''
): AppState {
  const base = createDefaultState();
  const cleanOwner = ownerName.trim() || 'Barbeiro Principal';
  return {
    ...base,
    settings: {
      ...base.settings,
      name: companyName.trim() || 'Nova Barbearia',
      slogan: 'Agendamento online e gestão completa',
      phone: '',
      logo: '',
      cep: '',
      street: '',
      number: '',
      neighborhood: '',
      city: '',
      state: '',
      mapsUrl: '',
      adminPass:
        typeof globalThis.crypto?.randomUUID === 'function'
          ? globalThis.crypto.randomUUID()
          : `g_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`,
    },
    barbers: [
      {
        id: 'b1',
        name: cleanOwner,
        role: 'Profissional',
        commission: 50,
        active: true,
      },
    ],
    clients: [],
    appointments: [],
    absences: [],
    bankAccounts: [
      {
        id: 'bk1',
        name: 'Caixa da Barbearia',
        type: 'Dinheiro / Caixa',
        balance: 0,
      },
    ],
    expenses: [],
    financialEntries: [],
    staffUsers: [
      {
        id: 'st_owner',
        name: cleanOwner,
        username: 'admin',
        passwordHash: '',
        role: 'proprietario',
        active: true,
        barberId: 'b1',
      },
    ],
    whatsappQueue: [],
    whatsappLogs: [],
    whatsappSettings: getDefaultWhatsAppSettings(),
  };
}

export function loadAppState(tenantId: string = INDIVIDUAL_TENANT_ID): AppState {
  const defaults =
    tenantId === INDIVIDUAL_TENANT_ID
      ? createDefaultState()
      : createCompanyStarterState();
  try {
    const saved = safeStorage.get(getTenantStorageKey(tenantId));
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<AppState>;
      return {
        ...defaults,
        ...parsed,
        settings: { ...defaults.settings, ...(parsed.settings || {}) },
        bankAccounts: Array.isArray(parsed.bankAccounts)
          ? parsed.bankAccounts.map((acc) => ({
              id: acc.id,
              name: acc.name,
              type: acc.type === 'Dinheiro / Caixa' ? 'Dinheiro / Caixa' : 'Conta Corrente',
              balance: Number(acc.balance) || 0,
            }))
          : defaults.bankAccounts,
        expenses: Array.isArray(parsed.expenses) ? parsed.expenses : defaults.expenses,
        absences: Array.isArray(parsed.absences) ? parsed.absences : defaults.absences,
        expenseCategories:
          Array.isArray(parsed.expenseCategories) && parsed.expenseCategories.length > 0
            ? parsed.expenseCategories
            : defaults.expenseCategories,
        incomeCategories:
          Array.isArray(parsed.incomeCategories) && parsed.incomeCategories.length > 0
            ? parsed.incomeCategories
            : defaults.incomeCategories,
        financialEntries: Array.isArray(parsed.financialEntries)
          ? parsed.financialEntries
          : defaults.financialEntries,
        staffUsers:
          Array.isArray(parsed.staffUsers) && parsed.staffUsers.length > 0
            ? parsed.staffUsers
            : defaults.staffUsers,
        whatsappQueue: Array.isArray(parsed.whatsappQueue)
          ? parsed.whatsappQueue
          : defaults.whatsappQueue,
        whatsappLogs: Array.isArray(parsed.whatsappLogs)
          ? parsed.whatsappLogs
          : defaults.whatsappLogs,
        whatsappSettings: parsed.whatsappSettings
          ? { ...defaults.whatsappSettings, ...parsed.whatsappSettings }
          : defaults.whatsappSettings,
      };
    }
  } catch {
    // fallback to default state
  }
  return defaults;
}

export function roundCurrency(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export function formatBRL(val: number | string | undefined): string {
  return Number(val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function normalizePhoneDigits(phone: string): string {
  return String(phone || '').replace(/\D/g, '');
}

export function sanitizeSafeExternalUrl(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function formatPhoneInput(raw: string): string {
  const digits = normalizePhoneDigits(raw).slice(0, 11);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function timeToMinutes(t: string): number {
  const [h, m] = String(t || '00:00')
    .split(':')
    .map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function generateTimeSlots(
  start: string,
  end: string,
  lunchStart: string,
  lunchEnd: string,
  stepMin: number
): string[] {
  if (!start || !end) return [];
  const toStr = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

  let cur = timeToMinutes(start);
  const endM = timeToMinutes(end);
  const lStart = lunchStart ? timeToMinutes(lunchStart) : -1;
  const lEnd = lunchEnd ? timeToMinutes(lunchEnd) : -1;
  const list: string[] = [];

  while (cur < endM) {
    if (!(lStart >= 0 && lEnd >= 0 && cur >= lStart && cur < lEnd)) {
      list.push(toStr(cur));
    }
    cur += stepMin;
  }

  return list;
}

export function getEffectiveBarberHours(
  barber: BarberItem | undefined,
  shopHours: DayHours[]
): DayHours[] {
  if (barber?.workHours && barber.workHours.length === 7) {
    return barber.workHours;
  }
  return shopHours.length === 7 ? shopHours : getDefaultHours();
}

export interface BusyInterval {
  startMin: number;
  endMin: number;
}

export interface SlotStatusResult {
  time: string;
  available: boolean;
  reason?: 'busy' | 'absence' | 'bounds';
  absenceReason?: string;
}

export function computeSlotStatuses(params: {
  slots: string[];
  serviceDurationMin: number;
  scheduleStart: string;
  scheduleEnd: string;
  lunchStart?: string;
  lunchEnd?: string;
  busyIntervals: BusyInterval[];
  absences: { startTime: string; endTime: string; reason: string }[];
}): SlotStatusResult[] {
  const dur = Math.max(5, Number(params.serviceDurationMin) || 30);
  const openMin = timeToMinutes(params.scheduleStart);
  const closeMin = timeToMinutes(params.scheduleEnd);
  const lStart = params.lunchStart ? timeToMinutes(params.lunchStart) : -1;
  const lEnd = params.lunchEnd ? timeToMinutes(params.lunchEnd) : -1;

  return params.slots.map((time) => {
    const startMin = timeToMinutes(time);
    const endMin = startMin + dur;

    if (startMin < openMin || endMin > closeMin) {
      return { time, available: false, reason: 'bounds' };
    }

    if (lStart >= 0 && lEnd > lStart && startMin < lEnd && endMin > lStart) {
      return { time, available: false, reason: 'bounds' };
    }

    const matchingAbsence = params.absences.find((abs) => {
      const aStart = timeToMinutes(abs.startTime);
      const aEnd = timeToMinutes(abs.endTime);
      return startMin < aEnd && endMin > aStart;
    });
    if (matchingAbsence) {
      return {
        time,
        available: false,
        reason: 'absence',
        absenceReason: matchingAbsence.reason,
      };
    }

    const hasBusyOverlap = params.busyIntervals.some(
      (b) => startMin < b.endMin && endMin > b.startMin
    );
    if (hasBusyOverlap) {
      return { time, available: false, reason: 'busy' };
    }

    return { time, available: true };
  });
}

export interface ConflictCheckResult {
  hasConflict: boolean;
  conflictKind?: 'closed' | 'bounds' | 'lunch' | 'absence' | 'appointment';
  message?: string;
}

export function checkAppointmentConflict(params: {
  barberId: string;
  date: string;
  time: string;
  durationMin: number;
  appointments: AppointmentItem[];
  absences: BarberAbsenceItem[];
  shopHours: DayHours[];
  barber?: BarberItem;
  serviceDurations?: Map<string, number>;
  excludeAppointmentId?: string;
}): ConflictCheckResult {
  const {
    barberId,
    date,
    time,
    durationMin,
    appointments,
    absences,
    shopHours,
    barber,
    serviceDurations,
    excludeAppointmentId,
  } = params;

  const effectiveHours = getEffectiveBarberHours(barber, shopHours);
  const [y, m, d] = date.split('-').map(Number);
  const dayIdx = new Date(y, (m || 1) - 1, d || 1).getDay();
  const sched = effectiveHours[dayIdx];
  const dur = Math.max(5, Number(durationMin) || 30);
  const startMin = timeToMinutes(time);
  const endMin = startMin + dur;

  if (sched) {
    if (!sched.open) {
      return {
        hasConflict: true,
        conflictKind: 'closed',
        message: `${barber?.name || 'O profissional'} não tem expediente em ${sched.day}.`,
      };
    }
    const openMin = timeToMinutes(sched.start);
    const closeMin = timeToMinutes(sched.end);
    if (startMin < openMin || endMin > closeMin) {
      return {
        hasConflict: true,
        conflictKind: 'bounds',
        message: `Horário fora da jornada (${sched.start} às ${sched.end}) para serviço de ${dur} min.`,
      };
    }
    const lStart = sched.lunchStart ? timeToMinutes(sched.lunchStart) : -1;
    const lEnd = sched.lunchEnd ? timeToMinutes(sched.lunchEnd) : -1;
    if (lStart >= 0 && lEnd > lStart && startMin < lEnd && endMin > lStart) {
      return {
        hasConflict: true,
        conflictKind: 'lunch',
        message: `Conflito com intervalo cadastrado (${sched.lunchStart} às ${sched.lunchEnd}).`,
      };
    }
  }

  const dayAbsences = absences.filter(
    (abs) =>
      date >= abs.startDate &&
      date <= abs.endDate &&
      (abs.barberId === 'all' || abs.barberId === barberId)
  );
  const matchedAbsence = dayAbsences.find((abs) => {
    const aStart = timeToMinutes(abs.startTime);
    const aEnd = timeToMinutes(abs.endTime);
    return startMin < aEnd && endMin > aStart;
  });
  if (matchedAbsence) {
    return {
      hasConflict: true,
      conflictKind: 'absence',
      message: `Bloqueio/Ausência cadastrada (${matchedAbsence.startTime}–${matchedAbsence.endTime}: ${matchedAbsence.reason}).`,
    };
  }

  const overlappingAppt = appointments.find((a) => {
    if (excludeAppointmentId && a.id === excludeAppointmentId) return false;
    if (a.date !== date || a.barberId !== barberId) return false;
    if (a.status === 'Cancelado' || a.status === 'Faltou') return false;
    const aStart = timeToMinutes(a.time);
    const aDur = Math.max(5, Number(a.duration ?? serviceDurations?.get(a.serviceId)) || 30);
    const aEnd = aStart + aDur;
    return startMin < aEnd && endMin > aStart;
  });

  if (overlappingAppt) {
    return {
      hasConflict: true,
      conflictKind: 'appointment',
      message: `Conflito com atendimento de ${overlappingAppt.clientName} às ${overlappingAppt.time}.`,
    };
  }

  return { hasConflict: false };
}

export function getAppointmentRevenue(appt: AppointmentItem): number {
  return roundCurrency(
    typeof appt.finalPrice === 'number' && !Number.isNaN(appt.finalPrice)
      ? appt.finalPrice
      : Number(appt.price) || 0
  );
}

export function getAppointmentCommission(
  appt: AppointmentItem,
  barberMap: Map<string, BarberItem>
): number {
  if (typeof appt.commissionAmount === 'number' && !Number.isNaN(appt.commissionAmount)) {
    return roundCurrency(appt.commissionAmount);
  }
  const rev = getAppointmentRevenue(appt);
  const rate =
    typeof appt.commissionRate === 'number'
      ? appt.commissionRate
      : barberMap.get(appt.barberId)?.commission || 0;
  return roundCurrency(rev * (rate / 100));
}

export function buildWeekDates(anchorDateStr: string): string[] {
  const [y, m, d] = (anchorDateStr || getTodayStr()).split('-').map(Number);
  const base = new Date(y, (m || 1) - 1, d || 1);
  const day = base.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(base);
  monday.setDate(base.getDate() + diffToMonday);

  return Array.from({ length: 7 }, (_, i) => {
    const cur = new Date(monday);
    cur.setDate(monday.getDate() + i);
    const yy = cur.getFullYear();
    const mm = String(cur.getMonth() + 1).padStart(2, '0');
    const dd = String(cur.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  });
}

export function shiftDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = (dateStr || getTodayStr()).split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

export function buildCsvString(headers: string[], rows: (string | number)[][]): string {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (/[;"\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [
    headers.map(escapeCell).join(';'),
    ...rows.map((r) => r.map(escapeCell).join(';')),
  ];
  return '\uFEFF' + lines.join('\r\n');
}

export function downloadCsvFile(filename: string, headers: string[], rows: (string | number)[][]): void {
  const csvContent = buildCsvString(headers, rows);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildWhatsAppMessageText(params: {
  shopName: string;
  clientName: string;
  serviceName: string;
  barberName: string;
  date: string;
  time: string;
  type: WhatsAppMessageType;
}): string {
  const dateBr = params.date.split('-').reverse().join('/');
  if (params.type === 'Confirmacao') {
    return `Olá, ${params.clientName}! Seu horário na ${params.shopName} foi confirmado: ${params.serviceName} com ${params.barberName} no dia ${dateBr} às ${params.time}.`;
  }
  if (params.type === 'Lembrete') {
    return `Lembrete ${params.shopName}: Olá, ${params.clientName}! Passando para lembrar do seu atendimento (${params.serviceName}) com ${params.barberName} em ${dateBr} às ${params.time}.`;
  }
  return `Olá, ${params.clientName}. Seu agendamento na ${params.shopName} para ${dateBr} às ${params.time} foi cancelado. Caso precise remarcar, estamos à disposição!`;
}
