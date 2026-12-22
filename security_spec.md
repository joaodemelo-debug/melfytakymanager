# Tasky Manager Security Specification

## Data Invariants
1. **Default Deny**: Every unmatched path in Firestore is denied read and write access.
2. **Owner Isolation**: Users can only read, list, create, update, and delete documents where `ownerId == request.auth.uid` (and for `/users/{userId}`, `userId == request.auth.uid`).
3. **Verified Identity**: All writes require `request.auth != null` and `request.auth.token.email_verified == true`.
4. **PII Isolation**: `/users/{userId}` stores `email` and is readable solely by the matching owner (`userId == request.auth.uid`); `list` on `/users` is denied.
5. **Project Referential Integrity**: When a task sets a non-empty `projectId`, the referenced `/projects/{projectId}` document must exist and have `ownerId == request.auth.uid`.
6. **Immutability**: `ownerId` and `createdAt` (and `email` on UserProfile) cannot be changed after creation.
7. **Temporal Integrity**: `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
8. **Strict Schemas & Size Bounds**: Every document checks `keys().hasAll(...)` and `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, and validates string sizes, enums, IDs, and array caps (`tags <= 6`, `subtasks <= 12`).

## The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Identity Spoofing on Task Create**: `POST /tasks/t1` with `ownerId: "victim-uid"`.
2. **Shadow Field Injection on Task Create**: `POST /tasks/t2` adding `isAdmin: true`.
3. **Unverified Email Write**: `POST /tasks/t3` by user with `email_verified: false`.
4. **Oversized Title Poisoning**: `POST /tasks/t4` with `title` of length 200 (> 140).
5. **Invalid Document ID Poisoning**: `POST /tasks/bad$id%20here` failing `isValidId()`.
6. **Cross-User Project Hijack**: `POST /tasks/t6` with `projectId` owned by another user.
7. **Orphaned Project Reference**: `POST /tasks/t7` with `projectId: "nonexistent-proj"`.
8. **Forged Client Timestamp**: `POST /tasks/t8` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
9. **Unbounded Array Injection**: `POST /tasks/t9` with `tags: ["a","b","c","d","e","f","g"]` (7 > 6).
10. **Non-String Tag Element**: `POST /tasks/t10` with `tags: [12345]`.
11. **PII Cross-User Read / User List**: `GET /users/other-uid` or `LIST /users`.
12. **Immutable Field Mutation**: `PATCH /tasks/t1` changing `ownerId` or `createdAt`.
