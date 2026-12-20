export interface DayHours {
  day: string;
  open: boolean;
  start: string;
  end: string;
  lunchStart: string;
  lunchEnd: string;
}

export interface ShopSettings {
  name: string;
  slogan: string;
  phone: string;
  logo: string;
  cep: string;
  street: string;
  number: string;
  neighborhood: string;
  city: string;
  state: string;
  mapsUrl: string;
  adminUser: string;
  adminPass: string;
  hours: DayHours[];
  themeMode?: 'dark' | 'light';
  brandPrimary?: string;
  brandSecondary?: string;
  brandPalette?: string[];
}

export interface ServiceItem {
  id: string;
  name: string;
  price: number;
  duration: number;
  desc: string;
}

export interface BarberItem {
  id: string;
  name: string;
  role: string;
  commission: number;
  active: boolean;
  phone?: string;
  email?: string;
  workHours?: DayHours[];
}

export interface ClientItem {
  id: string;
  name: string;
  phone: string;
  visits: number;
  lastVisit: string;
  whatsappConsent?: boolean;
  whatsappConsentAt?: string;
  notes?: string;
}

export type AppointmentStatus =
  | 'Aguardando'
  | 'Confirmado'
  | 'Cliente Chegou'
  | 'Em Atendimento'
  | 'Concluído'
  | 'Faltou'
  | 'Cancelado';

export type PaymentMethod =
  | 'PIX'
  | 'Cartão Débito'
  | 'Cartão Crédito'
  | 'Dinheiro'
  | 'Pix'
  | 'Cartão';

export interface AppointmentItem {
  id: string;
  clientId: string;
  clientName: string;
  clientPhone: string;
  serviceId: string;
  serviceName: string;
  price: number;
  finalPrice?: number;
  commissionRate?: number;
  commissionAmount?: number;
  barberId: string;
  barberName: string;
  date: string;
  time: string;
  notes?: string;
  status: AppointmentStatus;
  payment: PaymentMethod;
  duration?: number;
  bankAccountId?: string;
  bankAccountName?: string;
  whatsappConsent?: boolean;
  arrivedAt?: string;
  startedAt?: string;
  completedAt?: string;
}

export type AbsencePeriodType =
  | 'Dia Inteiro'
  | 'Manhã'
  | 'Tarde'
  | 'Noite'
  | 'Horário Personalizado';

export type AbsenceKind = 'Folga' | 'Férias' | 'Bloqueio';

export interface BarberAbsenceItem {
  id: string;
  barberId: string;
  barberName: string;
  absenceType?: AbsenceKind;
  startDate: string;
  endDate: string;
  periodType: AbsencePeriodType;
  startTime: string;
  endTime: string;
  reason: string;
}

export type BankAccountType = 'Conta Corrente' | 'Dinheiro / Caixa';

export interface BankAccountItem {
  id: string;
  name: string;
  type: BankAccountType;
  balance: number;
}

export type ExpenseCategory = string;

export type ExpenseStatus = 'Pendente' | 'Pago';

export interface ExpenseItem {
  id: string;
  description: string;
  category: ExpenseCategory;
  amount: number;
  dueDate: string;
  status: ExpenseStatus;
  paidDate?: string;
  bankAccountId?: string;
  bankAccountName?: string;
  notes?: string;
}

export type FinancialEntryType = 'Entrada' | 'Saída';

export interface FinancialEntryItem {
  id: string;
  type: FinancialEntryType;
  description: string;
  category: string;
  amount: number;
  date: string;
  payment: PaymentMethod;
  bankAccountId: string;
  bankAccountName: string;
  notes?: string;
}

export type CategoryKind = 'Receita' | 'Despesa';

export type StaffRole = 'proprietario' | 'recepcionista' | 'barbeiro';

export interface StaffUserItem {
  id: string;
  name: string;
  username: string;
  passwordHash: string;
  role: StaffRole;
  active: boolean;
  barberId?: string;
  email?: string;
  updatedAt?: string;
}

export interface StaffSession {
  userId: string;
  name: string;
  username: string;
  role: StaffRole;
  barberId?: string;
}

export type WhatsAppMessageType = 'Confirmacao' | 'Lembrete' | 'Cancelamento';

export type WhatsAppMessageStatus =
  | 'Pendente'
  | 'Simulado'
  | 'Enviado'
  | 'Falhou'
  | 'Sem Consentimento';

export interface WhatsAppMessageItem {
  id: string;
  appointmentId: string;
  clientName: string;
  clientPhone: string;
  barberName: string;
  appointmentDate: string;
  appointmentTime: string;
  messageType: WhatsAppMessageType;
  messageText: string;
  status: WhatsAppMessageStatus;
  attempts: number;
  scheduledFor: string;
  consentGranted: boolean;
  processedAt?: string;
  lastError?: string;
}

export interface WhatsAppDispatchLog {
  id: string;
  messageId: string;
  clientName: string;
  messageType: WhatsAppMessageType;
  mode: 'simulacao' | 'real';
  outcome: 'sucesso' | 'falha' | 'bloqueado';
  detail: string;
  timestamp: string;
}

export interface WhatsAppSettings {
  simulationMode: boolean;
  autoProcess: boolean;
  reminderHoursBefore: number;
}

export interface AppState {
  settings: ShopSettings;
  services: ServiceItem[];
  barbers: BarberItem[];
  clients: ClientItem[];
  appointments: AppointmentItem[];
  absences: BarberAbsenceItem[];
  bankAccounts: BankAccountItem[];
  expenses: ExpenseItem[];
  expenseCategories: string[];
  incomeCategories: string[];
  financialEntries: FinancialEntryItem[];
  staffUsers: StaffUserItem[];
  whatsappQueue: WhatsAppMessageItem[];
  whatsappLogs: WhatsAppDispatchLog[];
  whatsappSettings: WhatsAppSettings;
}

export interface BookingDraft {
  service: ServiceItem | null;
  barber: BarberItem | null;
  date: string;
  time: string | null;
}

export type AdminTab =
  | 'dashboard'
  | 'meu-dia'
  | 'agenda'
  | 'servicos'
  | 'equipe'
  | 'ausencias'
  | 'clientes'
  | 'financeiro'
  | 'whatsapp'
  | 'empresas'
  | 'configuracoes';

export type CompanyUserRole = 'principal' | 'secundario';
export type UserAccessRole = 'master' | CompanyUserRole;

export interface CompanyItem {
  id: string;
  name: string;
  ownerEmail?: string;
  ownerName?: string;
  suspended?: boolean;
}

export interface CompanyAccessUser {
  id: string;
  email: string;
  name: string;
  companyId: string;
  companyName: string;
  role: CompanyUserRole;
  suspended?: boolean;
  createdBy?: string;
}

export interface PlatformMasterItem {
  id: string;
  email: string;
  name: string;
  active: boolean;
  createdBy?: string;
}

export interface AccessSessionInfo {
  role: UserAccessRole;
  companyId: string;
  companyName: string;
  email: string;
  name: string;
}

export interface ToastMessage {
  id: string;
  message: string;
  type: 'success' | 'error';
}
