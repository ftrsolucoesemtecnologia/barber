import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  getSlotDocId,
  handleFirestoreError,
  isBootstrapMasterEmail,
  OperationType,
} from '../firebase';
import {
  AbsenceKind,
  AbsencePeriodType,
  AccessSessionInfo,
  AppState,
  AppointmentItem,
  AppointmentStatus,
  BankAccountItem,
  BarberAbsenceItem,
  BarberItem,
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
  StaffUserItem,
  UserAccessRole,
  WhatsAppDispatchLog,
  WhatsAppMessageItem,
  WhatsAppMessageStatus,
  WhatsAppMessageType,
  WhatsAppSettings,
} from '../types/barber';
import {
  createCompanyStarterState,
  getDefaultWhatsAppSettings,
  getTodayStr,
  getTenantStorageKey,
  INDIVIDUAL_TENANT_ID,
  normalizePhoneDigits,
  roundCurrency,
  safeStorage,
  sanitizeSafeExternalUrl,
} from '../data/defaultState';
import {
  DEFAULT_BRAND_PRIMARY,
  DEFAULT_BRAND_SECONDARY,
  DEFAULT_THEME_MODE,
  normalizeHexColor,
} from '../utils/logoPalette';

export interface BusySlotItem {
  id: string;
  barberId: string;
  date: string;
  time: string;
  status: 'Aguardando' | 'Confirmado' | 'Cliente Chegou' | 'Em Atendimento' | 'Concluído' | 'Faltou';
  duration?: number;
  bookingId?: string;
}

export interface PublicBookingDoc {
  id: string;
  clientName: string;
  clientPhone: string;
  serviceId: string;
  serviceName: string;
  price: number;
  duration?: number;
  barberId: string;
  barberName: string;
  date: string;
  time: string;
  notes?: string;
  whatsappConsent?: boolean;
}

export interface PublicCancellationDoc {
  id: string;
  phoneDigits: string;
  slotId: string;
}

