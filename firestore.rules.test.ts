// Phase 0 Security Rules Verification Suite (for Firebase Rules Unit Testing / Emulator)
// Verifies that all "Dirty Dozen" adversarial payloads are rejected with PERMISSION_DENIED.

export const DIRTY_DOZEN_CASES = [
  { name: '1. Unauthenticated read of /clients/c1', path: 'clients/c1', op: 'get', auth: null },
  { name: '2. Unauthenticated list of /appointments', path: 'appointments', op: 'list', auth: null },
  { name: '3. Unauthenticated read of /shop_private/config', path: 'shop_private/config', op: 'get', auth: null },
  {
    name: '4. Unverified admin email spoofing write to /services/s1',
    path: 'services/s1',
    op: 'create',
    auth: { uid: 'spoof', email: 'ftrsolucoesemtecnologia@gmail.com', email_verified: false },
  },
  {
    name: '5. Shadow field injection on /services/s1',
    path: 'services/s1',
    op: 'create',
    payload: { id: 's1', name: 'Corte', price: 40, duration: 30, desc: '', ghost: true },
  },
  {
    name: '6. Oversized document ID on /expenses',
    path: `expenses/${'x'.repeat(129)}`,
    op: 'create',
  },
  {
    name: '7. Invalid document ID characters on /services',
    path: 'services/bad$id',
    op: 'create',
  },
  {
    name: '8. Non-server timestamp on /bank_accounts/bk1',
    path: 'bank_accounts/bk1',
    op: 'create',
    payload: { id: 'bk1', name: 'Nubank', type: 'Conta Corrente', balance: 0, updatedAt: '2020-01-01' },
  },
  {
    name: '9. Public booking referencing nonexistent serviceId',
    path: 'public_bookings/pb1',
    op: 'create',
    auth: null,
    payload: { serviceId: 'missing_service', barberId: 'b1' },
  },
  {
    name: '10. Unauthenticated read on /public_bookings/pb1',
    path: 'public_bookings/pb1',
    op: 'get',
    auth: null,
  },
  {
    name: '11. Non-admin update/delete on /busy_slots/b1_2026-12-10_10-00',
    path: 'busy_slots/b1_2026-12-10_10-00',
    op: 'delete',
    auth: null,
  },
  {
    name: '12. Self-escalation create on /admins/attackerUid',
    path: 'admins/attackerUid',
    op: 'create',
    auth: { uid: 'attackerUid', email: 'attacker@example.com', email_verified: true },
  },
];
