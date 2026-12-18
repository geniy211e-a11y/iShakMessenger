# Security Specification — iShak Messenger

## 1. Data Invariants
1. **PII Isolation**: `usersPrivate/{userId}` (containing `email`) is readable and writable exclusively by `request.auth.uid == userId`. No `list` queries are allowed on `usersPrivate` or `publicUsers` or `handles`.
2. **Handle Ownership**: `handles/{handle}` maps an exact lowercase `@handle` (`^[a-z0-9_]{3,32}$`) to `uid`. A handle can only be claimed, updated, or released by the authenticated user whose `uid` matches `uid`.
3. **Chat Membership Gate**: A user can only `get`, `list`, or update a chat in `chats/{chatId}` if `request.auth.uid in resource.data.memberIds`. `memberIds` is strictly bounded (`size >= 1 && size <= 20`).
4. **Master Gate & Atomicity**: A user can only read, create, edit, react to, or delete messages in `chats/{chatId}/messages/{messageId}` if `request.auth.uid in get(/databases/$(database)/documents/chats/$(chatId)).data.memberIds`. Creating a message requires atomic update of parent `chats/{chatId}.lastMessageAt == request.time`.
5. **Sender Integrity**: `senderId` on messages and `createdBy` on chats must equal `request.auth.uid` on creation and are immutable forever.
6. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time` on creation, `createdAt` is immutable on update, and `updatedAt == request.time` on update.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **PII Scrape**: `list /usersPrivate` by authenticated non-owner -> `PERMISSION_DENIED`.
2. **Other User Email Read**: `get /usersPrivate/{otherUid}` -> `PERMISSION_DENIED`.
3. **Handle Hijack**: `create /handles/alice` with `uid: "victimUid"` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: `create /chats/{chatId}` with extra `isOfficial: true` -> `PERMISSION_DENIED`.
5. **Chat Spoofing**: `create /chats/{chatId}` with `createdBy: "otherUid"` -> `PERMISSION_DENIED`.
6. **Unbounded Member List**: `create /chats/{chatId}` with 25 `memberIds` -> `PERMISSION_DENIED`.
7. **Unauthorized Chat List**: `list /chats` without filtering by `memberIds array-contains uid` -> `PERMISSION_DENIED`.
8. **Non-Member Message Read**: `get /chats/{chatId}/messages/{msgId}` when `uid` not in parent `memberIds` -> `PERMISSION_DENIED`.
9. **Sender Impersonation**: `create /chats/{chatId}/messages/{msgId}` with `senderId: "otherUid"` -> `PERMISSION_DENIED`.
10. **Forged Timestamp**: `create /chats/{chatId}/messages/{msgId}` with `createdAt: "2020-01-01T00:00:00Z"` -> `PERMISSION_DENIED`.
11. **Edit Another User's Message**: `update /chats/{chatId}/messages/{msgId}` changing `text` when `existing().senderId != uid` -> `PERMISSION_DENIED`.
12. **Resource Poisoning**: `create /chats/{chatId}/messages/{msgId}` with `text` > 4000 chars or 500-char doc ID -> `PERMISSION_DENIED`.