export interface ClientHistoryItem {
  id: string;
  clientName: string;
  serviceId: string;
  serviceName: string;
  price: number;
  duration?: number;
  barberId: string;
  barberName: string;
  date: string;
  time: string;
  notes?: string;
  status: AppointmentStatus;
  payment: PaymentMethod;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const VALID_EMAIL_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

export function sanitizeFirestoreId(rawId: string, prefix = 'id'): string {
  const cleaned = String(rawId || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
  if (cleaned && VALID_ID_REGEX.test(cleaned)) return cleaned;
  return `${prefix}_${Date.now()}`;
}

export function isValidPhoneKey(phoneDigits: string): boolean {
  return /^[0-9]{8,15}$/.test(phoneDigits);
}

export function isValidEmailAddress(email: string): boolean {
  const lower = String(email || '').trim().toLowerCase();
  return lower.length >= 5 && lower.length <= 160 && VALID_EMAIL_REGEX.test(lower);
}

export function getTenantPrefix(tenantId?: string): string {
  if (!tenantId || tenantId === INDIVIDUAL_TENANT_ID) return '';
  return `companies/${sanitizeFirestoreId(tenantId, 'emp')}/`;
}

export function tenantDocPath(tenantId: string | undefined, relativePath: string): string {
  return `${getTenantPrefix(tenantId)}${relativePath}`;
}

function tenantCollectionRef(tenantId: string | undefined, colName: string) {
  if (!tenantId || tenantId === INDIVIDUAL_TENANT_ID) {
    return collection(db, colName);
  }
  return collection(db, 'companies', sanitizeFirestoreId(tenantId, 'emp'), colName);
}

function tenantDocRef(tenantId: string | undefined, colName: string, docId: string) {
  if (!tenantId || tenantId === INDIVIDUAL_TENANT_ID) {
    return doc(db, colName, docId);
  }
  return doc(db, 'companies', sanitizeFirestoreId(tenantId, 'emp'), colName, docId);
}

function clampStr(val: string | undefined, max: number): string {
  return String(val ?? '').slice(0, max);
}

function sanitizeDateStr(val: string | undefined): string {
  const str = String(val ?? '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  return getTodayStr();
}

function sanitizeTimeStr(val: string | undefined): string {
  const str = String(val ?? '').slice(0, 5);
  if (/^\d{2}:\d{2}$/.test(str)) return str;
  return '09:00';
}

function sanitizeDuration(val: number | undefined): number {
  return Math.min(600, Math.max(5, Math.round(Number(val) || 30)));
}

export function serializeShopPublic(settings: ShopSettings) {
  const brandPrimary = normalizeHexColor(settings.brandPrimary, DEFAULT_BRAND_PRIMARY);
  const brandSecondary = normalizeHexColor(settings.brandSecondary, DEFAULT_BRAND_SECONDARY);
  const palette = Array.isArray(settings.brandPalette)
    ? settings.brandPalette
        .map((c) => normalizeHexColor(c, ''))
        .filter((c) => /^#[0-9a-f]{6}$/.test(c))
        .slice(0, 8)
    : [brandPrimary, brandSecondary];
  return {
    name: clampStr(settings.name.trim() || 'FSena Barber', 120),
    slogan: clampStr(settings.slogan, 240),
    phone: clampStr(settings.phone, 30),
    logo: clampStr(settings.logo, 400000),
    cep: clampStr(settings.cep, 20),
    street: clampStr(settings.street, 160),
    number: clampStr(settings.number, 30),
    neighborhood: clampStr(settings.neighborhood, 120),
    city: clampStr(settings.city, 120),
    state: clampStr(settings.state, 10),
    mapsUrl: clampStr(sanitizeSafeExternalUrl(settings.mapsUrl), 500),
    hours: Array.isArray(settings.hours) ? settings.hours.slice(0, 7) : [],
    themeMode: settings.themeMode === 'light' ? 'light' : DEFAULT_THEME_MODE,
    brandPrimary,
    brandSecondary,
    brandPalette: palette.length > 0 ? palette : [brandPrimary, brandSecondary],
    initialized: true,
    updatedAt: serverTimestamp(),
  };
}

export function serializeShopPrivate(
  settings: ShopSettings,
  expenseCategories: string[],
  incomeCategories: string[],
  whatsappSettings?: WhatsAppSettings
) {
  const expCats = expenseCategories.filter((c) => c.trim()).slice(0, 60);
  const incCats = incomeCategories.filter((c) => c.trim()).slice(0, 60);
  const ws = whatsappSettings || getDefaultWhatsAppSettings();
  return {
    adminUser: clampStr(settings.adminUser.trim() || 'admin', 80),
    adminPass: clampStr(settings.adminPass || '1234', 80),
    expenseCategories: expCats.length > 0 ? expCats : ['Outros'],
    incomeCategories: incCats.length > 0 ? incCats : ['Receita Diversa'],
    whatsappSettings: {
      simulationMode: Boolean(ws.simulationMode),
      autoProcess: Boolean(ws.autoProcess),
      reminderHoursBefore: Math.min(72, Math.max(1, Math.round(Number(ws.reminderHoursBefore) || 2))),
    },
    updatedAt: serverTimestamp(),
  };
}

export function serializeService(s: ServiceItem) {
  const id = sanitizeFirestoreId(s.id, 's');
  return {
    id,
    name: clampStr(s.name.trim() || 'Serviço', 120),
    price: Math.min(100000, Math.max(0, roundCurrency(Number(s.price) || 0))),
    duration: sanitizeDuration(s.duration),
    desc: clampStr(s.desc, 400),
    updatedAt: serverTimestamp(),
  };
}

export function serializeBarber(b: BarberItem) {
  const id = sanitizeFirestoreId(b.id, 'b');
  const payload: Record<string, unknown> = {
    id,
    name: clampStr(b.name.trim() || 'Barbeiro', 120),
    role: clampStr(b.role, 120),
    commission: Math.min(100, Math.max(0, Number(b.commission) || 0)),
    active: Boolean(b.active),
    updatedAt: serverTimestamp(),
  };
  if (b.phone && b.phone.trim()) payload.phone = clampStr(b.phone.trim(), 30);
  if (b.email && b.email.trim()) payload.email = clampStr(b.email.trim(), 160);
  if (Array.isArray(b.workHours) && b.workHours.length > 0) {
    payload.workHours = b.workHours.slice(0, 7);
  }
  return payload;
}

export function serializeAbsence(abs: BarberAbsenceItem) {
  const id = sanitizeFirestoreId(abs.id, 'abs');
  const startDate = sanitizeDateStr(abs.startDate);
  const rawEnd = sanitizeDateStr(abs.endDate);
  const endDate = rawEnd >= startDate ? rawEnd : startDate;
  const payload: Record<string, unknown> = {
    id,
    barberId: sanitizeFirestoreId(abs.barberId, 'b'),
    barberName: clampStr(abs.barberName.trim() || 'Profissional', 120),
    absenceType:
      abs.absenceType === 'Férias' || abs.absenceType === 'Bloqueio' ? abs.absenceType : 'Folga',
    startDate,
    endDate,
    periodType: abs.periodType,
    startTime: sanitizeTimeStr(abs.startTime),
    endTime: sanitizeTimeStr(abs.endTime),
    reason: clampStr(abs.reason.trim() || 'Ausência programada', 200),
    updatedAt: serverTimestamp(),
  };
  return payload;
}

export function serializeClient(c: ClientItem) {
  const id = sanitizeFirestoreId(c.id, 'c');
  const payload: Record<string, unknown> = {
    id,
    name: clampStr(c.name.trim() || 'Cliente', 120),
    phone: clampStr(c.phone.trim() || 'Não informado', 30),
    visits: Math.min(100000, Math.max(0, Math.round(Number(c.visits) || 0))),
    lastVisit: clampStr(c.lastVisit, 20),
    whatsappConsent: Boolean(c.whatsappConsent),
    updatedAt: serverTimestamp(),
  };
  if (c.whatsappConsentAt && c.whatsappConsentAt.trim()) {
    payload.whatsappConsentAt = clampStr(c.whatsappConsentAt.trim(), 40);
  }
  if (c.notes && c.notes.trim()) {
    payload.notes = clampStr(c.notes.trim(), 500);
  }
  return payload;
}

export function serializeAppointment(a: AppointmentItem) {
  const id = sanitizeFirestoreId(a.id, 'a');
  const docData: Record<string, unknown> = {
    id,
    clientId: sanitizeFirestoreId(a.clientId, 'c'),
    clientName: clampStr(a.clientName.trim() || 'Cliente', 120),
    clientPhone: clampStr(a.clientPhone.trim() || 'Não informado', 30),
    serviceId: sanitizeFirestoreId(a.serviceId, 's'),
    serviceName: clampStr(a.serviceName.trim() || 'Serviço', 120),
    price: Math.min(100000, Math.max(0, roundCurrency(Number(a.price) || 0))),
    barberId: sanitizeFirestoreId(a.barberId, 'b'),
    barberName: clampStr(a.barberName.trim() || 'Barbeiro', 120),
    date: sanitizeDateStr(a.date),
    time: sanitizeTimeStr(a.time),
    status: a.status,
    payment: a.payment || 'PIX',
    updatedAt: serverTimestamp(),
  };
  if (typeof a.finalPrice === 'number' && Number.isFinite(a.finalPrice)) {
    docData.finalPrice = Math.min(100000, Math.max(0, roundCurrency(a.finalPrice)));
  }
  if (typeof a.commissionRate === 'number' && Number.isFinite(a.commissionRate)) {
    docData.commissionRate = Math.min(100, Math.max(0, Number(a.commissionRate)));
  }
  if (typeof a.commissionAmount === 'number' && Number.isFinite(a.commissionAmount)) {
    docData.commissionAmount = Math.min(100000, Math.max(0, roundCurrency(a.commissionAmount)));
  }
  if (a.duration) {
    docData.duration = sanitizeDuration(a.duration);
  }
  if (a.notes && a.notes.trim()) {
    docData.notes = clampStr(a.notes.trim(), 500);
  }
  if (a.bankAccountId && a.bankAccountId.trim()) {
    docData.bankAccountId = sanitizeFirestoreId(a.bankAccountId, 'bk');
  }
  if (a.bankAccountName && a.bankAccountName.trim()) {
    docData.bankAccountName = clampStr(a.bankAccountName.trim(), 120);
  }
  if (typeof a.whatsappConsent === 'boolean') {
    docData.whatsappConsent = a.whatsappConsent;
  }
  if (a.arrivedAt) docData.arrivedAt = clampStr(a.arrivedAt, 40);
  if (a.startedAt) docData.startedAt = clampStr(a.startedAt, 40);
  if (a.completedAt) docData.completedAt = clampStr(a.completedAt, 40);
  return docData;
}

export function serializeClientHistoryAppt(a: AppointmentItem) {
  const id = sanitizeFirestoreId(a.id, 'a');
  const docData: Record<string, unknown> = {
    id,
    clientName: clampStr(a.clientName.trim() || 'Cliente', 120),
    serviceId: sanitizeFirestoreId(a.serviceId, 's'),
    serviceName: clampStr(a.serviceName.trim() || 'Serviço', 120),
    price: Math.min(100000, Math.max(0, roundCurrency(Number(a.finalPrice ?? a.price) || 0))),
    barberId: sanitizeFirestoreId(a.barberId, 'b'),
    barberName: clampStr(a.barberName.trim() || 'Barbeiro', 120),
    date: sanitizeDateStr(a.date),
    time: sanitizeTimeStr(a.time),
    status: a.status,
    payment: a.payment || 'PIX',
    updatedAt: serverTimestamp(),
  };
  if (a.duration) {
    docData.duration = sanitizeDuration(a.duration);
  }
  if (a.notes && a.notes.trim()) {
    docData.notes = clampStr(a.notes.trim(), 500);
  }
  if (typeof a.whatsappConsent === 'boolean') {
    docData.whatsappConsent = a.whatsappConsent;
  }
  return docData;
}

export function getClientHistoryPath(
  phone: string,
  apptId: string,
  tenantId: string = INDIVIDUAL_TENANT_ID
): string | null {
  const digits = normalizePhoneDigits(phone).slice(0, 15);
  if (!isValidPhoneKey(digits)) return null;
  const safeId = sanitizeFirestoreId(apptId, 'a');
  return tenantDocPath(tenantId, `client_histories/${digits}/appointments/${safeId}`);
}

export function serializeBankAccount(bk: BankAccountItem) {
  const id = sanitizeFirestoreId(bk.id, 'bk');
  return {
    id,
    name: clampStr(bk.name.trim() || 'Conta', 120),
    type: bk.type === 'Dinheiro / Caixa' ? 'Dinheiro / Caixa' : 'Conta Corrente',
    balance: Math.min(100000000, Math.max(-10000000, roundCurrency(Number(bk.balance) || 0))),
    updatedAt: serverTimestamp(),
  };
}

export function serializeExpense(exp: ExpenseItem) {
  const id = sanitizeFirestoreId(exp.id, 'ex');
  const docData: Record<string, unknown> = {
    id,
    description: clampStr(exp.description.trim() || 'Conta a pagar', 200),
    category: clampStr(exp.category.trim() || 'Outros', 100),
    amount: Math.min(10000000, Math.max(0.01, roundCurrency(Number(exp.amount) || 0.01))),
    dueDate: sanitizeDateStr(exp.dueDate),
    status: exp.status === 'Pago' ? 'Pago' : 'Pendente',
    updatedAt: serverTimestamp(),
  };
  if (exp.paidDate && exp.status === 'Pago') {
    docData.paidDate = sanitizeDateStr(exp.paidDate);
  }
  if (exp.bankAccountId && exp.status === 'Pago') {
    docData.bankAccountId = sanitizeFirestoreId(exp.bankAccountId, 'bk');
  }
  if (exp.bankAccountName && exp.status === 'Pago') {
    docData.bankAccountName = clampStr(exp.bankAccountName.trim(), 120);
  }
  if (exp.notes && exp.notes.trim()) {
    docData.notes = clampStr(exp.notes.trim(), 500);
  }
  return docData;
}

export function serializeFinancialEntry(entry: FinancialEntryItem) {
  const id = sanitizeFirestoreId(entry.id, 'fe');
  const docData: Record<string, unknown> = {
    id,
    type: entry.type === 'Saída' ? 'Saída' : 'Entrada',
    description: clampStr(entry.description.trim() || 'Lançamento', 200),
    category: clampStr(entry.category.trim() || 'Outros', 100),
    amount: Math.min(10000000, Math.max(0.01, roundCurrency(Number(entry.amount) || 0.01))),
    date: sanitizeDateStr(entry.date),
    payment: entry.payment || 'PIX',
    bankAccountId: sanitizeFirestoreId(entry.bankAccountId, 'bk'),
    bankAccountName: clampStr(entry.bankAccountName.trim() || 'Conta', 120),
    updatedAt: serverTimestamp(),
  };
  if (entry.notes && entry.notes.trim()) {
    docData.notes = clampStr(entry.notes.trim(), 500);
  }
  return docData;
}

export function serializeStaffUser(u: StaffUserItem) {
  const id = sanitizeFirestoreId(u.id, 'st');
  const docData: Record<string, unknown> = {
    id,
    name: clampStr(u.name.trim() || 'Usuário', 120),
    username: clampStr(u.username.trim().toLowerCase() || id, 80),
    passwordHash: clampStr(u.passwordHash || '', 200),
    role:
      u.role === 'proprietario' || u.role === 'recepcionista' || u.role === 'barbeiro'
        ? u.role
        : 'barbeiro',
    active: Boolean(u.active),
    updatedAt: serverTimestamp(),
  };
  if (u.barberId && u.barberId.trim()) {
    docData.barberId = sanitizeFirestoreId(u.barberId, 'b');
  }
  if (u.email && u.email.trim()) {
    docData.email = clampStr(u.email.trim(), 160);
  }
  return docData;
}

export function serializeWhatsAppMessage(m: WhatsAppMessageItem) {
  const id = sanitizeFirestoreId(m.id, 'wa');
  const docData: Record<string, unknown> = {
    id,
    appointmentId: sanitizeFirestoreId(m.appointmentId, 'a'),
    clientName: clampStr(m.clientName.trim() || 'Cliente', 120),
    clientPhone: clampStr(m.clientPhone.trim(), 30),
    barberName: clampStr(m.barberName.trim(), 120),
    appointmentDate: sanitizeDateStr(m.appointmentDate),
    appointmentTime: sanitizeTimeStr(m.appointmentTime),
    messageType: m.messageType,
    messageText: clampStr(m.messageText, 1000),
    status: m.status,
    attempts: Math.min(50, Math.max(0, Math.round(Number(m.attempts) || 0))),
    scheduledFor: clampStr(m.scheduledFor, 40),
    consentGranted: Boolean(m.consentGranted),
    updatedAt: serverTimestamp(),
  };
  if (m.processedAt) docData.processedAt = clampStr(m.processedAt, 40);
  if (m.lastError) docData.lastError = clampStr(m.lastError, 300);
  return docData;
}

export function serializeWhatsAppLog(l: WhatsAppDispatchLog) {
  const id = sanitizeFirestoreId(l.id, 'wal');
  return {
    id,
    messageId: sanitizeFirestoreId(l.messageId, 'wa'),
    clientName: clampStr(l.clientName, 120),
    messageType: l.messageType,
    mode: l.mode === 'real' ? 'real' : 'simulacao',
    outcome: l.outcome === 'falha' || l.outcome === 'bloqueado' ? l.outcome : 'sucesso',
    detail: clampStr(l.detail, 300),
    timestamp: clampStr(l.timestamp, 40),
    updatedAt: serverTimestamp(),
  };
}

export type BatchOp =
  | { type: 'set'; path: string; data: Record<string, unknown> }
  | { type: 'delete'; path: string };

function getDocRefFromPath(path: string) {
  const segments = path.split('/').filter(Boolean);
  return doc(db, segments[0], ...segments.slice(1));
}

export async function commitOperationsInBatches(ops: BatchOp[]): Promise<void> {
  if (ops.length === 0) return;
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach((op) => {
      const ref = getDocRefFromPath(op.path);
      if (op.type === 'set') {
        batch.set(ref, op.data);
      } else {
        batch.delete(ref);
      }
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, chunk[0]?.path || null);
    }
  }
}

export async function checkCloudInitialized(
  tenantId: string = INDIVIDUAL_TENANT_ID
): Promise<boolean> {
  const path = tenantDocPath(tenantId, 'shop_public/info');
  try {
    const snap = await getDoc(tenantDocRef(tenantId, 'shop_public', 'info'));
    return snap.exists() && snap.data()?.initialized === true;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function seedCloudFromState(
  state: AppState,
  tenantId: string = INDIVIDUAL_TENANT_ID
): Promise<void> {
  const ops: BatchOp[] = [];
  const serviceDurationMap = new Map(state.services.map((s) => [s.id, s.duration]));

  ops.push({
    type: 'set',
    path: tenantDocPath(tenantId, 'shop_public/info'),
    data: serializeShopPublic(state.settings),
  });

  ops.push({
    type: 'set',
    path: tenantDocPath(tenantId, 'shop_private/config'),
    data: serializeShopPrivate(
      state.settings,
      state.expenseCategories,
      state.incomeCategories,
      state.whatsappSettings
    ),
  });

  state.services.forEach((s) => {
    const data = serializeService(s);
    ops.push({ type: 'set', path: tenantDocPath(tenantId, `services/${data.id}`), data });
  });

  state.barbers.forEach((b) => {
    const data = serializeBarber(b);
    ops.push({ type: 'set', path: tenantDocPath(tenantId, `barbers/${String(data.id)}`), data });
  });

  state.absences.forEach((abs) => {
    const data = serializeAbsence(abs);
    ops.push({
      type: 'set',
      path: tenantDocPath(tenantId, `barber_absences/${String(data.id)}`),
      data,
    });
  });

  state.clients.forEach((c) => {
    const data = serializeClient(c);
    ops.push({ type: 'set', path: tenantDocPath(tenantId, `clients/${String(data.id)}`), data });
  });

  state.appointments.forEach((a) => {
    const dur = a.duration ?? serviceDurationMap.get(a.serviceId) ?? 30;
    const withDur: AppointmentItem = { ...a, duration: dur };
    const data = serializeAppointment(withDur);
    ops.push({ type: 'set', path: tenantDocPath(tenantId, `appointments/${String(data.id)}`), data });

    const historyPath = getClientHistoryPath(a.clientPhone, String(data.id), tenantId);
    if (historyPath) {
      ops.push({
        type: 'set',
        path: historyPath,
        data: serializeClientHistoryAppt(withDur),
      });
    }

    if (a.status !== 'Cancelado' && a.status !== 'Faltou') {
      const slotId = getSlotDocId(String(data.barberId), String(data.date), String(data.time));
      ops.push({
        type: 'set',
        path: tenantDocPath(tenantId, `busy_slots/${slotId}`),
        data: {
          barberId: data.barberId,
          date: data.date,
          time: data.time,
          status: a.status,
          duration: sanitizeDuration(dur),
          bookingId: String(data.id),
          createdAt: serverTimestamp(),
        },
      });
    }
  });

  state.bankAccounts.forEach((bk) => {
    const data = serializeBankAccount(bk);
    ops.push({ type: 'set', path: tenantDocPath(tenantId, `bank_accounts/${data.id}`), data });
  });

  state.expenses.forEach((exp) => {
    const data = serializeExpense(exp);
    ops.push({ type: 'set', path: tenantDocPath(tenantId, `expenses/${String(data.id)}`), data });
  });

  state.financialEntries.forEach((entry) => {
    const data = serializeFinancialEntry(entry);
    ops.push({
      type: 'set',
      path: tenantDocPath(tenantId, `financial_entries/${String(data.id)}`),
      data,
    });
  });

  (state.staffUsers || []).forEach((u) => {
    const data = serializeStaffUser(u);
    ops.push({
      type: 'set',
      path: tenantDocPath(tenantId, `staff_users/${String(data.id)}`),
      data,
    });
  });

  (state.whatsappQueue || []).forEach((m) => {
    const data = serializeWhatsAppMessage(m);
    ops.push({
      type: 'set',
      path: tenantDocPath(tenantId, `whatsapp_queue/${String(data.id)}`),
      data,
    });
  });

  (state.whatsappLogs || []).forEach((l) => {
    const data = serializeWhatsAppLog(l);
    ops.push({
      type: 'set',
      path: tenantDocPath(tenantId, `whatsapp_logs/${String(data.id)}`),
      data,
    });
  });

  await commitOperationsInBatches(ops);
}

export async function syncBusySlot(
  barberId: string,
  date: string,
  time: string,
  status: AppointmentStatus,
  duration?: number,
  bookingId?: string,
  tenantId: string = INDIVIDUAL_TENANT_ID
): Promise<void> {
  const safeBarberId = sanitizeFirestoreId(barberId, 'b');
  const safeDate = sanitizeDateStr(date);
  const safeTime = sanitizeTimeStr(time);
  const slotId = getSlotDocId(safeBarberId, safeDate, safeTime);
  const slotRef = tenantDocRef(tenantId, 'busy_slots', slotId);
  const slotPath = tenantDocPath(tenantId, `busy_slots/${slotId}`);

  if (status === 'Cancelado' || status === 'Faltou') {
    try {
      await deleteDoc(slotRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, slotPath);
    }
    return;
  }

  const safeDur = sanitizeDuration(duration);
  const safeBookingId = bookingId ? sanitizeFirestoreId(bookingId, 'a') : undefined;

  try {
    const existingSnap = await getDoc(slotRef);
    if (existingSnap.exists()) {
      const patch: Record<string, unknown> = {
        barberId: safeBarberId,
        date: safeDate,
        time: safeTime,
        status,
        duration: safeDur,
      };
      if (safeBookingId) {
        patch.bookingId = safeBookingId;
      }
      await updateDoc(slotRef, patch);
    } else {
      const payload: Record<string, unknown> = {
        barberId: safeBarberId,
        date: safeDate,
        time: safeTime,
        status,
        duration: safeDur,
        createdAt: serverTimestamp(),
      };
      if (safeBookingId) {
        payload.bookingId = safeBookingId;
      }
      await setDoc(slotRef, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, slotPath);
  }
}

export async function submitPublicBookingToCloud(params: {
  bookingId: string;
  clientName: string;
  clientPhone: string;
  notes: string;
  service: ServiceItem;
  barber: BarberItem;
  date: string;
  time: string;
  whatsappConsent?: boolean;
  tenantId?: string;
}): Promise<void> {
  const tenantId = params.tenantId || INDIVIDUAL_TENANT_ID;
  const bookingId = sanitizeFirestoreId(params.bookingId, 'pb');
  const serviceId = sanitizeFirestoreId(params.service.id, 's');
  const barberId = sanitizeFirestoreId(params.barber.id, 'b');
  const date = sanitizeDateStr(params.date);
  const time = sanitizeTimeStr(params.time);
  const slotId = getSlotDocId(barberId, date, time);
  const duration = sanitizeDuration(params.service.duration);

  const bookingPayload: Record<string, unknown> = {
    id: bookingId,
    clientName: clampStr(params.clientName.trim() || 'Cliente', 120),
    clientPhone: clampStr(params.clientPhone.trim() || 'Não informado', 30),
    serviceId,
    serviceName: clampStr(params.service.name.trim() || 'Serviço', 120),
    price: Math.min(100000, Math.max(0, roundCurrency(Number(params.service.price) || 0))),
    duration,
    barberId,
    barberName: clampStr(params.barber.name.trim() || 'Barbeiro', 120),
    date,
    time,
    whatsappConsent: Boolean(params.whatsappConsent),
    createdAt: serverTimestamp(),
  };
  if (params.notes && params.notes.trim()) {
    bookingPayload.notes = clampStr(params.notes.trim(), 500);
  }

  const batch = writeBatch(db);
  batch.set(tenantDocRef(tenantId, 'public_bookings', bookingId), bookingPayload);
  batch.set(tenantDocRef(tenantId, 'busy_slots', slotId), {
    barberId,
    date,
    time,
    status: 'Aguardando',
    duration,
    bookingId,
    createdAt: serverTimestamp(),
  });

  const phoneDigits = normalizePhoneDigits(params.clientPhone).slice(0, 15);
  const historyPath = getClientHistoryPath(params.clientPhone, bookingId, tenantId);
  if (isValidPhoneKey(phoneDigits) && historyPath) {
    const historyPayload: Record<string, unknown> = {
      id: bookingId,
      clientName: bookingPayload.clientName,
      serviceId,
      serviceName: bookingPayload.serviceName,
      price: bookingPayload.price,
      duration,
      barberId,
      barberName: bookingPayload.barberName,
      date,
      time,
      status: 'Aguardando',
      payment: 'PIX',
      whatsappConsent: Boolean(params.whatsappConsent),
      updatedAt: serverTimestamp(),
    };
    if (bookingPayload.notes) {
      historyPayload.notes = bookingPayload.notes;
    }
    batch.set(getDocRefFromPath(historyPath), historyPayload);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      tenantDocPath(tenantId, `public_bookings/${bookingId}`)
    );
  }
}

export async function cancelClientBookingInCloud(params: {
  apptId: string;
  phoneDigits: string;
  barberId: string;
  date: string;
  time: string;
  tenantId?: string;
}): Promise<void> {
  const tenantId = params.tenantId || INDIVIDUAL_TENANT_ID;
  const apptId = sanitizeFirestoreId(params.apptId, 'a');
  const phoneDigits = normalizePhoneDigits(params.phoneDigits).slice(0, 15);
  if (!isValidPhoneKey(phoneDigits)) return;

  const slotId = getSlotDocId(
    sanitizeFirestoreId(params.barberId, 'b'),
    sanitizeDateStr(params.date),
    sanitizeTimeStr(params.time)
  );
  const slotRef = tenantDocRef(tenantId, 'busy_slots', slotId);
  const historyPath = getClientHistoryPath(phoneDigits, apptId, tenantId);
  if (!historyPath) return;
  const historyRef = getDocRefFromPath(historyPath);
  const cancelRef = tenantDocRef(tenantId, 'public_cancellations', apptId);

  let canDeleteSlot = false;
  try {
    const slotSnap = await getDoc(slotRef);
    if (slotSnap.exists() && slotSnap.data()?.bookingId === apptId) {
      canDeleteSlot = true;
    }
  } catch {
    canDeleteSlot = false;
  }

  const batch = writeBatch(db);
  batch.update(historyRef, {
    status: 'Cancelado',
    updatedAt: serverTimestamp(),
  });
  batch.set(cancelRef, {
    id: apptId,
    phoneDigits,
    slotId,
    createdAt: serverTimestamp(),
  });
  if (canDeleteSlot) {
    batch.delete(slotRef);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, historyPath);
  }
}

export function subscribeClientPhoneHistory(
  phoneDigits: string,
  onData: (items: ClientHistoryItem[]) => void,
  tenantId: string = INDIVIDUAL_TENANT_ID
): Unsubscribe {
  const cleanDigits = normalizePhoneDigits(phoneDigits).slice(0, 15);
  if (!isValidPhoneKey(cleanDigits)) {
    onData([]);
    return () => {};
  }

  const colRef =
    !tenantId || tenantId === INDIVIDUAL_TENANT_ID
      ? collection(db, 'client_histories', cleanDigits, 'appointments')
      : collection(
          db,
          'companies',
          sanitizeFirestoreId(tenantId, 'emp'),
          'client_histories',
          cleanDigits,
          'appointments'
        );

  const historyColPath = tenantDocPath(tenantId, `client_histories/${cleanDigits}/appointments`);

  return onSnapshot(
    query(colRef, limit(50)),
    (snap) => {
      const items: ClientHistoryItem[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          clientName: String(d.clientName || ''),
          serviceId: String(d.serviceId || ''),
          serviceName: String(d.serviceName || ''),
          price: Number(d.price) || 0,
          duration: typeof d.duration === 'number' ? d.duration : undefined,
          barberId: String(d.barberId || ''),
          barberName: String(d.barberName || ''),
          date: String(d.date || ''),
          time: String(d.time || ''),
          notes: typeof d.notes === 'string' ? d.notes : undefined,
          status: (d.status as AppointmentStatus) || 'Confirmado',
          payment: (d.payment as PaymentMethod) || 'PIX',
        };
      });
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, historyColPath)
  );
}

export async function writeSingleDoc(path: string, data: Record<string, unknown>): Promise<void> {
  try {
    await setDoc(getDocRefFromPath(path), data);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSingleDoc(path: string): Promise<void> {
  try {
    await deleteDoc(getDocRefFromPath(path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribePublicCloudData(
  callbacks: {
    onShopPublic: (publicData: Partial<ShopSettings> | null, initialized: boolean) => void;
    onServices: (services: ServiceItem[]) => void;
    onBarbers: (barbers: BarberItem[]) => void;
    onAbsences: (absences: BarberAbsenceItem[]) => void;
    onBusySlots: (slots: BusySlotItem[]) => void;
  },
  tenantId: string = INDIVIDUAL_TENANT_ID
): Unsubscribe {
  const unsubShop = onSnapshot(
    tenantDocRef(tenantId, 'shop_public', 'info'),
    (snap) => {
      if (!snap.exists()) {
        callbacks.onShopPublic(null, false);
        return;
      }
      const d = snap.data();
      callbacks.onShopPublic(
        {
          name: String(d.name || 'FSena Barber'),
          slogan: String(d.slogan || ''),
          phone: String(d.phone || ''),
          logo: String(d.logo || ''),
          cep: String(d.cep || ''),
          street: String(d.street || ''),
          number: String(d.number || ''),
          neighborhood: String(d.neighborhood || ''),
          city: String(d.city || ''),
          state: String(d.state || ''),
          mapsUrl: sanitizeSafeExternalUrl(String(d.mapsUrl || '')),
          hours: Array.isArray(d.hours) ? d.hours : [],
          themeMode: d.themeMode === 'light' ? 'light' : d.themeMode === 'dark' ? 'dark' : undefined,
          brandPrimary: typeof d.brandPrimary === 'string' ? normalizeHexColor(d.brandPrimary, DEFAULT_BRAND_PRIMARY) : undefined,
          brandSecondary: typeof d.brandSecondary === 'string' ? normalizeHexColor(d.brandSecondary, DEFAULT_BRAND_SECONDARY) : undefined,
          brandPalette: Array.isArray(d.brandPalette)
            ? (d.brandPalette as unknown[]).map((c) => normalizeHexColor(String(c), '')).filter(Boolean).slice(0, 8)
            : undefined,
        },
        Boolean(d.initialized)
      );
    },
    (error) =>
      handleFirestoreError(error, OperationType.GET, tenantDocPath(tenantId, 'shop_public/info'))
  );

  const unsubServices = onSnapshot(
    query(tenantCollectionRef(tenantId, 'services'), where('price', '>=', 0), limit(100)),
    (snap) => {
      const items: ServiceItem[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          name: String(d.name || ''),
          price: Number(d.price) || 0,
          duration: Number(d.duration) || 30,
          desc: String(d.desc || ''),
        };
      });
      callbacks.onServices(items);
    },
    (error) =>
      handleFirestoreError(error, OperationType.LIST, tenantDocPath(tenantId, 'services'))
  );

  const unsubBarbers = onSnapshot(
    query(tenantCollectionRef(tenantId, 'barbers'), where('active', '==', true), limit(100)),
    (snap) => {
      const items: BarberItem[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          name: String(d.name || ''),
          role: String(d.role || ''),
          commission: 0,
          active: Boolean(d.active),
          workHours: Array.isArray(d.workHours) ? (d.workHours as DayHours[]) : undefined,
        };
      });
      callbacks.onBarbers(items);
    },
    (error) =>
      handleFirestoreError(error, OperationType.LIST, tenantDocPath(tenantId, 'barbers'))
  );

  const unsubAbsences = onSnapshot(
    query(tenantCollectionRef(tenantId, 'barber_absences'), where('endDate', '>=', ''), limit(200)),
    (snap) => {
      const items: BarberAbsenceItem[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          barberId: String(d.barberId || ''),
          barberName: String(d.barberName || ''),
          absenceType: (d.absenceType as AbsenceKind) || 'Folga',
          startDate: String(d.startDate || ''),
          endDate: String(d.endDate || ''),
          periodType: (d.periodType as AbsencePeriodType) || 'Dia Inteiro',
          startTime: String(d.startTime || '00:00'),
          endTime: String(d.endTime || '23:59'),
          reason: '',
        };
      });
      callbacks.onAbsences(items);
    },
    (error) =>
      handleFirestoreError(error, OperationType.LIST, tenantDocPath(tenantId, 'barber_absences'))
  );

  const unsubBusySlots = onSnapshot(
    query(
      tenantCollectionRef(tenantId, 'busy_slots'),
      where('date', '>=', getTodayStr()),
      limit(500)
    ),
    (snap) => {
      const items: BusySlotItem[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          barberId: String(d.barberId || ''),
          date: String(d.date || ''),
          time: String(d.time || ''),
          status: (d.status as BusySlotItem['status']) || 'Confirmado',
          duration: typeof d.duration === 'number' ? d.duration : undefined,
          bookingId: typeof d.bookingId === 'string' ? d.bookingId : undefined,
        };
      });
      callbacks.onBusySlots(items);
    },
    (error) =>
      handleFirestoreError(error, OperationType.LIST, tenantDocPath(tenantId, 'busy_slots'))
  );

