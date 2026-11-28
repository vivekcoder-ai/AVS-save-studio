// Firestore Security Rules Test Specification (Dirty Dozen Verification)
// Verifies that all 12 adversarial payloads against /vaultItems and /creatorPresets return PERMISSION_DENIED.

export interface DirtyDozenTestCase {
  id: number;
  name: string;
  collection: 'vaultItems' | 'creatorPresets';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: DirtyDozenTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Create on vaultItems',
    collection: 'vaultItems',
    operation: 'create',
    auth: null,
    payload: {
      userId: 'user_1',
      title: 'Test Song',
      url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      platform: 'YouTube',
      category: 'favorite',
      createdAt: 'SERVER_TIMESTAMP',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Create on vaultItems',
    collection: 'vaultItems',
    operation: 'create',
    auth: { uid: 'user_1', email_verified: false },
    payload: {
      userId: 'user_1',
      title: 'Test Song',
      url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      platform: 'YouTube',
      category: 'favorite',
      createdAt: 'SERVER_TIMESTAMP',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Identity Spoofing on Create (userId != auth.uid)',
    collection: 'vaultItems',
    operation: 'create',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      userId: 'user_2',
      title: 'Spoofed Item',
      url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      platform: 'YouTube',
      category: 'favorite',
      createdAt: 'SERVER_TIMESTAMP',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow Field Injection (isVerified: true)',
    collection: 'vaultItems',
    operation: 'create',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      userId: 'user_1',
      title: 'Valid Title',
      url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      platform: 'YouTube',
      category: 'favorite',
      createdAt: 'SERVER_TIMESTAMP',
      isVerified: true,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Oversized Title (> 200 chars)',
    collection: 'vaultItems',
    operation: 'create',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      userId: 'user_1',
      title: 'A'.repeat(250),
      url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      platform: 'YouTube',
      category: 'favorite',
      createdAt: 'SERVER_TIMESTAMP',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Invalid Category Enum Value',
    collection: 'vaultItems',
    operation: 'create',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      userId: 'user_1',
      title: 'Valid Title',
      url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      platform: 'YouTube',
      category: 'unknown_category',
      createdAt: 'SERVER_TIMESTAMP',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client Timestamp Forgery (createdAt != request.time)',
    collection: 'vaultItems',
    operation: 'create',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      userId: 'user_1',
      title: 'Valid Title',
      url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      platform: 'YouTube',
      category: 'favorite',
      createdAt: '1999-01-01T00:00:00Z',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Cross-User Read on vaultItems',
    collection: 'vaultItems',
    operation: 'get',
    auth: { uid: 'attacker_uid', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Unfiltered Cross-User List Query',
    collection: 'vaultItems',
    operation: 'list',
    auth: { uid: 'attacker_uid', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Owner Hijack on Update (changing userId)',
    collection: 'vaultItems',
    operation: 'update',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      userId: 'user_2',
      title: 'Updated Title',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Mutating Immutable createdAt on Update',
    collection: 'vaultItems',
    operation: 'update',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      createdAt: '2026-01-01T00:00:00Z',
      notes: 'Changed notes',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Invalid AudioEffect Enum on creatorPresets Update',
    collection: 'creatorPresets',
    operation: 'update',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      audioEffect: 'illegal_effect',
      updatedAt: 'SERVER_TIMESTAMP',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
];
