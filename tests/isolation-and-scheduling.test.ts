import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCsvString,
  buildWhatsAppMessageText,
  checkAppointmentConflict,
  computeSlotStatuses,
  createCompanyStarterState,
  getAppointmentCommission,
  getAppointmentRevenue,
  getDefaultHours,
  getEffectiveBarberHours,
  getTenantStorageKey,
  getTodayStr,
  hashStaffPassword,
  INDIVIDUAL_TENANT_ID,
  sanitizeSafeExternalUrl,
  STORAGE_KEY,
  verifyStaffPassword,
} from '../src/data/defaultState.ts';
import {
  DEFAULT_BRAND_PRIMARY,
  DEFAULT_BRAND_SECONDARY,
  deriveSecondaryColor,
  extractPaletteFromRgbaPixels,
  getAccessibleAccentForBg,
  getContrastRatio,
  getContrastTextColor,
} from '../src/utils/logoPalette.ts';
import type { AppointmentItem, BarberAbsenceItem, BarberItem, DayHours } from '../src/types/barber.ts';

test('Multi-tenant isolation: storage keys and company starter data do not leak across tenants', () => {
  assert.equal(getTenantStorageKey(INDIVIDUAL_TENANT_ID), STORAGE_KEY);
  assert.equal(getTenantStorageKey('empresa_alpha'), `${STORAGE_KEY}__empresa_alpha`);
  assert.notEqual(getTenantStorageKey('empresa_alpha'), getTenantStorageKey('empresa_beta'));

  const alpha = createCompanyStarterState('Barbearia Alpha', 'Carlos Silva');
  const beta = createCompanyStarterState('Barbearia Beta', 'Marcos Souza');

  assert.equal(alpha.settings.name, 'Barbearia Alpha');
  assert.equal(beta.settings.name, 'Barbearia Beta');
  assert.equal(alpha.clients.length, 0);
  assert.equal(alpha.appointments.length, 0);
  assert.equal(alpha.expenses.length, 0);
  assert.equal(alpha.barbers[0].name, 'Carlos Silva');
  assert.equal(beta.barbers[0].name, 'Marcos Souza');
});

test('Firestore rules enforce tenant isolation and role-based access boundaries', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  assert.match(rules, /match \/companies\/\{companyId\}/);
  assert.match(rules, /match \/platform_masters\/\{emailKey\}/);
  assert.match(rules, /isBootstrapMaster\(\)/);
  assert.match(rules, /'ftrsolucoesemtecnologia@gmail\.com'/);
  assert.doesNotMatch(rules, /fernandobatistasena@gmail\.com/);
  assert.match(rules, /isDelegatedMaster\(\)/);
  assert.match(rules, /isAccessUserActive\(\)/);
  assert.match(rules, /isCompanyActive\(companyId\)/);
  assert.match(rules, /isCompanyStaff\(companyId\)/);
  assert.match(rules, /match \/staff_users\/\{userId\}/);
  assert.match(rules, /match \/whatsapp_queue\/\{msgId\}/);
  assert.match(rules, /match \/whatsapp_logs\/\{logId\}/);
  assert.match(rules, /themeMode/);
  assert.match(rules, /brandPrimary/);
  assert.match(rules, /brandSecondary/);
  assert.match(rules, /brandPalette/);
  assert.match(rules, /mapsUrl\.matches\('\^https\?:\/\/\.\+'\)/);
});

