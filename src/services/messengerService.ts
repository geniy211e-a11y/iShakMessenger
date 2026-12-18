import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  DocumentReference,
  DocumentSnapshot,
  enableNetwork,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AVATAR_COLORS,
  Chat,
  Contact,
  HANDLE_REGEX,
  HandleLookup,
  LEGACY_HANDLE_REGEX,
  MAX_BIO_LENGTH,
  MAX_CHAT_DESC_LENGTH,
  MAX_CHAT_NAME_LENGTH,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_GROUP_MEMBERS,
  MAX_HANDLE_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_STATUS_LENGTH,
  MAX_UPLOAD_BYTES,
  MEDIA_CHUNK_CHARS,
  MIN_HANDLE_LENGTH,
  MediaChunk,
  Message,
  PublicUser,
  ReactionKey,
  ReactionsMap,
  ThemeMode,
  UserPrivate,
} from '../types';
import { base64ToBlob, blobToBase64, formatDuration } from '../utils/media';

function clampString(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export function isValidHandleFormat(handle: string): boolean {
  return HANDLE_REGEX.test(handle) && !handle.includes('..');
}

export function isReadableHandleFormat(handle: string): boolean {
  return LEGACY_HANDLE_REGEX.test(handle) && !handle.includes('..');
}

export function validateHandle(
  raw: string,
): { ok: true; handle: string } | { ok: false; error: string } {
  const value = raw.trim().replace(/^@+/, '').toLowerCase();
  if (!value) {
    return { ok: false, error: 'Введите @user' };
  }
  if (/[^a-z0-9_.]/.test(value)) {
    return { ok: false, error: 'Для @user используйте латиницу, цифры, _ или .' };
  }
  if (value.length < MIN_HANDLE_LENGTH || value.length > MAX_HANDLE_LENGTH) {
    return {
      ok: false,
      error: `@user должен быть от ${MIN_HANDLE_LENGTH} до ${MAX_HANDLE_LENGTH} символов`,
    };
  }
  if (value.includes('..')) {
    return { ok: false, error: 'Нельзя ставить две точки подряд' };
  }
  return { ok: true, handle: value };
}

export function normalizeHandle(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .replace(/\.{2,}/g, '.');
  return cleaned.slice(0, MAX_HANDLE_LENGTH);
}

export function cleanHandleForQuery(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, MAX_HANDLE_LENGTH);
}

function buildBaseHandle(user: User): string {
  const emailPrefix = user.email ? user.email.split('@')[0] : '';
  const raw = (emailPrefix || user.displayName || 'user')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/_+/g, '_')
    .slice(0, 22);
  if (isValidHandleFormat(raw)) return raw;
  const uidSuffix = user.uid.slice(0, 6).toLowerCase().replace(/[^a-z0-9]/g, 'x');
  return `user_${uidSuffix}`;
}

function pickAvatarColor(uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i += 1) {
    hash = (hash * 31 + uid.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length] || '#18181B';
}

export function createClientId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

async function getDocWithRetry(
  ref: DocumentReference,
  path: string,
): Promise<DocumentSnapshot> {
  try {
    return await getDoc(ref);
  } catch (firstError) {
    const msg = firstError instanceof Error ? firstError.message.toLowerCase() : String(firstError).toLowerCase();
    if (msg.includes('offline') || msg.includes('unavailable')) {
      try {
        await enableNetwork(db);
      } catch {
        // ignore
      }
      await new Promise((resolve) => setTimeout(resolve, 700));
      try {
        return await getDoc(ref);
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.GET, path);
      }
    }
    handleFirestoreError(firstError, OperationType.GET, path);
  }
}

