# Security Specification (`security_spec.md`) — AVS Save Studio Cloud Vault

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document in `/vaultItems/{itemId}` and `/creatorPresets/{presetId}` belongs strictly to a single authenticated user (`userId == request.auth.uid`) with a verified email (`request.auth.token.email_verified == true`).
2. **Path Variable Hardening**: Every document ID (`{itemId}`, `{presetId}`) on `get`, `create`, `update`, and `delete` must pass `isValidId(id)` (`id is string && id.size() <= 128 && id.matches('^[a-zA-Z0-9_\\-]+$')`).
3. **Strict Schema & Key Allowlisting**:
   - `VaultItem` allows ONLY `['userId', 'title', 'url', 'platform', 'category', 'notes', 'createdAt']` and requires `['userId', 'title', 'url', 'platform', 'category', 'createdAt']`.
   - `CreatorPreset` allows ONLY `['userId', 'presetName', 'watermarkText', 'watermarkPosition', 'watermarkSize', 'audioEffect', 'videoFilter', 'updatedAt']` and requires all 8 keys.
4. **Temporal & Identity Immutability**:
   - `createdAt` on `VaultItem` must equal `request.time` on creation and remain immutable on update.
   - `updatedAt` on `CreatorPreset` must equal `request.time` on creation and update.
   - `userId` is immutable after creation (`incoming().userId == existing().userId`).
5. **Query Enforcer on `list`**: `allow list` on both collections explicitly checks `isSignedIn() && resource.data.userId == request.auth.uid`.

## 2. The "Dirty Dozen" Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Write**: Creating a `vaultItems` doc with `auth = null`.
2. **Unverified Email Spoof**: Creating a `vaultItems` doc where `auth.uid == userId` but `email_verified == false`.
3. **Identity Spoofing on Create**: User `uid_A` creates a `vaultItems` doc with `userId: "uid_B"`.
4. **Shadow / Ghost Field Injection**: Creating a `vaultItems` doc with an extra key `isAdmin: true`.
5. **Oversized Title Resource Poisoning**: Creating a `vaultItems` doc with `title` length > 200 chars.
6. **Invalid Category Enum**: Creating a `vaultItems` doc with `category: "hacked"`.
7. **Client Timestamp Forgery**: Creating a `vaultItems` doc with a past/future timestamp instead of `request.time`.
8. **Cross-User Read (`get`)**: User `uid_B` attempts to read `vaultItems/doc_owned_by_A`.
9. **Blanket Unfiltered List Query**: User `uid_A` runs a collection-wide `list` query without filtering `userId == uid_A`.
10. **Owner Hijack on Update**: User `uid_A` updates their own `vaultItems` doc to change `userId` to `"uid_B"`.
11. **Immutable `createdAt` Mutation**: User `uid_A` updates `notes` on `vaultItems` while mutating `createdAt`.
12. **Invalid Enum on `CreatorPreset` Update**: User `uid_A` updates `audioEffect` on `creatorPresets` to `"invalid-fx"`.
