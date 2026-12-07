# Phase 5 & 6 Architecture Notes — Authentication & Dynamic RBAC

## Implemented Controls
1. **Password Security**: Per-user 16-byte random salt + `crypto.scryptSync` (64-byte key) with `crypto.timingSafeEqual`.
2. **Account Lockout & Rate Limiting**: Sliding-window IP rate limiters on `/api/v1/auth/login` and `/api/v1/auth/*`, plus 15-minute account lockout after 5 consecutive wrong password attempts.
3. **Device & Session Management**: Every sign-in records a hashed device fingerprint in `devices` and an active session row in `sessions`. New devices generate a security notification. Users can revoke remote sessions at any time.
4. **In-Memory Access JWT + Rotating Refresh Cookie**: Client stores access tokens exclusively in React memory (never `localStorage`); silent refresh uses an `HttpOnly; Secure; SameSite=None; Partitioned` cookie verified with origin checks.
5. **12-Role RBAC & Approval Queue**: `SUPER_ADMIN`, `ADMIN`, and `EMERGENCY_OPERATOR` cannot be self-registered. Professional roles (`DOCTOR`, `HOSPITAL_ADMIN`, `AMBULANCE_DRIVER`, `EMERGENCY_DRIVER`, `PHARMACY_ADMIN`, `VOLUNTEER`) enter `PENDING_ADMIN_APPROVAL` until approved by an administrator.
6. **Audit Ledger**: All sign-ins, failed logins, lockouts, permission denials, role assignments, and RBAC edits are persisted in `audit_logs` and `permission_history`.
