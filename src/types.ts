import type { FieldValue } from 'firebase/firestore';

export type ThemeMode = 'light' | 'dark';
export type ChatType = 'notes' | 'direct' | 'group';
export type ChatFilter = 'all' | ChatType;
export type AttachmentType = '' | 'image' | 'voice' | 'file';
export type ReactionKey = 'like' | 'heart' | 'laugh' | 'fire' | 'eyes' | 'check';

export const REACTION_OPTIONS: { key: ReactionKey; emoji: string; label: string }[] = [
  { key: 'like', emoji: '👍', label: 'Нравится' },
  { key: 'heart', emoji: '❤️', label: 'Сердце' },
  { key: 'laugh', emoji: '😂', label: 'Смех' },
  { key: 'fire', emoji: '🔥', label: 'Огонь' },
  { key: 'eyes', emoji: '👀', label: 'Взгляд' },
  { key: 'check', emoji: '✅', label: 'Готово' },
];

export const AVATAR_COLORS = [
  '#111111',
  '#27272A',
  '#3F3F46',
  '#52525B',
  '#71717A',
  '#1F2937',
  '#374151',
  '#4B5563',
];

export const MAX_MESSAGE_LENGTH = 4000;
export const MAX_CHAT_NAME_LENGTH = 80;
export const MAX_CHAT_DESC_LENGTH = 200;
export const MAX_DISPLAY_NAME_LENGTH = 60;
export const MAX_BIO_LENGTH = 160;
export const MAX_STATUS_LENGTH = 60;
export const MAX_HANDLE_LENGTH = 32;
export const MIN_HANDLE_LENGTH = 3;
export const MAX_GROUP_MEMBERS = 20;
export const MAX_UPLOAD_BYTES = 3_500_000; // ~3.5 MB raw (~4.6 MB base64 <= 15 chunks)
export const MEDIA_CHUNK_CHARS = 320_000;
export const HANDLE_REGEX = /^[a-z0-9_.]{3,32}$/;
export const LEGACY_HANDLE_REGEX = HANDLE_REGEX;

export type TimestampLike =
  | FieldValue
  | {
      toDate?: () => Date;
      toMillis?: () => number;
      seconds?: number;
    };

export interface UserPrivate {
  uid: string;
  email: string;
  theme: ThemeMode;
  seededNotes: boolean;
  createdAt?: TimestampLike | null;
  updatedAt?: TimestampLike | null;
}

export interface PublicUser {
  uid: string;
  displayName: string;
  handle: string;
  bio: string;
  statusText: string;
  avatarColor: string;
  photoURL: string;
  createdAt?: TimestampLike | null;
  updatedAt?: TimestampLike | null;
}

export interface HandleLookup {
  uid: string;
  handle: string;
  displayName: string;
  avatarColor: string;
  photoURL: string;
  updatedAt?: TimestampLike | null;
}

export interface Contact {
  uid: string;
  displayName: string;
  handle: string;
  avatarColor: string;
  photoURL: string;
  addedAt?: TimestampLike | null;
}

export interface Chat {
  id: string;
  type: ChatType;
  name: string;
  description: string;
  avatarUrl: string;
  createdBy: string;
  memberIds: string[];
  lastMessageText: string;
  lastMessageSenderId: string;
  lastMessageSenderName: string;
  lastMessageAt?: TimestampLike | null;
  pinnedMessageId: string;
  pinnedMessageText: string;
  createdAt?: TimestampLike | null;
  updatedAt?: TimestampLike | null;
}

export type ReactionsMap = Partial<Record<ReactionKey, string[]>>;

export interface Message {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  text: string;
  replyToId: string;
  replyToSender: string;
  replyToText: string;
  attachmentType: AttachmentType;
  attachmentId: string;
  attachmentName: string;
  attachmentMime: string;
  attachmentSize: number;
  attachmentDuration: number;
  attachmentWaveform: number[];
  attachmentThumb: string;
  reactions: ReactionsMap;
  edited: boolean;
  createdAt?: TimestampLike | null;
  updatedAt?: TimestampLike | null;
}

export interface ChatMedia {
  id: string;
  chatId: string;
  senderId: string;
  kind: 'image' | 'voice' | 'file';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  chunkCount: number;
  createdAt?: TimestampLike | null;
}

export interface MediaChunk {
  index: number;
  data: string;
}

export type CallKind = 'audio' | 'video';
export type CallStatus = 'ringing' | 'active' | 'ended' | 'declined' | 'missed';

export interface CallSession {
  id: string;
  chatId: string;
  callerId: string;
  callerName: string;
  callerPhotoURL: string;
  callerColor: string;
  calleeId: string;
  calleeName: string;
  calleePhotoURL: string;
  calleeColor: string;
  participantIds: string[];
  kind: CallKind;
  status: CallStatus;
  offer: string;
  answer: string;
  createdAt?: TimestampLike | null;
  updatedAt?: TimestampLike | null;
}