export async function ensureUserAccount(
  user: User,
  preferredTheme: ThemeMode,
): Promise<{ privateData: UserPrivate; publicData: PublicUser }> {
  const uid = user.uid;
  const privateRef = doc(db, 'usersPrivate', uid);
  const publicRef = doc(db, 'publicUsers', uid);

  const privateSnap = await getDocWithRetry(privateRef, `usersPrivate/${uid}`);
  const publicSnap = await getDocWithRetry(publicRef, `publicUsers/${uid}`);

  if (privateSnap.exists() && publicSnap.exists()) {
    return {
      privateData: privateSnap.data() as UserPrivate,
      publicData: publicSnap.data() as PublicUser,
    };
  }

  const displayName = clampString(
    user.displayName || user.email?.split('@')[0] || 'Пользователь',
    MAX_DISPLAY_NAME_LENGTH,
  );
  const avatarColor = pickAvatarColor(uid);
  const photoURL = clampString(user.photoURL || '', 65536);
  const email = clampString(user.email || `${uid}@ishak.local`, 254);

  let chosenHandle = buildBaseHandle(user);
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const candidate =
      attempt === 0
        ? chosenHandle
        : `${chosenHandle.slice(0, 20)}_${Math.floor(100 + Math.random() * 900)}`;
    try {
      const handleSnap = await getDoc(doc(db, 'handles', candidate));
      if (!handleSnap.exists() || handleSnap.data().uid === uid) {
        chosenHandle = candidate;
        break;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `handles/${candidate}`);
    }
  }

  if (!isValidHandleFormat(chosenHandle)) {
    chosenHandle = `user_${uid.slice(0, 10).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`;
  }

  const existingPrivate = privateSnap.exists() ? (privateSnap.data() as UserPrivate) : null;
  const existingPublic = publicSnap.exists() ? (publicSnap.data() as PublicUser) : null;

  const batch = writeBatch(db);
  const now = serverTimestamp();

  const privatePayload: UserPrivate = {
    uid,
    email,
    theme: existingPrivate?.theme || preferredTheme,
    seededNotes: true,
    createdAt: existingPrivate?.createdAt || now,
    updatedAt: now,
  };

  const publicPayload: PublicUser = {
    uid,
    displayName: existingPublic?.displayName || displayName,
    handle: existingPublic?.handle || chosenHandle,
    bio: existingPublic?.bio || '',
    statusText: existingPublic?.statusText || '',
    avatarColor: existingPublic?.avatarColor || avatarColor,
    photoURL: existingPublic?.photoURL ?? photoURL,
    createdAt: existingPublic?.createdAt || now,
    updatedAt: now,
  };

  if (!existingPrivate) {
    batch.set(privateRef, privatePayload);
  }
  if (!existingPublic) {
    batch.set(publicRef, publicPayload);
    batch.set(doc(db, 'handles', publicPayload.handle), {
      uid,
      handle: publicPayload.handle,
      displayName: publicPayload.displayName,
      avatarColor: publicPayload.avatarColor,
      photoURL: publicPayload.photoURL,
      updatedAt: now,
    });
  }

  if (!existingPrivate?.seededNotes) {
    const notesChatId = `notes_${uid}`;
    const welcomeId = `welcome_${uid}`;
    const welcomeText =
      'Добро пожаловать в iShak! Здесь удобно хранить личные заметки, фото, файлы и голосовые сообщения.';

    batch.set(doc(db, 'chats', notesChatId), {
      id: notesChatId,
      type: 'notes',
      name: 'Избранное',
      description: 'Личные заметки, фото и файлы',
      avatarUrl: '',
      createdBy: uid,
      memberIds: [uid],
      lastMessageText: welcomeText.slice(0, 200),
      lastMessageSenderId: uid,
      lastMessageSenderName: publicPayload.displayName,
      lastMessageAt: now,
      pinnedMessageId: '',
      pinnedMessageText: '',
      createdAt: now,
      updatedAt: now,
    });

    batch.set(doc(db, 'chats', notesChatId, 'messages', welcomeId), {
      id: welcomeId,
      chatId: notesChatId,
      senderId: uid,
      senderName: publicPayload.displayName,
      text: welcomeText,
      replyToId: '',
      replyToSender: '',
      replyToText: '',
      attachmentType: '',
      attachmentId: '',
      attachmentName: '',
      attachmentMime: '',
      attachmentSize: 0,
      attachmentDuration: 0,
      attachmentWaveform: [],
      attachmentThumb: '',
      reactions: {},
      edited: false,
      createdAt: now,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `usersPrivate/${uid}`);
  }

  return { privateData: privatePayload, publicData: publicPayload };
}