  return () => {
    unsubShop();
    unsubServices();
    unsubBarbers();
    unsubAbsences();
    unsubBusySlots();
  };
}

export function subscribeAdminCloudData(
  callbacks: {
    onShopPrivate: (data: {
      adminUser: string;
      adminPass: string;
      expenseCategories: string[];
      incomeCategories: string[];
      whatsappSettings?: WhatsAppSettings;
    }) => void;
    onAllBarbers: (barbers: BarberItem[]) => void;
    onAbsences: (absences: BarberAbsenceItem[]) => void;
    onClients: (clients: ClientItem[]) => void;
    onAppointments: (appointments: AppointmentItem[]) => void;
    onBankAccounts: (accounts: BankAccountItem[]) => void;
    onExpenses: (expenses: ExpenseItem[]) => void;
    onFinancialEntries: (entries: FinancialEntryItem[]) => void;
    onPublicBookings: (bookings: PublicBookingDoc[]) => void;
    onPublicCancellations: (cancellations: PublicCancellationDoc[]) => void;
    onStaffUsers?: (staffUsers: StaffUserItem[]) => void;
    onWhatsAppQueue?: (queue: WhatsAppMessageItem[]) => void;
    onWhatsAppLogs?: (logs: WhatsAppDispatchLog[]) => void;
  },
  tenantId: string = INDIVIDUAL_TENANT_ID
): Unsubscribe {
  const unsubPrivate = onSnapshot(
    tenantDocRef(tenantId, 'shop_private', 'config'),
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      const wsRaw = d.whatsappSettings as Partial<WhatsAppSettings> | undefined;
      callbacks.onShopPrivate({
        adminUser: String(d.adminUser || 'admin'),
        adminPass: String(d.adminPass || '1234'),
        expenseCategories: Array.isArray(d.expenseCategories) ? d.expenseCategories : [],
        incomeCategories: Array.isArray(d.incomeCategories) ? d.incomeCategories : [],
        whatsappSettings: wsRaw
          ? {
              simulationMode: Boolean(wsRaw.simulationMode ?? true),
              autoProcess: Boolean(wsRaw.autoProcess ?? true),
              reminderHoursBefore: Number(wsRaw.reminderHoursBefore) || 2,
            }
          : undefined,
      });
    },
    (error) =>
      handleFirestoreError(error, OperationType.GET, tenantDocPath(tenantId, 'shop_private/config'))
  );

  const unsubAllBarbers = onSnapshot(
    query(tenantCollectionRef(tenantId, 'barbers'), limit(100)),
    (snap) => {
      const items: BarberItem[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          name: String(d.name || ''),
          role: String(d.role || ''),
          commission: Number(d.commission) || 0,
          active: Boolean(d.active),
          phone: typeof d.phone === 'string' ? d.phone : undefined,
          email: typeof d.email === 'string' ? d.email : undefined,
          workHours: Array.isArray(d.workHours) ? (d.workHours as DayHours[]) : undefined,
        };
      });
      callbacks.onAllBarbers(items);
    },
    (error) =>
      handleFirestoreError(error, OperationType.LIST, tenantDocPath(tenantId, 'barbers'))
  );

  const unsubAbsences = onSnapshot(
    query(tenantCollectionRef(tenantId, 'barber_absences'), limit(200)),
    (snap) => {
      const items: BarberAbsenceItem[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          barberId: String(d.barberId || ''),
          barberName: String(d.barberName || ''),
          absenceType: (d.absenceType as AbsenceKind) || 'Folga',
          startDate: String(d.startDate || ''),
          endDate: String(d.endDate || ''),
          periodType: (d.periodType as AbsencePeriodType) || 'Dia Inteiro',
          startTime: String(d.startTime || '00:00'),
          endTime: String(d.endTime || '23:59'),
          reason: String(d.reason || ''),
        };
      });
      callbacks.onAbsences(items);
    },
    (error) =>
      handleFirestoreError(error, OperationType.LIST, tenantDocPath(tenantId, 'barber_absences'))
  );

  const unsubClients = onSnapshot(
    query(tenantCollectionRef(tenantId, 'clients'), limit(500)),
    (snap) => {
      const items: ClientItem[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          name: String(d.name || ''),
          phone: String(d.phone || ''),
          visits: Number(d.visits) || 0,
          lastVisit: String(d.lastVisit || ''),
          whatsappConsent: typeof d.whatsappConsent === 'boolean' ? d.whatsappConsent : undefined,
          whatsappConsentAt: typeof d.whatsappConsentAt === 'string' ? d.whatsappConsentAt : undefined,
          notes: typeof d.notes === 'string' ? d.notes : undefined,
        };
      });
      callbacks.onClients(items);
    },
    (error) =>
      handleFirestoreError(error, OperationType.LIST, tenantDocPath(tenantId, 'clients'))
  );

  const unsubAppointments = onSnapshot(
    query(tenantCollectionRef(tenantId, 'appointments'), limit(500)),
    (snap) => {
      const items: AppointmentItem[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          clientId: String(d.clientId || ''),
          clientName: String(d.clientName || ''),
          clientPhone: String(d.clientPhone || ''),
          serviceId: String(d.serviceId || ''),
          serviceName: String(d.serviceName || ''),
          price: Number(d.price) || 0,
          finalPrice: typeof d.finalPrice === 'number' ? d.finalPrice : undefined,
          commissionRate: typeof d.commissionRate === 'number' ? d.commissionRate : undefined,
          commissionAmount: typeof d.commissionAmount === 'number' ? d.commissionAmount : undefined,
          duration: typeof d.duration === 'number' ? d.duration : undefined,
          barberId: String(d.barberId || ''),
          barberName: String(d.barberName || ''),
          date: String(d.date || ''),
          time: String(d.time || ''),
          notes: typeof d.notes === 'string' ? d.notes : undefined,
          status: d.status as AppointmentItem['status'],
          payment: d.payment as AppointmentItem['payment'],
          bankAccountId: typeof d.bankAccountId === 'string' ? d.bankAccountId : undefined,
          bankAccountName: typeof d.bankAccountName === 'string' ? d.bankAccountName : undefined,
          whatsappConsent: typeof d.whatsappConsent === 'boolean' ? d.whatsappConsent : undefined,
          arrivedAt: typeof d.arrivedAt === 'string' ? d.arrivedAt : undefined,
          startedAt: typeof d.startedAt === 'string' ? d.startedAt : undefined,
          completedAt: typeof d.completedAt === 'string' ? d.completedAt : undefined,
        };
      });
      callbacks.onAppointments(items);
    },
    (error) =>
      handleFirestoreError(error, OperationType.LIST, tenantDocPath(tenantId, 'appointments'))
  );

  const unsubAccounts = onSnapshot(
    query(tenantCollectionRef(tenantId, 'bank_accounts'), limit(100)),
    (snap) => {
      const items: BankAccountItem[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          name: String(d.name || ''),
          type:
            d.type === 'Dinheiro / Caixa' ? 'Dinheiro / Caixa' : 'Conta Corrente',
          balance: Number(d.balance) || 0,
        };
      });
      callbacks.onBankAccounts(items);
    },
    (error) =>
      handleFirestoreError(error, OperationType.LIST, tenantDocPath(tenantId, 'bank_accounts'))
  );

  const unsubExpenses = onSnapshot(
    query(tenantCollectionRef(tenantId, 'expenses'), limit(500)),
    (snap) => {
      const items: ExpenseItem[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          description: String(d.description || ''),
          category: String(d.category || 'Outros'),
          amount: Number(d.amount) || 0,
          dueDate: String(d.dueDate || ''),
          status: d.status === 'Pago' ? 'Pago' : 'Pendente',
          paidDate: typeof d.paidDate === 'string' ? d.paidDate : undefined,
          bankAccountId: typeof d.bankAccountId === 'string' ? d.bankAccountId : undefined,
          bankAccountName: typeof d.bankAccountName === 'string' ? d.bankAccountName : undefined,
          notes: typeof d.notes === 'string' ? d.notes : undefined,
        };
      });
      callbacks.onExpenses(items);
    },
    (error) =>
      handleFirestoreError(error, OperationType.LIST, tenantDocPath(tenantId, 'expenses'))
  );

  const unsubEntries = onSnapshot(
    query(tenantCollectionRef(tenantId, 'financial_entries'), limit(500)),
    (snap) => {
      const items: FinancialEntryItem[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          type: d.type === 'Saída' ? 'Saída' : 'Entrada',
          description: String(d.description || ''),
          category: String(d.category || 'Outros'),
          amount: Number(d.amount) || 0,
          date: String(d.date || ''),
          payment: d.payment as FinancialEntryItem['payment'],
          bankAccountId: String(d.bankAccountId || ''),
          bankAccountName: String(d.bankAccountName || ''),
          notes: typeof d.notes === 'string' ? d.notes : undefined,
        };
      });
      callbacks.onFinancialEntries(items);
    },
    (error) =>
      handleFirestoreError(error, OperationType.LIST, tenantDocPath(tenantId, 'financial_entries'))
  );

  const unsubPublicBookings = onSnapshot(
    query(tenantCollectionRef(tenantId, 'public_bookings'), limit(100)),
    (snap) => {
      const items: PublicBookingDoc[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          clientName: String(d.clientName || ''),
          clientPhone: String(d.clientPhone || ''),
          serviceId: String(d.serviceId || ''),
          serviceName: String(d.serviceName || ''),
          price: Number(d.price) || 0,
          duration: typeof d.duration === 'number' ? d.duration : undefined,
          barberId: String(d.barberId || ''),
          barberName: String(d.barberName || ''),
          date: String(d.date || ''),
          time: String(d.time || ''),
          notes: typeof d.notes === 'string' ? d.notes : undefined,
          whatsappConsent: typeof d.whatsappConsent === 'boolean' ? d.whatsappConsent : undefined,
        };
      });
      callbacks.onPublicBookings(items);
    },
    (error) =>
      handleFirestoreError(error, OperationType.LIST, tenantDocPath(tenantId, 'public_bookings'))
  );

  const unsubPublicCancellations = onSnapshot(
    query(tenantCollectionRef(tenantId, 'public_cancellations'), limit(100)),
    (snap) => {
      const items: PublicCancellationDoc[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          phoneDigits: String(d.phoneDigits || ''),
          slotId: String(d.slotId || ''),
        };
      });
      callbacks.onPublicCancellations(items);
    },
    (error) =>
      handleFirestoreError(
        error,
        OperationType.LIST,
        tenantDocPath(tenantId, 'public_cancellations')
      )
  );

  const unsubStaffUsers = callbacks.onStaffUsers
    ? onSnapshot(
        query(tenantCollectionRef(tenantId, 'staff_users'), limit(100)),
        (snap) => {
          const items: StaffUserItem[] = snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: String(d.id || docSnap.id),
              name: String(d.name || ''),
              username: String(d.username || ''),
              passwordHash: String(d.passwordHash || ''),
              role: (d.role as StaffRole) || 'barbeiro',
              active: Boolean(d.active),
              barberId: typeof d.barberId === 'string' ? d.barberId : undefined,
              email: typeof d.email === 'string' ? d.email : undefined,
            };
          });
          callbacks.onStaffUsers?.(items);
        },
        (error) =>
          handleFirestoreError(error, OperationType.LIST, tenantDocPath(tenantId, 'staff_users'))
      )
    : () => {};

  const unsubWhatsAppQueue = callbacks.onWhatsAppQueue
    ? onSnapshot(
        query(tenantCollectionRef(tenantId, 'whatsapp_queue'), limit(300)),
        (snap) => {
          const items: WhatsAppMessageItem[] = snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: String(d.id || docSnap.id),
              appointmentId: String(d.appointmentId || ''),
              clientName: String(d.clientName || ''),
              clientPhone: String(d.clientPhone || ''),
              barberName: String(d.barberName || ''),
              appointmentDate: String(d.appointmentDate || ''),
              appointmentTime: String(d.appointmentTime || ''),
              messageType: (d.messageType as WhatsAppMessageType) || 'Confirmacao',
              messageText: String(d.messageText || ''),
              status: (d.status as WhatsAppMessageStatus) || 'Pendente',
              attempts: Number(d.attempts) || 0,
              scheduledFor: String(d.scheduledFor || ''),
              consentGranted: Boolean(d.consentGranted),
              processedAt: typeof d.processedAt === 'string' ? d.processedAt : undefined,
              lastError: typeof d.lastError === 'string' ? d.lastError : undefined,
            };
          });
          callbacks.onWhatsAppQueue?.(items);
        },
        (error) =>
          handleFirestoreError(error, OperationType.LIST, tenantDocPath(tenantId, 'whatsapp_queue'))
      )
    : () => {};

  const unsubWhatsAppLogs = callbacks.onWhatsAppLogs
    ? onSnapshot(
        query(tenantCollectionRef(tenantId, 'whatsapp_logs'), limit(300)),
        (snap) => {
          const items: WhatsAppDispatchLog[] = snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: String(d.id || docSnap.id),
              messageId: String(d.messageId || ''),
              clientName: String(d.clientName || ''),
              messageType: (d.messageType as WhatsAppMessageType) || 'Confirmacao',
              mode: d.mode === 'real' ? 'real' : 'simulacao',
              outcome:
                d.outcome === 'falha' || d.outcome === 'bloqueado' ? d.outcome : 'sucesso',
              detail: String(d.detail || ''),
              timestamp: String(d.timestamp || ''),
            };
          });
          callbacks.onWhatsAppLogs?.(items);
        },
        (error) =>
          handleFirestoreError(error, OperationType.LIST, tenantDocPath(tenantId, 'whatsapp_logs'))
      )
    : () => {};

  return () => {
    unsubPrivate();
    unsubAllBarbers();
    unsubAbsences();
    unsubClients();
    unsubAppointments();
    unsubAccounts();
    unsubExpenses();
    unsubEntries();
    unsubPublicBookings();
    unsubPublicCancellations();
    unsubStaffUsers();
    unsubWhatsAppQueue();
    unsubWhatsAppLogs();
  };
}