test('Scheduling rules: per-barber workHours, lunch breaks, absences, and overlapping services block conflicts', () => {
  const shopHours = getDefaultHours();
  const customHours: DayHours[] = shopHours.map((d, idx) =>
    idx === 1 // Segunda-feira
      ? { ...d, open: true, start: '10:00', end: '18:00', lunchStart: '12:00', lunchEnd: '13:30' }
      : idx === 2 // Terça-feira fechada para este barbeiro
        ? { ...d, open: false }
        : d
  );

  const barber: BarberItem = {
    id: 'b_custom',
    name: 'Lucas',
    role: 'Barbeiro',
    commission: 50,
    active: true,
    workHours: customHours,
  };

  assert.equal(getEffectiveBarberHours(barber, shopHours)[1].start, '10:00');
  assert.equal(getEffectiveBarberHours(undefined, shopHours)[1].start, '09:00');

  const existingAppts: AppointmentItem[] = [
    {
      id: 'ap_1',
      clientId: 'c1',
      clientName: 'Pedro',
      clientPhone: '38999990000',
      serviceId: 's3',
      serviceName: 'Combo',
      price: 65,
      duration: 45,
      barberId: 'b_custom',
      barberName: 'Lucas',
      date: '2026-12-14', // Segunda-feira
      time: '10:30',
      status: 'Confirmado',
      payment: 'PIX',
    },
    {
      id: 'ap_noshow',
      clientId: 'c2',
      clientName: 'Renato',
      clientPhone: '38988887777',
      serviceId: 's1',
      serviceName: 'Corte',
      price: 40,
      duration: 30,
      barberId: 'b_custom',
      barberName: 'Lucas',
      date: '2026-12-14',
      time: '14:00',
      status: 'Faltou',
      payment: 'PIX',
    },
  ];

  const absences: BarberAbsenceItem[] = [
    {
      id: 'abs_1',
      barberId: 'b_custom',
      barberName: 'Lucas',
      absenceType: 'Bloqueio',
      startDate: '2026-12-14',
      endDate: '2026-12-14',
      periodType: 'Horário Personalizado',
      startTime: '15:00',
      endTime: '16:00',
      reason: 'Consulta médica',
    },
  ];

  // 1) Closed day for this specific barber (Tuesday 2026-12-15)
  const closedDay = checkAppointmentConflict({
    barberId: 'b_custom',
    date: '2026-12-15',
    time: '11:00',
    durationMin: 30,
    appointments: existingAppts,
    absences,
    shopHours,
    barber,
  });
  assert.equal(closedDay.hasConflict, true);
  assert.equal(closedDay.conflictKind, 'closed');

  // 2) Before barber opening time (09:30 < 10:00)
  const beforeOpen = checkAppointmentConflict({
    barberId: 'b_custom',
    date: '2026-12-14',
    time: '09:30',
    durationMin: 30,
    appointments: existingAppts,
    absences,
    shopHours,
    barber,
  });
  assert.equal(beforeOpen.hasConflict, true);
  assert.equal(beforeOpen.conflictKind, 'bounds');

  // 3) Lunch break overlap (11:45 + 30m crosses 12:00–13:30)
  const lunchOverlap = checkAppointmentConflict({
    barberId: 'b_custom',
    date: '2026-12-14',
    time: '11:45',
    durationMin: 30,
    appointments: existingAppts,
    absences,
    shopHours,
    barber,
  });
  assert.equal(lunchOverlap.hasConflict, true);
  assert.equal(lunchOverlap.conflictKind, 'lunch');

  // 4) Absence overlap (14:45 + 30m crosses 15:00–16:00)
  const absenceOverlap = checkAppointmentConflict({
    barberId: 'b_custom',
    date: '2026-12-14',
    time: '14:45',
    durationMin: 30,
    appointments: existingAppts,
    absences,
    shopHours,
    barber,
  });
  assert.equal(absenceOverlap.hasConflict, true);
  assert.equal(absenceOverlap.conflictKind, 'absence');

  // 5) Service overlap against ap_1 (10:30–11:15): booking 10:15 for 30m overlaps!
  const apptOverlap = checkAppointmentConflict({
    barberId: 'b_custom',
    date: '2026-12-14',
    time: '10:15',
    durationMin: 30,
    appointments: existingAppts,
    absences,
    shopHours,
    barber,
  });
  assert.equal(apptOverlap.hasConflict, true);
  assert.equal(apptOverlap.conflictKind, 'appointment');

  // 6) Rescheduling same appointment excludes itself
  const selfReschedule = checkAppointmentConflict({
    barberId: 'b_custom',
    date: '2026-12-14',
    time: '10:30',
    durationMin: 45,
    appointments: existingAppts,
    absences,
    shopHours,
    barber,
    excludeAppointmentId: 'ap_1',
  });
  assert.equal(selfReschedule.hasConflict, false);

  // 7) 'Faltou' frees the 14:00 slot
  const freedSlot = checkAppointmentConflict({
    barberId: 'b_custom',
    date: '2026-12-14',
    time: '14:00',
    durationMin: 30,
    appointments: existingAppts,
    absences,
    shopHours,
    barber,
  });
  assert.equal(freedSlot.hasConflict, false);

  // 8) computeSlotStatuses marks busy/absence/bounds consistently
  const statuses = computeSlotStatuses({
    slots: ['10:00', '10:30', '12:00', '14:00', '15:00'],
    serviceDurationMin: 30,
    scheduleStart: '10:00',
    scheduleEnd: '18:00',
    lunchStart: '12:00',
    lunchEnd: '13:30',
    busyIntervals: [{ startMin: 10 * 60 + 30, endMin: 11 * 60 + 15 }],
    absences: [{ startTime: '15:00', endTime: '16:00', reason: 'Consulta médica' }],
  });
  assert.deepEqual(
    statuses.map((s) => ({ time: s.time, available: s.available, reason: s.reason })),
    [
      { time: '10:00', available: true, reason: undefined },
      { time: '10:30', available: false, reason: 'busy' },
      { time: '12:00', available: false, reason: 'bounds' },
      { time: '14:00', available: true, reason: undefined },
      { time: '15:00', available: false, reason: 'absence' },
    ]
  );
});

