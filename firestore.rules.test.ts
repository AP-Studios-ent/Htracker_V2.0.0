/**
 * Security Rules Specification Verification Suite (Dirty Dozen)
 * Run against Firebase Emulator with @firebase/rules-unit-testing when testing locally.
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Cross-tenant profile read',
    collectionPath: '/users/userA',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'User directory scraping',
    collectionPath: '/users',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified email profile create',
    collectionPath: '/users/unverifiedUser',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow field injection (isAdmin)',
    collectionPath: '/users/userA',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { userId: 'userA', isAdmin: true },
  },
  {
    id: 5,
    name: 'Unbounded obiettivi array (> 12)',
    collectionPath: '/users/userA',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { obiettivi: Array(50).fill(120) },
  },
  {
    id: 6,
    name: 'ID poisoning on workday doc ID',
    collectionPath: '/users/userA/giorni/invalid$id_2026',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Mismatched data field vs doc ID',
    collectionPath: '/users/userA/giorni/2026-05-01',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { data: '2026-05-02' },
  },
  {
    id: 8,
    name: 'Out-of-range hours (99h)',
    collectionPath: '/users/userA/giorni/2026-05-01',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ore_totali: 99 },
  },
  {
    id: 9,
    name: 'Oversized note (> 500 chars)',
    collectionPath: '/users/userA/giorni/2026-05-01',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { note: 'x'.repeat(2000) },
  },
  {
    id: 10,
    name: 'Client-forged createdAt timestamp',
    collectionPath: '/users/userA/giorni/2026-05-01',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 11,
    name: 'Identity hijack on workday update',
    collectionPath: '/users/userA/giorni/2026-05-01',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { userId: 'userB' },
  },
  {
    id: 12,
    name: 'Negative payment amount on update',
    collectionPath: '/users/userA/pagamenti/pay_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { importo: -50 },
  },
];