// --- Multi-Tenant Registry & Gmail Access Control ---

export function subscribeCompanies(
  role: UserAccessRole,
  scopedCompanyId: string,
  onData: (companies: CompanyItem[]) => void
): Unsubscribe {
  if (role !== 'master' && (!scopedCompanyId || scopedCompanyId === INDIVIDUAL_TENANT_ID)) {
    onData([]);
    return () => {};
  }

  const q =
    role === 'master'
      ? query(collection(db, 'companies'), limit(200))
      : query(collection(db, 'companies'), where('id', '==', scopedCompanyId), limit(1));

  return onSnapshot(
    q,
    (snap) => {
      const items: CompanyItem[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          name: String(d.name || 'Empresa'),
          ownerEmail: typeof d.ownerEmail === 'string' ? d.ownerEmail : undefined,
          ownerName: typeof d.ownerName === 'string' ? d.ownerName : undefined,
          suspended: Boolean(d.suspended),
        };
      });
      items.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'companies')
  );
}

export function subscribeAccessUsers(
  role: UserAccessRole,
  scopedCompanyId: string,
  onData: (users: CompanyAccessUser[]) => void
): Unsubscribe {
  if (role === 'secundario') {
    onData([]);
    return () => {};
  }
  if (role === 'principal' && (!scopedCompanyId || scopedCompanyId === INDIVIDUAL_TENANT_ID)) {
    onData([]);
    return () => {};
  }

  const q =
    role === 'master'
      ? query(collection(db, 'access_users'), limit(500))
      : query(
          collection(db, 'access_users'),
          where('companyId', '==', scopedCompanyId),
          limit(200)
        );

  return onSnapshot(
    q,
    (snap) => {
      const items: CompanyAccessUser[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: String(d.id || docSnap.id),
            email: String(d.email || docSnap.id).toLowerCase(),
            name: String(d.name || ''),
            companyId: String(d.companyId || INDIVIDUAL_TENANT_ID),
            companyName: String(d.companyName || 'Individual'),
            role: (d.role === 'principal' ? 'principal' : 'secundario') as CompanyUserRole,
            suspended: Boolean(d.suspended),
            createdBy: typeof d.createdBy === 'string' ? d.createdBy : undefined,
          };
        })
        .filter((u) => !isBootstrapMasterEmail(u.email));

      items.sort((a, b) => a.email.localeCompare(b.email, 'pt-BR'));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'access_users')
  );
}