export async function updateUserTheme(uid: string, theme: ThemeMode): Promise<void> {
  const path = `usersPrivate/${uid}`;
  try {
    await updateDoc(doc(db, 'usersPrivate', uid), {
      theme,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function lookupHandle(rawHandle: string): Promise<HandleLookup | null> {
  const clean = cleanHandleForQuery(rawHandle);
  if (!isReadableHandleFormat(clean)) return null;
  const path = `handles/${clean}`;
  try {
    const snap = await getDoc(doc(db, 'handles', clean));
    return snap.exists() ? (snap.data() as HandleLookup) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchPublicUser(uid: string): Promise<PublicUser | null> {
  const path = `publicUsers/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'publicUsers', uid));
    return snap.exists() ? (snap.data() as PublicUser) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function searchUsersGlobally(
  rawQuery: string,
  excludeUid: string,
): Promise<HandleLookup[]> {
  const trimmed = rawQuery.trim();
  if (!trimmed) return [];

  const textNoAt = trimmed.replace(/^@+/, '');
  const textLower = textNoAt.toLowerCase();
  const handlePrefix = cleanHandleForQuery(trimmed);
  const byUid = new Map<string, HandleLookup>();

  const addCandidate = (candidate: HandleLookup) => {
    if (!candidate.uid || candidate.uid === excludeUid) return;
    if (!byUid.has(candidate.uid)) {
      byUid.set(candidate.uid, candidate);
    }
  };

  const addPublicUser = (u: PublicUser) => {
    addCandidate({
      uid: u.uid,
      handle: u.handle,
      displayName: u.displayName,
      avatarColor: u.avatarColor,
      photoURL: u.photoURL || '',
      updatedAt: u.updatedAt,
    });
  };

  const tasks: Promise<void>[] = [];

  if (handlePrefix.length >= 1) {
    tasks.push(
      getDocs(
        query(
          collection(db, 'handles'),
          where('handle', '>=', handlePrefix),
          where('handle', '<=', `${handlePrefix}\uf8ff`),
          limit(15),
        ),
      )
        .then((snap) => {
          snap.forEach((d) => {
            addCandidate(d.data() as HandleLookup);
          });
        })
        .catch(() => {
          // Ignore individual branch error if another query succeeds
        }),
    );
  }

  if (isReadableHandleFormat(handlePrefix)) {
    tasks.push(
      getDoc(doc(db, 'handles', handlePrefix))
        .then((snap) => {
          if (snap.exists()) {
            addCandidate(snap.data() as HandleLookup);
          }
        })
        .catch(() => {
          // Ignore
        }),
    );
  }

  if (textNoAt.length >= 1) {
    const capitalized =
      textNoAt.charAt(0).toUpperCase() + textNoAt.slice(1);
    const namePrefixes = Array.from(new Set([textNoAt, capitalized]));

    for (const prefix of namePrefixes) {
      tasks.push(
        getDocs(
          query(
            collection(db, 'publicUsers'),
            where('displayName', '>=', prefix),
            where('displayName', '<=', `${prefix}\uf8ff`),
            limit(15),
          ),
        )
          .then((snap) => {
            snap.forEach((d) => addPublicUser(d.data() as PublicUser));
          })
          .catch(() => {
            // Ignore
          }),
      );
    }

    tasks.push(
      getDocs(query(collection(db, 'publicUsers'), limit(30)))
        .then((snap) => {
          snap.forEach((d) => {
            const u = d.data() as PublicUser;
            const nameMatch = u.displayName.toLowerCase().includes(textLower);
            const handleMatch = u.handle.toLowerCase().includes(textLower);
            if (nameMatch || handleMatch) {
              addPublicUser(u);
            }
          });
        })
        .catch(() => {
          // Ignore
        }),
    );
  }

  await Promise.all(tasks);

  return Array.from(byUid.values())
    .sort((a, b) => {
      const aExact = a.handle.toLowerCase() === handlePrefix ? 0 : 1;
      const bExact = b.handle.toLowerCase() === handlePrefix ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
      const aStarts =
        a.handle.toLowerCase().startsWith(textLower) ||
        a.displayName.toLowerCase().startsWith(textLower)
          ? 0
          : 1;
      const bStarts =
        b.handle.toLowerCase().startsWith(textLower) ||
        b.displayName.toLowerCase().startsWith(textLower)
          ? 0
          : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return a.displayName.localeCompare(b.displayName, 'ru');
    })
    .slice(0, 15);
}

export async function updateUserProfile(
  uid: string,
  oldHandle: string,
  updates: {
    displayName: string;
    handle: string;
    bio: string;
    statusText: string;
    avatarColor: string;
    photoURL: string;
  },
): Promise<{ ok: true; handle: string } | { ok: false; error: string }> {
  const cleanName = clampString(updates.displayName, MAX_DISPLAY_NAME_LENGTH);
  const cleanBio = clampString(updates.bio, MAX_BIO_LENGTH);
  const cleanStatus = clampString(updates.statusText, MAX_STATUS_LENGTH);
  const cleanPhoto = clampString(updates.photoURL || '', 65536);

  if (!cleanName) {
    return { ok: false, error: 'Введите имя' };
  }

  const check = validateHandle(updates.handle);
  if (!check.ok) {
    return { ok: false, error: check.error };
  }
  const cleanHandle = check.handle;

  if (cleanHandle !== oldHandle) {
    const existing = await lookupHandle(cleanHandle);
    if (existing && existing.uid !== uid) {
      return { ok: false, error: `@${cleanHandle} уже занят` };
    }
  }

  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.update(doc(db, 'publicUsers', uid), {
    displayName: cleanName,
    handle: cleanHandle,
    bio: cleanBio,
    statusText: cleanStatus,
    avatarColor: updates.avatarColor,
    photoURL: cleanPhoto,
    updatedAt: now,
  });

  if (cleanHandle !== oldHandle) {
    if (oldHandle && isReadableHandleFormat(oldHandle)) {
      batch.delete(doc(db, 'handles', oldHandle));
    }
    batch.set(doc(db, 'handles', cleanHandle), {
      uid,
      handle: cleanHandle,
      displayName: cleanName,
      avatarColor: updates.avatarColor,
      photoURL: cleanPhoto,
      updatedAt: now,
    });
  } else {
    batch.set(doc(db, 'handles', cleanHandle), {
      uid,
      handle: cleanHandle,
      displayName: cleanName,
      avatarColor: updates.avatarColor,
      photoURL: cleanPhoto,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `publicUsers/${uid}`);
  }

  return { ok: true, handle: cleanHandle };
}

export async function saveContact(ownerUid: string, target: HandleLookup): Promise<void> {
  if (target.uid === ownerUid) return;
  const path = `usersPrivate/${ownerUid}/contacts/${target.uid}`;
  try {
    await setDoc(doc(db, 'usersPrivate', ownerUid, 'contacts', target.uid), {
      uid: target.uid,
      displayName: clampString(target.displayName, MAX_DISPLAY_NAME_LENGTH),
      handle: target.handle,
      avatarColor: target.avatarColor,
      photoURL: clampString(target.photoURL || '', 65536),
      addedAt: serverTimestamp(),
    } satisfies Contact);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeContact(ownerUid: string, contactUid: string): Promise<void> {
  const path = `usersPrivate/${ownerUid}/contacts/${contactUid}`;
  try {
    await deleteDoc(doc(db, 'usersPrivate', ownerUid, 'contacts', contactUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createNotesChat(
  currentUser: PublicUser,
  name: string,
  description: string,
): Promise<string> {
  const chatId = createClientId('notes');
  const now = serverTimestamp();
  const path = `chats/${chatId}`;

  try {
    await setDoc(doc(db, 'chats', chatId), {
      id: chatId,
      type: 'notes',
      name: clampString(name, MAX_CHAT_NAME_LENGTH),
      description: clampString(description, MAX_CHAT_DESC_LENGTH),
      avatarUrl: '',
      createdBy: currentUser.uid,
      memberIds: [currentUser.uid],
      lastMessageText: '',
      lastMessageSenderId: '',
      lastMessageSenderName: '',
      lastMessageAt: now,
      pinnedMessageId: '',
      pinnedMessageText: '',
      createdAt: now,
      updatedAt: now,
    } satisfies Chat);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return chatId;
}

export async function createOrOpenDirectChat(
  currentUser: PublicUser,
  target: HandleLookup,
): Promise<string> {
  const sortedIds = [currentUser.uid, target.uid].sort();
  const chatId = `dm_${sortedIds[0]}_${sortedIds[1]}`;
  const chatRef = doc(db, 'chats', chatId);
  const path = `chats/${chatId}`;

  try {
    const existing = await getDoc(chatRef);
    if (existing.exists()) {
      return chatId;
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (!msg.toLowerCase().includes('permission') && !msg.toLowerCase().includes('insufficient')) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }

  const now = serverTimestamp();
  try {
    await setDoc(chatRef, {
      id: chatId,
      type: 'direct',
      name: clampString(target.displayName, MAX_CHAT_NAME_LENGTH),
      description: 'Личный диалог',
      avatarUrl: '',
      createdBy: currentUser.uid,
      memberIds: sortedIds,
      lastMessageText: '',
      lastMessageSenderId: '',
      lastMessageSenderName: '',
      lastMessageAt: now,
      pinnedMessageId: '',
      pinnedMessageText: '',
      createdAt: now,
      updatedAt: now,
    } satisfies Chat);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  await saveContact(currentUser.uid, target);
  return chatId;
}

export async function createGroupChat(
  currentUser: PublicUser,
  name: string,
  description: string,
  otherMemberIds: string[],
  avatarUrl = '',
): Promise<string> {
  const chatId = createClientId('grp');
  const uniqueMembers = Array.from(new Set([currentUser.uid, ...otherMemberIds])).slice(
    0,
    MAX_GROUP_MEMBERS,
  );
  const now = serverTimestamp();
  const path = `chats/${chatId}`;

  try {
    await setDoc(doc(db, 'chats', chatId), {
      id: chatId,
      type: 'group',
      name: clampString(name, MAX_CHAT_NAME_LENGTH),
      description: clampString(description, MAX_CHAT_DESC_LENGTH),
      avatarUrl: clampString(avatarUrl, 65536),
      createdBy: currentUser.uid,
      memberIds: uniqueMembers,
      lastMessageText: '',
      lastMessageSenderId: '',
      lastMessageSenderName: '',
      lastMessageAt: now,
      pinnedMessageId: '',
      pinnedMessageText: '',
      createdAt: now,
      updatedAt: now,
    } satisfies Chat);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return chatId;
}

export async function renameChat(
  chatId: string,
  name: string,
  description: string,
  avatarUrl?: string,
): Promise<void> {
  const path = `chats/${chatId}`;
  const payload: Record<string, unknown> = {
    name: clampString(name, MAX_CHAT_NAME_LENGTH),
    description: clampString(description, MAX_CHAT_DESC_LENGTH),
    updatedAt: serverTimestamp(),
  };
  if (typeof avatarUrl === 'string') {
    payload.avatarUrl = clampString(avatarUrl, 65536);
  }

  try {
    await updateDoc(doc(db, 'chats', chatId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addGroupMember(
  chatId: string,
  currentMemberIds: string[],
  newUid: string,
): Promise<boolean> {
  if (currentMemberIds.includes(newUid)) {
    return false;
  }
  const nextMembers = Array.from(new Set([...currentMemberIds, newUid]));
  if (nextMembers.length > MAX_GROUP_MEMBERS) {
    return false;
  }
  const path = `chats/${chatId}`;
  try {
    await updateDoc(doc(db, 'chats', chatId), {
      memberIds: nextMembers,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function leaveOrDeleteChat(chat: Chat, currentUid: string): Promise<void> {
  const path = `chats/${chat.id}`;
  try {
    if (chat.createdBy === currentUid || chat.type === 'notes' || chat.type === 'direct') {
      await deleteDoc(doc(db, 'chats', chat.id));
    } else if (chat.type === 'group') {
      await updateDoc(doc(db, 'chats', chat.id), {
        memberIds: chat.memberIds.filter((id) => id !== currentUid),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function sendMessage(
  chatId: string,
  sender: PublicUser,
  rawText: string,
  replyTo?: Message | null,
): Promise<void> {
  const text = clampString(rawText, MAX_MESSAGE_LENGTH);
  if (!text) return;

  const msgId = createClientId('m');
  const now = serverTimestamp();
  const batch = writeBatch(db);

  batch.set(doc(db, 'chats', chatId, 'messages', msgId), {
    id: msgId,
    chatId,
    senderId: sender.uid,
    senderName: clampString(sender.displayName, MAX_DISPLAY_NAME_LENGTH),
    text,
    replyToId: replyTo?.id || '',
    replyToSender: replyTo ? clampString(replyTo.senderName, MAX_DISPLAY_NAME_LENGTH) : '',
    replyToText: replyTo ? clampString(replyTo.text || replyTo.attachmentName, 200) : '',
    attachmentType: '',
    attachmentId: '',
    attachmentName: '',
    attachmentMime: '',
    attachmentSize: 0,
    attachmentDuration: 0,
    attachmentWaveform: [],
    attachmentThumb: '',
    reactions: {},
    edited: false,
    createdAt: now,
    updatedAt: now,
  } satisfies Message);

  batch.update(doc(db, 'chats', chatId), {
    lastMessageText: text.slice(0, 200),
    lastMessageSenderId: sender.uid,
    lastMessageSenderName: clampString(sender.displayName, MAX_DISPLAY_NAME_LENGTH),
    lastMessageAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `chats/${chatId}/messages/${msgId}`);
  }
}

export async function sendAttachmentMessage(
  chatId: string,
  sender: PublicUser,
  params: {
    kind: 'image' | 'voice' | 'file';
    blob: Blob;
    fileName: string;
    mimeType: string;
    caption?: string;
    durationSec?: number;
    waveform?: number[];
    thumbDataUrl?: string;
  },
  replyTo?: Message | null,
): Promise<void> {
  if (params.blob.size > MAX_UPLOAD_BYTES) {
    throw new Error('Размер файла превышает допустимый лимит (3.5 МБ)');
  }

  const base64 = await blobToBase64(params.blob);
  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += MEDIA_CHUNK_CHARS) {
    chunks.push(base64.slice(i, i + MEDIA_CHUNK_CHARS));
  }
  if (chunks.length === 0 || chunks.length > 16) {
    throw new Error('Файл не может быть обработан');
  }

  const mediaId = createClientId('med');
  const msgId = createClientId('m');
  const now = serverTimestamp();
  const cleanCaption = clampString(params.caption || '', MAX_MESSAGE_LENGTH);
  const cleanName = clampString(params.fileName || 'file', 180) || 'file';
  const cleanMime = clampString(params.mimeType || 'application/octet-stream', 120);
  const durationSec = Math.max(0, Math.min(600, Math.round(params.durationSec || 0)));
  const waveform = (params.waveform || []).slice(0, 48).map((v) => Math.max(4, Math.min(100, Math.round(v))));
  const thumb = clampString(params.thumbDataUrl || '', 32768);

  const previewLabel =
    cleanCaption ||
    (params.kind === 'voice'
      ? `Голосовое сообщение (${formatDuration(durationSec)})`
      : params.kind === 'image'
        ? `Фото: ${cleanName}`
        : `Файл: ${cleanName}`);

  const batch = writeBatch(db);

  batch.set(doc(db, 'chats', chatId, 'media', mediaId), {
    id: mediaId,
    chatId,
    senderId: sender.uid,
    kind: params.kind,
    fileName: cleanName,
    mimeType: cleanMime,
    sizeBytes: params.blob.size,
    durationSec,
    chunkCount: chunks.length,
    createdAt: now,
  });

  chunks.forEach((chunkData, idx) => {
    batch.set(doc(db, 'chats', chatId, 'media', mediaId, 'chunks', String(idx)), {
      index: idx,
      data: chunkData,
    } satisfies MediaChunk);
  });

  batch.set(doc(db, 'chats', chatId, 'messages', msgId), {
    id: msgId,
    chatId,
    senderId: sender.uid,
    senderName: clampString(sender.displayName, MAX_DISPLAY_NAME_LENGTH),
    text: cleanCaption,
    replyToId: replyTo?.id || '',
    replyToSender: replyTo ? clampString(replyTo.senderName, MAX_DISPLAY_NAME_LENGTH) : '',
    replyToText: replyTo ? clampString(replyTo.text || replyTo.attachmentName, 200) : '',
    attachmentType: params.kind,
    attachmentId: mediaId,
    attachmentName: cleanName,
    attachmentMime: cleanMime,
    attachmentSize: params.blob.size,
    attachmentDuration: durationSec,
    attachmentWaveform: waveform,
    attachmentThumb: thumb,
    reactions: {},
    edited: false,
    createdAt: now,
    updatedAt: now,
  } satisfies Message);

  batch.update(doc(db, 'chats', chatId), {
    lastMessageText: previewLabel.slice(0, 200),
    lastMessageSenderId: sender.uid,
    lastMessageSenderName: clampString(sender.displayName, MAX_DISPLAY_NAME_LENGTH),
    lastMessageAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `chats/${chatId}/media/${mediaId}`);
  }
}

const mediaBlobUrlCache = new Map<string, string>();
const mediaInFlightCache = new Map<string, Promise<string>>();

export async function loadMediaObjectUrl(
  chatId: string,
  mediaId: string,
  mimeType: string,
): Promise<string> {
  const cacheKey = `${chatId}:${mediaId}`;
  const cached = mediaBlobUrlCache.get(cacheKey);
  if (cached) return cached;

  const inflight = mediaInFlightCache.get(cacheKey);
  if (inflight) return inflight;

  const promise = (async () => {
    const chunksPath = `chats/${chatId}/media/${mediaId}/chunks`;
    try {
      const q = query(
        collection(db, 'chats', chatId, 'media', mediaId, 'chunks'),
        orderBy('index', 'asc'),
      );
      const snap = await getDocs(q);
      const joined = snap.docs.map((d) => (d.data() as MediaChunk).data).join('');
      const blob = base64ToBlob(joined, mimeType);
      const url = URL.createObjectURL(blob);
      mediaBlobUrlCache.set(cacheKey, url);
      return url;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, chunksPath);
    } finally {
      mediaInFlightCache.delete(cacheKey);
    }
  })();

  mediaInFlightCache.set(cacheKey, promise);
  return promise;
}

export async function editMessage(
  chatId: string,
  messageId: string,
  rawText: string,
  isLatest: boolean,
  sender: PublicUser,
): Promise<void> {
  const text = clampString(rawText, MAX_MESSAGE_LENGTH);
  if (!text) return;

  const now = serverTimestamp();
  const batch = writeBatch(db);

  batch.update(doc(db, 'chats', chatId, 'messages', messageId), {
    text,
    edited: true,
    updatedAt: now,
  });

  if (isLatest) {
    batch.update(doc(db, 'chats', chatId), {
      lastMessageText: text.slice(0, 200),
      lastMessageSenderId: sender.uid,
      lastMessageSenderName: clampString(sender.displayName, MAX_DISPLAY_NAME_LENGTH),
      lastMessageAt: now,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chats/${chatId}/messages/${messageId}`);
  }
}

export async function deleteMessage(
  chatId: string,
  messageId: string,
  isLatest: boolean,
  fallbackPrevMessage: Message | null,
  isPinned: boolean,
): Promise<void> {
  const now = serverTimestamp();
  const batch = writeBatch(db);

  batch.delete(doc(db, 'chats', chatId, 'messages', messageId));

  if (isLatest) {
    const prevPreview = fallbackPrevMessage
      ? fallbackPrevMessage.text || fallbackPrevMessage.attachmentName || ''
      : '';
    batch.update(doc(db, 'chats', chatId), {
      lastMessageText: prevPreview.slice(0, 200),
      lastMessageSenderId: fallbackPrevMessage ? fallbackPrevMessage.senderId : '',
      lastMessageSenderName: fallbackPrevMessage ? fallbackPrevMessage.senderName.slice(0, 60) : '',
      lastMessageAt: now,
      updatedAt: now,
    });
  }

  if (isPinned) {
    batch.update(doc(db, 'chats', chatId), {
      pinnedMessageId: '',
      pinnedMessageText: '',
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `chats/${chatId}/messages/${messageId}`);
  }
}

export async function toggleReaction(
  chatId: string,
  message: Message,
  reactionKey: ReactionKey,
  uid: string,
): Promise<void> {
  const nextReactions: ReactionsMap = { ...(message.reactions || {}) };
  const currentList = Array.isArray(nextReactions[reactionKey])
    ? [...(nextReactions[reactionKey] as string[])]
    : [];

  if (currentList.includes(uid)) {
    const filtered = currentList.filter((id) => id !== uid);
    if (filtered.length === 0) {
      delete nextReactions[reactionKey];
    } else {
      nextReactions[reactionKey] = filtered;
    }
  } else if (currentList.length < MAX_GROUP_MEMBERS) {
    nextReactions[reactionKey] = [...currentList, uid];
  }

  const path = `chats/${chatId}/messages/${message.id}`;
  try {
    await updateDoc(doc(db, 'chats', chatId, 'messages', message.id), {
      reactions: nextReactions,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function pinMessage(
  chatId: string,
  messageId: string,
  text: string,
): Promise<void> {
  const path = `chats/${chatId}`;
  try {
    await updateDoc(doc(db, 'chats', chatId), {
      pinnedMessageId: messageId,
      pinnedMessageText: clampString(text, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function unpinMessage(chatId: string): Promise<void> {
  const path = `chats/${chatId}`;
  try {
    await updateDoc(doc(db, 'chats', chatId), {
      pinnedMessageId: '',
      pinnedMessageText: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