test('Financial protection & frozen snapshots preserve historical revenue and commission after staff updates', () => {
  // Barber rate later edited from 50% to 70%, or barber deleted from map
  const updatedBarberMap = new Map<string, BarberItem>([
    ['b_hist', { id: 'b_hist', name: 'Novo Nome', role: 'Barbeiro', commission: 70, active: true }],
  ]);

  const historicalAppt: AppointmentItem = {
    id: 'hist_1',
    clientId: 'c1',
    clientName: 'Cliente Antigo',
    clientPhone: '38999991111',
    serviceId: 's1',
    serviceName: 'Corte',
    price: 40,
    finalPrice: 55,
    commissionRate: 50,
    commissionAmount: 27.5,
    barberId: 'b_hist',
    barberName: 'Barbeiro Original',
    date: '2026-12-01',
    time: '10:00',
    status: 'Concluído',
    payment: 'PIX',
  };

  // Must preserve frozen finalPrice (55) and frozen commissionAmount (27.5), NOT 70% of 55
  assert.equal(getAppointmentRevenue(historicalAppt), 55);
  assert.equal(getAppointmentCommission(historicalAppt, updatedBarberMap), 27.5);
  assert.equal(getAppointmentCommission(historicalAppt, new Map()), 27.5);
});

test('Security & helpers: PBKDF2 password hashing/verification, CSV UTF-8 BOM escaping, and WhatsApp templates', async () => {
  const hash = await hashStaffPassword('MinhaSenha#2026');
  assert.ok(hash.startsWith('pbkdf2$'));
  assert.equal(await verifyStaffPassword('MinhaSenha#2026', hash), true);
  assert.equal(await verifyStaffPassword('SenhaErrada', hash), false);

  const csv = buildCsvString(['Profissional', 'Observação', 'Valor'], [['Lucas; Jr', 'Corte "Especial"', 65]]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /"Lucas; Jr";"Corte ""Especial""";65/);

  const msg = buildWhatsAppMessageText({
    shopName: 'FSena Barber',
    clientName: 'João',
    serviceName: 'Degradê',
    barberName: 'Fábio',
    date: '2026-12-20',
    time: '15:00',
    type: 'Confirmacao',
  });
  assert.match(msg, /20\/12\/2026/);
  assert.match(msg, /FSena Barber/);
});

