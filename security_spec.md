# Security Specification — SiKecil

## 1. Data Invariants
1. **User Isolation (PII)**: `users/{userId}` can only be read, created, or updated by `request.auth.uid == userId` with verified email; self-created role must strictly equal `'parent'`.
2. **Multi-Child Ownership & Caregiver Sharing**: `children/{childId}` must have `parent_id == request.auth.uid` on creation. Only the primary `parent_id` can delete the child or modify `shared_emails` (max 5 verified emails) and `parent_id` is immutable. Shared caregivers whose verified email is in `shared_emails` can read and log child measurements/symptoms.
3. **Subcollection Master Gate**: All subcollections under `/children/{childId}` (`growth_logs`, `milestone_checks`, `symptom_episodes`, `vital_symptom_logs`, `medical_reports`) derive authorization from `get(/databases/$(database)/documents/children/$(childId))` checking owner or `shared_emails`.
4. **Episode Terminal Lock**: Once a `symptom_episodes` document transitions to `status == 'resolved'`, its clinical fields cannot be silently mutated except reopening or adding no new vital logs unless active; specifically terminal resolution locks `ended_at` and `status` unless explicitly reopened by the primary owner.
5. **Doctor Shared Reports Zero-Trust**: `shared_reports/{shareId}` allows `get` (single document by unguessable `shareId`) only when `is_revoked == false && expires_at > request.time`, and strictly forbids `list` by anyone other than `parent_id == request.auth.uid`.
6. **App Access Control (Owner-Managed)**: `app_config/access` and `app_invites/{inviteId}` can only be written/managed by the verified app owner (`hamdaniclan@gmail.com`). Invited users can only read their own invite record; creating new child workspaces obeys `general_access` or active email invite.

## 2. Dirty Dozen Payloads (Must All Return PERMISSION_DENIED)
1. **Shadow Role Escalation**: `users/{uid}` create with `{ role: 'doctor', ... }` -> DENIED (`role == 'parent'` required).
2. **User PII Cross-Read**: User B attempts `get` on `users/{userA}` -> DENIED.
3. **Child Ownership Spoofing**: User A creates `children/{id}` with `parent_id: userB` -> DENIED.
4. **Ghost Field Injection**: `children/{id}` create with extra `isVerifiedAdmin: true` -> DENIED (`keys().hasOnly(...)`).
5. **ID Poisoning**: Document ID `{childId}` with 200 chars or `/` or `$` -> DENIED (`isValidId`).
6. **Unverified Email Write**: Auth token with `email_verified: false` writing `children` -> DENIED.
7. **List Scraping**: User B runs `list` on `children` without matching `parent_id` or `shared_emails` -> DENIED.
8. **Shared Email Hijack**: Shared caregiver attempts to add/remove `shared_emails` on `children/{id}` -> DENIED (only `parent_id` can change `shared_emails`).
9. **Parent ID Mutation**: Owner tries to change `parent_id` during update on `children/{id}` -> DENIED.
10. **Client Timestamp Tampering**: `growth_logs` create with backdated `created_at` != `request.time` -> DENIED.
11. **Shared Report Scraping**: Unauthenticated user or Doctor runs `list` on `shared_reports` -> DENIED.
12. **Revoked / Expired Doctor Link Read**: Unauthenticated user reads `shared_reports/{shareId}` where `is_revoked == true` or `expires_at <= request.time` -> DENIED.
