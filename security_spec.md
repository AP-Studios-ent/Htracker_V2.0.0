# hTracker Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Multi-Tenant Isolation**: Every document in `/users/{userId}`, `/users/{userId}/giorni/{giornoId}`, and `/users/{userId}/pagamenti/{pagamentoId}` belongs strictly to the verified Firebase user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. **Master Gate Parent Existence**: No `giorni` or `pagamenti` document can be read, created, updated, or deleted unless the parent `/users/{userId}` document exists and its `userId` equals `request.auth.uid`.
3. **Deterministic Zero-Duplicate Workday Keys**: Every `giorni` document ID must strictly equal its `data` field (`YYYY-MM-DD`).
4. **Strict Key Allowlists & Bounded Sizes**: Shadow/ghost fields and oversized strings or unbounded arrays are rejected on both `create` and `update`.
5. **Immutable Identity & Server Timestamps**: `userId` and `createdAt` cannot be modified after creation; `createdAt` (on create) and `updatedAt` (on create/update) must equal `request.time`.
6. **PII Isolation**: `/users/{userId}` contains `email_report`; `allow list` is unconditionally `false` and `allow get` is strictly restricted to the verified owner.
7. **Query Enforcement**: `allow list` on subcollections explicitly validates `resource.data.userId == request.auth.uid` without calling `get()` or `exists()`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Cross-Tenant Profile Read**: User B attempts `get` on `/users/userA`.
2. **User Directory Scraping**: User A attempts `list` on `/users`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create `/users/{uid}`.
4. **Shadow Field Injection on Profile**: User A creates `/users/userA` with extra field `isAdmin: true`.
5. **Unbounded Goals Array**: User A updates `obiettivi` with 50 elements instead of exactly 12 numbers.
6. **ID Poisoning on Workday**: User A creates `/users/userA/giorni/invalid$id_too_long...` not matching `YYYY-MM-DD`.
7. **Mismatched Date Field vs Doc ID**: User A creates `/users/userA/giorni/2026-05-01` with `data: "2026-05-02"`.
8. **Out-of-Range Hours**: User A creates a workday with `ore_totali: 99`.
9. **Oversized Note (DoW Attack)**: User A creates a workday with a 2,000-character `note` (> 500 max).
10. **Forged Timestamp**: User A creates a workday with client-forged `createdAt` timestamp instead of `request.time`.
11. **Identity Hijack on Update**: User A updates `/users/userA/giorni/2026-05-01` changing `userId` to `"userB"` or changing `createdAt`.
12. **Negative/Zero Payment & Payment Tampering**: User A creates or updates a payment with `importo: -50`, or attempts an `update` that changes anything other than `data`, `importo` and `note` (e.g. `userId` or `createdAt`).
