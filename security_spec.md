# Security Specification — Crease Cricket Scorer

## Data Invariants
1. Every document under `/users/{userId}/**` can only be read, listed, created, updated, or deleted when `request.auth != null && request.auth.uid == userId`.
2. Passwords are never stored in Firestore. Email addresses are isolated in `/users/{userId}/private/account` and never included in `/shares/{shareId}`.
3. Every delivery under `/users/{userId}/matches/{matchId}/deliveries/{deliveryId}` requires the parent match document to exist and belong to `userId`.
4. Read-only share links live in `/shares/{shareId}`. Public `get` is permitted by exact ID; `list` is forbidden to prevent scraping; writes require verified owner identity matching `ownerId`.
5. Timestamps `createdAt` and `updatedAt` are validated against `request.time`, and `ownerId` is immutable after creation.

## Dirty Dozen Payloads (Must All Return PERMISSION_DENIED)
1. Cross-user read on `/users/victimUid/matches/m1` by `attackerUid`.
2. Cross-user list on `/users/victimUid/matches`.
3. Create match with spoofed `ownerId: "victimUid"` under `/users/attackerUid/matches/m1`.
4. Create delivery under non-existent parent match `/users/u1/matches/missing/deliveries/d1`.
5. Shadow field injection `{ ownerId, title, ..., isAdmin: true }` on `/users/u1/matches/m1`.
6. Oversized document ID (`> 128` chars) or junk characters on `/users/u1/matches/bad!id`.
7. Attempt to mutate immutable `ownerId` or `createdAt` on update.
8. Attempt to `list` `/shares` to scrape private/shared matches.
9. Create `/shares/s1` with an `email` field (PII leak forbidden).
10. Update `/shares/s1` owned by another user.
11. Create `/users/u1/private/account` with a `password` field.
12. Create `/users/u1/venues/v1` with `name` exceeding 120 characters.