const selfOnboardInFlight = new Map<string, Promise<AccessSessionInfo>>();

export async function provisionSelfOnboardCompanyInCloud(params: {
  email: string;
  ownerName?: string;
}): Promise<AccessSessionInfo> {
  const emailLower = String(params.email || '').trim().toLowerCase();
  if (!isValidEmailAddress(emailLower)) {
    throw new Error('E-mail Google inválido para auto-cadastro.');
  }

  const pending = selfOnboardInFlight.get(emailLower);
  if (pending) return pending;

  const task = (async (): Promise<AccessSessionInfo> => {
    const accessRef = doc(db, 'access_users', emailLower);
    const existingSnap = await getDoc(accessRef);
    if (existingSnap.exists()) {
      const d = existingSnap.data();
      if (d.suspended === true) {
        throw new Error('Seu acesso foi suspenso pelo administrador.');
      }
      return {
        role: d.role === 'principal' ? 'principal' : 'secundario',
        companyId: String(d.companyId || INDIVIDUAL_TENANT_ID),
        companyName: String(d.companyName || 'Empresa'),
        email: emailLower,
        name: String(d.name || params.ownerName || emailLower),
      };
    }

    const cleanOwnerName = clampStr(
      String(params.ownerName || '').trim() || emailLower.split('@')[0],
      120
    );
    const firstName = cleanOwnerName.split(/\s+/)[0] || cleanOwnerName;
    const companyName = clampStr(`Barbearia de ${firstName}`, 120);
    const companyId = sanitizeFirestoreId(
      `emp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      'emp'
    );

    const batch = writeBatch(db);
    batch.set(doc(db, 'companies', companyId), {
      id: companyId,
      name: companyName,
      ownerEmail: emailLower,
      ownerName: cleanOwnerName,
      suspended: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(accessRef, {
      id: emailLower,
      email: emailLower,
      name: cleanOwnerName,
      companyId,
      companyName,
      role: 'principal',
      suspended: false,
      createdBy: 'self-onboard',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `companies/${companyId}`);
    }

    const starterState = createCompanyStarterState(companyName, cleanOwnerName);
    safeStorage.set(getTenantStorageKey(companyId), JSON.stringify(starterState));
    try {
      await seedCloudFromState(starterState, companyId);
    } catch (seedErr) {
      console.error('Aviso: falha ao semear dados iniciais da nova empresa:', seedErr);
    }

    return {
      role: 'principal',
      companyId,
      companyName,
      email: emailLower,
      name: cleanOwnerName,
    };
  })();

  selfOnboardInFlight.set(emailLower, task);
  try {
    return await task;
  } finally {
    selfOnboardInFlight.delete(emailLower);
  }
}

export async function createIsolatedCompanyInCloud(params: {
  name: string;
  ownerEmail?: string;
  ownerName?: string;
  createdByEmail: string;
}): Promise<CompanyItem> {
  const cleanName = clampStr(params.name.trim(), 120);
  if (!cleanName) {
    throw new Error('Informe o nome da empresa.');
  }

  const cleanOwnerEmail = String(params.ownerEmail || '')
    .trim()
    .toLowerCase();
  const cleanOwnerName = clampStr(String(params.ownerName || '').trim(), 120);

  if (cleanOwnerEmail) {
    if (!isValidEmailAddress(cleanOwnerEmail)) {
      throw new Error('Informe um e-mail Gmail válido para o Administrador Principal.');
    }
    if (isBootstrapMasterEmail(cleanOwnerEmail)) {
      throw new Error('O e-mail Master não pode ser cadastrado como administrador de cliente.');
    }
  }

  const companyId = sanitizeFirestoreId(
    `emp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    'emp'
  );

  const companyDoc: Record<string, unknown> = {
    id: companyId,
    name: cleanName,
    suspended: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanOwnerEmail) companyDoc.ownerEmail = cleanOwnerEmail;
  if (cleanOwnerName) companyDoc.ownerName = cleanOwnerName;

  const batch = writeBatch(db);
  batch.set(doc(db, 'companies', companyId), companyDoc);

  if (cleanOwnerEmail) {
    batch.set(doc(db, 'access_users', cleanOwnerEmail), {
      id: cleanOwnerEmail,
      email: cleanOwnerEmail,
      name: cleanOwnerName || cleanOwnerEmail.split('@')[0],
      companyId,
      companyName: cleanName,
      role: 'principal',
      suspended: false,
      createdBy: clampStr(params.createdByEmail.toLowerCase(), 160),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `companies/${companyId}`);
  }

  const starterState = createCompanyStarterState(cleanName, cleanOwnerName);
  safeStorage.set(getTenantStorageKey(companyId), JSON.stringify(starterState));
  await seedCloudFromState(starterState, companyId);

  return {
    id: companyId,
    name: cleanName,
    ownerEmail: cleanOwnerEmail || undefined,
    ownerName: cleanOwnerName || undefined,
    suspended: false,
  };
}

export async function toggleCompanySuspendedInCloud(
  companyId: string,
  suspended: boolean
): Promise<void> {
  const safeId = sanitizeFirestoreId(companyId, 'emp');
  if (!safeId || safeId === INDIVIDUAL_TENANT_ID) return;
  const path = `companies/${safeId}`;
  try {
    await updateDoc(doc(db, 'companies', safeId), {
      suspended: Boolean(suspended),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCompanyNameInCloud(
  companyId: string,
  name: string
): Promise<void> {
  const safeId = sanitizeFirestoreId(companyId, 'emp');
  const cleanName = clampStr(name.trim(), 120);
  if (!safeId || safeId === INDIVIDUAL_TENANT_ID || !cleanName) return;
  const path = `companies/${safeId}`;
  try {
    await updateDoc(doc(db, 'companies', safeId), {
      name: cleanName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCompanyFromCloud(
  companyId: string,
  linkedUsers: CompanyAccessUser[]
): Promise<void> {
  const safeId = sanitizeFirestoreId(companyId, 'emp');
  if (!safeId || safeId === INDIVIDUAL_TENANT_ID) return;

  const subcollections = [
    'services',
    'barbers',
    'barber_absences',
    'busy_slots',
    'public_bookings',
    'public_cancellations',
    'clients',
    'appointments',
    'bank_accounts',
    'expenses',
    'financial_entries',
    'staff_users',
    'whatsapp_queue',
    'whatsapp_logs',
  ];

  const ops: BatchOp[] = [];
  for (const sub of subcollections) {
    try {
      const snap = await getDocs(collection(db, 'companies', safeId, sub));
      snap.docs.forEach((d) => {
        ops.push({ type: 'delete', path: `companies/${safeId}/${sub}/${d.id}` });
      });
    } catch {
      // ignore missing subcollection
    }
  }

  ops.push({ type: 'delete', path: `companies/${safeId}/shop_public/info` });
  ops.push({ type: 'delete', path: `companies/${safeId}/shop_private/config` });

  linkedUsers
    .filter((u) => u.companyId === safeId)
    .forEach((u) => {
      ops.push({ type: 'delete', path: `access_users/${u.email.toLowerCase()}` });
    });

  ops.push({ type: 'delete', path: `companies/${safeId}` });

  await commitOperationsInBatches(ops);
  safeStorage.remove(getTenantStorageKey(safeId));
}

export async function upsertAccessUserInCloud(params: {
  email: string;
  name: string;
  companyId: string;
  companyName: string;
  role: CompanyUserRole;
  createdByEmail: string;
}): Promise<void> {
  const emailLower = params.email.trim().toLowerCase();
  if (!isValidEmailAddress(emailLower)) {
    throw new Error('Informe um endereço Gmail válido.');
  }
  if (isBootstrapMasterEmail(emailLower)) {
    throw new Error('O Proprietário Master já possui acesso total e não pode ser alterado aqui.');
  }

  const cleanName = clampStr(params.name.trim() || emailLower.split('@')[0], 120);
  const targetCompanyId =
    params.companyId === INDIVIDUAL_TENANT_ID
      ? INDIVIDUAL_TENANT_ID
      : sanitizeFirestoreId(params.companyId, 'emp');
  const cleanCompanyName = clampStr(
    params.companyName.trim() ||
      (targetCompanyId === INDIVIDUAL_TENANT_ID ? 'Individual' : 'Empresa'),
    120
  );

  const userRef = doc(db, 'access_users', emailLower);
  const path = `access_users/${emailLower}`;

  try {
    const existingSnap = await getDoc(userRef);
    if (existingSnap.exists()) {
      await updateDoc(userRef, {
        name: cleanName,
        companyId: targetCompanyId,
        companyName: cleanCompanyName,
        role: params.role,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(userRef, {
        id: emailLower,
        email: emailLower,
        name: cleanName,
        companyId: targetCompanyId,
        companyName: cleanCompanyName,
        role: params.role,
        suspended: false,
        createdBy: clampStr(params.createdByEmail.toLowerCase(), 160),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function toggleAccessUserSuspendedInCloud(
  email: string,
  suspended: boolean
): Promise<void> {
  const emailLower = email.trim().toLowerCase();
  if (!isValidEmailAddress(emailLower) || isBootstrapMasterEmail(emailLower)) return;
  const path = `access_users/${emailLower}`;
  try {
    await updateDoc(doc(db, 'access_users', emailLower), {
      suspended: Boolean(suspended),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAccessUserFromCloud(email: string): Promise<void> {
  const emailLower = email.trim().toLowerCase();
  if (!isValidEmailAddress(emailLower) || isBootstrapMasterEmail(emailLower)) return;
  await deleteSingleDoc(`access_users/${emailLower}`);
}

export function subscribePlatformMasters(
  isMaster: boolean,
  onData: (masters: PlatformMasterItem[]) => void
): Unsubscribe {
  if (!isMaster) {
    onData([]);
    return () => {};
  }
  const q = query(collection(db, 'platform_masters'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items: PlatformMasterItem[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: String(d.id || docSnap.id),
            email: String(d.email || docSnap.id).toLowerCase(),
            name: String(d.name || ''),
            active: Boolean(d.active),
            createdBy: typeof d.createdBy === 'string' ? d.createdBy : undefined,
          };
        })
        .filter((m) => !isBootstrapMasterEmail(m.email));

      items.sort((a, b) => a.email.localeCompare(b.email, 'pt-BR'));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'platform_masters')
  );
}

export async function upsertPlatformMasterInCloud(params: {
  email: string;
  name?: string;
  createdByEmail: string;
}): Promise<void> {
  const emailLower = String(params.email || '').trim().toLowerCase();
  if (!isValidEmailAddress(emailLower)) {
    throw new Error('Informe um e-mail Google válido para o novo Master.');
  }
  if (isBootstrapMasterEmail(emailLower)) {
    throw new Error('O Proprietário Bootstrap já é Master permanente.');
  }

  const cleanName = clampStr(String(params.name || '').trim() || 'Master da Plataforma', 120);
  const masterRef = doc(db, 'platform_masters', emailLower);
  const path = `platform_masters/${emailLower}`;

  try {
    const existingSnap = await getDoc(masterRef);
    if (existingSnap.exists()) {
      await updateDoc(masterRef, {
        name: cleanName,
        active: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(masterRef, {
        id: emailLower,
        email: emailLower,
        name: cleanName,
        active: true,
        createdBy: clampStr(params.createdByEmail.toLowerCase(), 160),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function togglePlatformMasterActiveInCloud(
  email: string,
  active: boolean
): Promise<void> {
  const emailLower = String(email || '').trim().toLowerCase();
  if (!isValidEmailAddress(emailLower) || isBootstrapMasterEmail(emailLower)) return;
  const path = `platform_masters/${emailLower}`;
  try {
    await updateDoc(doc(db, 'platform_masters', emailLower), {
      active: Boolean(active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePlatformMasterFromCloud(email: string): Promise<void> {
  const emailLower = String(email || '').trim().toLowerCase();
  if (!isValidEmailAddress(emailLower) || isBootstrapMasterEmail(emailLower)) return;
  await deleteSingleDoc(`platform_masters/${emailLower}`);
}

export interface UserOnboardingProfile {
  email: string;
  ownerName: string;
  phone: string;
  shopName?: string;
  phoneVerified?: boolean;
  completed: boolean;
}

export async function getUserOnboardingStatus(
  email: string
): Promise<UserOnboardingProfile | null> {
  const emailLower = String(email || '').trim().toLowerCase();
  if (!isValidEmailAddress(emailLower)) return null;
  const path = `user_onboarding/${emailLower}`;
  try {
    const snap = await getDoc(doc(db, 'user_onboarding', emailLower));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      email: String(d.email || emailLower),
      ownerName: String(d.ownerName || ''),
      phone: String(d.phone || ''),
      shopName: typeof d.shopName === 'string' ? d.shopName : undefined,
      phoneVerified: d.phoneVerified === true,
      completed: Boolean(d.completed),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return null;
  }
}

export async function saveUserOnboardingStatus(params: {
  email: string;
  ownerName: string;
  phone: string;
  shopName?: string;
  phoneVerified?: boolean;
  completed: boolean;
}): Promise<void> {
  const emailLower = String(params.email || '').trim().toLowerCase();
  if (!isValidEmailAddress(emailLower)) return;
  const cleanName = clampStr(params.ownerName.trim(), 120);
  const cleanPhone = clampStr(params.phone.trim(), 30);
  const optionalFields: { shopName?: string; phoneVerified?: boolean } = {};
  if (typeof params.shopName === 'string') {
    optionalFields.shopName = clampStr(params.shopName.trim(), 120);
  }
  if (typeof params.phoneVerified === 'boolean') {
    optionalFields.phoneVerified = params.phoneVerified;
  }
  const ref = doc(db, 'user_onboarding', emailLower);
  const path = `user_onboarding/${emailLower}`;

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        ownerName: cleanName,
        phone: cleanPhone,
        ...optionalFields,
        completed: Boolean(params.completed),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        email: emailLower,
        ownerName: cleanName,
        phone: cleanPhone,
        ...optionalFields,
        completed: Boolean(params.completed),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