test('Logo palette generator & WCAG contrast helpers work cleanly in dark and light themes', () => {
  // Empty / pure white or transparent buffers fall back to default amber palette
  const transparentPixels = new Uint8ClampedArray([
    255, 255, 255, 0,
    255, 255, 255, 255,
    0, 0, 0, 255,
  ]);
  const fallback = extractPaletteFromRgbaPixels(transparentPixels);
  assert.equal(fallback.primary, DEFAULT_BRAND_PRIMARY);
  assert.equal(fallback.secondary, DEFAULT_BRAND_SECONDARY);

  // Buffer dominated by deep royal blue + white background + crimson accent pixels
  const pixels: number[] = [];
  for (let i = 0; i < 40; i++) pixels.push(255, 255, 255, 255); // white bg ignored
  for (let i = 0; i < 30; i++) pixels.push(30, 64, 175, 255); // royal blue primary
  for (let i = 0; i < 15; i++) pixels.push(220, 38, 38, 255); // crimson secondary
  const extracted = extractPaletteFromRgbaPixels(new Uint8ClampedArray(pixels));

  assert.ok(extracted.palette.length >= 2);
  // Primary should be blueish (b > r and b > g)
  const primB = parseInt(extracted.primary.slice(5, 7), 16);
  const primR = parseInt(extracted.primary.slice(1, 3), 16);
  assert.ok(primB > primR, `Expected blue primary, got ${extracted.primary}`);

  // Contrast text color picks white for dark blue and black for bright amber
  assert.equal(getContrastTextColor('#1e3a8a'), '#ffffff');
  assert.equal(getContrastTextColor('#f59e0b'), '#000000');

  // Accessible accent adjustment enforces WCAG AA >= 4.5 on both Light (#ffffff) and Dark (#13151A)
  const lightAccent = getAccessibleAccentForBg('#facc15', '#ffffff', 4.5);
  assert.ok(getContrastRatio(lightAccent, '#ffffff') >= 4.5);

  const darkAccent = getAccessibleAccentForBg('#1e3a8a', '#13151A', 4.5);
  assert.ok(getContrastRatio(darkAccent, '#13151A') >= 4.5);

  // Derived secondary stays a valid 6-char hex and differs from primary
  const sec = deriveSecondaryColor('#2563eb');
  assert.match(sec, /^#[0-9a-f]{6}$/);
  assert.notEqual(sec, '#2563eb');
});

test('Production safeguards: external URL sanitizer rejects unsafe schemes and new companies do not use default PIN', () => {
  assert.equal(sanitizeSafeExternalUrl('https://maps.google.com/?q=barber'), 'https://maps.google.com/?q=barber');
  assert.equal(sanitizeSafeExternalUrl('http://example.com/mapa'), 'http://example.com/mapa');
  assert.equal(sanitizeSafeExternalUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeSafeExternalUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(sanitizeSafeExternalUrl('vbscript:msgbox(1)'), '');
  assert.equal(sanitizeSafeExternalUrl('not-a-url'), '');
  assert.equal(sanitizeSafeExternalUrl(''), '');

  const c1 = createCompanyStarterState('Barbearia Um', 'Dono Um');
  const c2 = createCompanyStarterState('Barbearia Dois', 'Dono Dois');
  assert.notEqual(c1.settings.adminPass, '1234');
  assert.notEqual(c1.settings.adminPass, c2.settings.adminPass);

  // Local calendar date check (prevents UTC rollover after 21:00 BRT)
  const now = new Date();
  const expectedLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  assert.equal(getTodayStr(), expectedLocal);

  // Firebase project wiring & busy_slots future-date rule check
  const cfg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8'));
  assert.equal(cfg.projectId, 'ftrsolucoestecnologia');
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /existing\(\)\.date >= ''/);
  assert.match(rules, /'shopName'/);
  assert.doesNotMatch(rules, /'phoneVerified'/);
});
