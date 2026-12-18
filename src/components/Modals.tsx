import { Camera, Check, Copy, Search, Trash2, UserPlus, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import {
  AVATAR_COLORS,
  Chat,
  Contact,
  HandleLookup,
  MAX_BIO_LENGTH,
  MAX_CHAT_DESC_LENGTH,
  MAX_CHAT_NAME_LENGTH,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_GROUP_MEMBERS,
  MAX_HANDLE_LENGTH,
  MAX_STATUS_LENGTH,
  PublicUser,
} from '../types';
import {
  cleanHandleForQuery,
  isReadableHandleFormat,
  validateHandle,
} from '../services/messengerService';
import { compressAvatarToDataUrl } from '../utils/media';
import { UserAvatar } from './UserAvatar';

/* -------------------- Create Group Modal -------------------- */

interface CreateGroupModalProps {
  open: boolean;
  onClose: () => void;
  contacts: Contact[];
  onSearchUsers: (query: string) => Promise<HandleLookup[]>;
  onCreateGroup: (
    name: string,
    description: string,
    memberIds: string[],
    avatarUrl?: string,
  ) => Promise<void>;
}

export function CreateGroupModal({
  open,
  onClose,
  contacts,
  onSearchUsers,
  onCreateGroup,
}: CreateGroupModalProps) {
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [memberQuery, setMemberQuery] = useState('');
  const [searchResults, setSearchResults] = useState<HandleLookup[]>([]);
  const [searching, setSearching] = useState(false);
  const [groupMembers, setGroupMembers] = useState<HandleLookup[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setGroupName('');
    setGroupDesc('');
    setAvatarUrl('');
    setGroupMembers([]);
    setFormError('');
    setMemberQuery('');
    setSearchResults([]);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const trimmed = memberQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void onSearchUsers(trimmed)
        .then((res) => {
          if (!cancelled) setSearchResults(res);
        })
        .catch(() => {
          if (!cancelled) setSearchResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [memberQuery, open, onSearchUsers]);

  if (!open) return null;

  const toggleMember = (user: HandleLookup) => {
    setFormError('');
    const exists = groupMembers.some((m) => m.uid === user.uid);
    if (exists) {
      setGroupMembers((prev) => prev.filter((m) => m.uid !== user.uid));
    } else if (groupMembers.length + 1 >= MAX_GROUP_MEMBERS) {
      setFormError(`Максимум ${MAX_GROUP_MEMBERS} участников`);
    } else {
      setGroupMembers((prev) => [...prev, user]);
    }
  };

  const handleGroupAvatarUpload = async (file: File) => {
    setFormError('');
    try {
      const compressed = await compressAvatarToDataUrl(file);
      setAvatarUrl(compressed);
    } catch {
      setFormError('Не удалось обработать изображение');
    }
  };

  const submitGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const name = groupName.trim();
    if (!name) {
      setFormError('Введите название группы');
      return;
    }
    setSubmitting(true);
    try {
      await onCreateGroup(
        name,
        groupDesc.trim(),
        groupMembers.map((m) => m.uid),
        avatarUrl,
      );
      setGroupName('');
      setGroupDesc('');
      setAvatarUrl('');
      setGroupMembers([]);
      onClose();
    } catch {
      setFormError('Не удалось создать группу. Попробуйте ещё раз.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-group-title"
        className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#121215] p-6 animate-modal-pop max-h-[88dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between mb-5">
          <h2
            id="create-group-title"
            className="text-base font-semibold text-neutral-950 dark:text-neutral-50"
          >
            Создать группу
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          ref={avatarInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void handleGroupAvatarUpload(f);
          }}
        />

        <form onSubmit={(e) => void submitGroup(e)} className="space-y-4">
          <div className="flex items-center gap-3.5">
            <div className="relative shrink-0">
              <UserAvatar
                name={groupName || 'Группа'}
                src={avatarUrl}
                color="#27272A"
                kind="group"
                size="lg"
              />
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                aria-label="Загрузить фото группы"
                className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 border border-white dark:border-neutral-900 flex items-center justify-center cursor-pointer"
              >
                <Camera className="w-3 h-3" />
              </button>
            </div>
            <div className="flex-1 min-w-0">
              <input
                type="text"
                maxLength={MAX_CHAT_NAME_LENGTH}
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Название группы"
                autoFocus
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0C0C0E] text-neutral-950 dark:text-neutral-100 focus:outline-none focus:border-neutral-950 dark:focus:border-neutral-400"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
              Описание
            </label>
            <input
              type="text"
              maxLength={MAX_CHAT_DESC_LENGTH}
              value={groupDesc}
              onChange={(e) => setGroupDesc(e.target.value)}
              placeholder="О чём этот чат (необязательно)"
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0C0C0E] text-neutral-950 dark:text-neutral-100 focus:outline-none focus:border-neutral-950 dark:focus:border-neutral-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
              Участники ({groupMembers.length + 1})
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={memberQuery}
                onChange={(e) => setMemberQuery(e.target.value)}
                placeholder="Поиск людей по имени или @user..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0C0C0E] text-neutral-950 dark:text-neutral-100 focus:outline-none focus:border-neutral-950 dark:focus:border-neutral-400"
              />
            </div>

            {memberQuery.trim() && (
              <div className="mt-2 max-h-40 overflow-y-auto rounded-xl border border-neutral-200 dark:border-neutral-800 divide-y divide-neutral-100 dark:divide-neutral-800/70">
                {searching ? (
                  <div className="px-3 py-2.5 text-xs text-neutral-500">Поиск...</div>
                ) : searchResults.length === 0 ? (
                  <div className="px-3 py-2.5 text-xs text-neutral-500">Никого не найдено</div>
                ) : (
                  searchResults.map((u) => {
                    const selected = groupMembers.some((m) => m.uid === u.uid);
                    return (
                      <button
                        key={u.uid}
                        type="button"
                        onClick={() => toggleMember(u)}
                        className="w-full px-3 py-2 flex items-center justify-between gap-2.5 text-left hover:bg-neutral-50 dark:hover:bg-neutral-900 cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <UserAvatar
                            name={u.displayName}
                            src={u.photoURL}
                            color={u.avatarColor}
                            size="xs"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-neutral-950 dark:text-neutral-100 truncate">
                              {u.displayName}
                            </div>
                            <div className="text-[11px] text-neutral-500 font-mono-tabular truncate">
                              @{u.handle}
                            </div>
                          </div>
                        </div>
                        {selected && (
                          <Check className="w-4 h-4 text-neutral-950 dark:text-white shrink-0" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {groupMembers.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {groupMembers.map((m) => (
                <button
                  key={m.uid}
                  type="button"
                  onClick={() => toggleMember(m)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border border-neutral-950 bg-neutral-950 text-white dark:border-white dark:bg-white dark:text-neutral-950 cursor-pointer"
                >
                  <span>{m.displayName}</span>
                  <X className="w-3 h-3 opacity-75" />
                </button>
              ))}
            </div>
          )}

          {contacts.length > 0 && !memberQuery.trim() && (
            <div>
              <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
                Недавние контакты
              </div>
              <div className="flex flex-wrap gap-1.5">
                {contacts.map((c) => {
                  const selected = groupMembers.some((m) => m.uid === c.uid);
                  return (
                    <button
                      key={c.uid}
                      type="button"
                      onClick={() => toggleMember(c)}
                      className={`px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer ${
                        selected
                          ? 'border-neutral-950 bg-neutral-950 text-white dark:border-white dark:bg-white dark:text-neutral-950'
                          : 'border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                      }`}
                    >
                      {c.displayName}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {formError && <p className="text-xs text-red-600 dark:text-red-400">{formError}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium rounded-xl bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Создание...' : 'Создать группу'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* -------------------- Profile Settings Modal -------------------- */

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: PublicUser;
  email: string;
  onSaveProfile: (updates: {
    displayName: string;
    handle: string;
    bio: string;
    statusText: string;
    avatarColor: string;
    photoURL: string;
  }) => Promise<{ ok: true; handle: string } | { ok: false; error: string }>;
  onLogout: () => Promise<void>;
}

export function ProfileModal({
  open,
  onClose,
  currentUser,
  email,
  onSaveProfile,
  onLogout,
}: ProfileModalProps) {
  const [displayName, setDisplayName] = useState(currentUser.displayName);
  const [handle, setHandle] = useState(currentUser.handle);
  const [statusText, setStatusText] = useState(currentUser.statusText);
  const [bio, setBio] = useState(currentUser.bio);
  const [avatarColor, setAvatarColor] = useState(currentUser.avatarColor);
  const [photoURL, setPhotoURL] = useState(currentUser.photoURL);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setDisplayName(currentUser.displayName);
    setHandle(currentUser.handle);
    setStatusText(currentUser.statusText);
    setBio(currentUser.bio);
    setAvatarColor(currentUser.avatarColor);
    setPhotoURL(currentUser.photoURL);
    setError('');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, currentUser, onClose]);

  if (!open) return null;

  const handleAvatarUpload = async (file: File) => {
    setError('');
    try {
      const compressed = await compressAvatarToDataUrl(file);
      setPhotoURL(compressed);
    } catch {
      setError('Не удалось загрузить фото');
    }
  };

  const handleUsernameInputChange = (rawValue: string) => {
    setError('');
    const cleaned = rawValue
      .replace(/^@+/, '')
      .toLowerCase()
      .replace(/[^a-z0-9_.]/g, '')
      .slice(0, MAX_HANDLE_LENGTH);
    setHandle(cleaned);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const check = validateHandle(handle);
    if (!check.ok) {
      setError(check.error);
      return;
    }

    setSaving(true);
    try {
      const res = await onSaveProfile({
        displayName,
        handle: check.handle,
        bio,
        statusText,
        avatarColor,
        photoURL,
      });
      if (!res.ok) {
        setError(res.error);
      } else {
        onClose();
      }
    } catch {
      setError('Не удалось сохранить профиль. Попробуйте ещё раз.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-modal-title"
        className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#121215] p-6 animate-modal-pop max-h-[90dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 id="profile-modal-title" className="text-base font-semibold text-neutral-950 dark:text-neutral-50">
            Профиль
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void handleAvatarUpload(f);
          }}
        />

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div className="flex items-center gap-4 pb-3.5 border-b border-neutral-200 dark:border-neutral-800">
            <div className="relative shrink-0">
              <UserAvatar
                name={displayName || currentUser.displayName}
                src={photoURL}
                color={avatarColor}
                size="xl"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label="Изменить фото"
                title="Загрузить фото"
                className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 border border-white dark:border-neutral-900 flex items-center justify-center cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="min-w-0 flex-1">
              <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">{email}</div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(`@${currentUser.handle}`);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  } catch {
                    // ignore
                  }
                }}
                className="inline-flex items-center gap-1.5 text-xs font-mono-tabular text-neutral-800 dark:text-neutral-200 hover:underline mt-0.5 cursor-pointer"
              >
                <span>@{currentUser.handle}</span>
                {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              </button>
              {photoURL && (
                <div className="mt-1.5">
                  <button
                    type="button"
                    onClick={() => setPhotoURL('')}
                    className="text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 underline cursor-pointer"
                  >
                    Удалить фото
                  </button>
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
              Тон без фото
            </label>
            <div className="flex items-center gap-2">
              {AVATAR_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setAvatarColor(color)}
                  aria-label={`Цвет ${color}`}
                  className={`w-7 h-7 rounded-full transition-transform cursor-pointer ${
                    avatarColor === color
                      ? 'ring-2 ring-offset-2 ring-neutral-950 dark:ring-white dark:ring-offset-neutral-900 scale-110'
                      : 'hover:scale-105'
                  }`}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
              Имя
            </label>
            <input
              type="text"
              maxLength={MAX_DISPLAY_NAME_LENGTH}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0C0C0E] text-neutral-950 dark:text-neutral-100 focus:outline-none focus:border-neutral-950 dark:focus:border-neutral-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
              @user
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-mono-tabular text-neutral-400 pointer-events-none">
                @
              </span>
              <input
                type="text"
                maxLength={MAX_HANDLE_LENGTH}
                value={handle}
                onChange={(e) => handleUsernameInputChange(e.target.value)}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="username"
                required
                className="w-full pl-8 pr-3.5 py-2 text-sm font-mono-tabular rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0C0C0E] text-neutral-950 dark:text-neutral-100 focus:outline-none focus:border-neutral-950 dark:focus:border-neutral-400"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
              Статус
            </label>
            <input
              type="text"
              maxLength={MAX_STATUS_LENGTH}
              value={statusText}
              onChange={(e) => setStatusText(e.target.value)}
              placeholder="Например, На связи"
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0C0C0E] text-neutral-950 dark:text-neutral-100 focus:outline-none focus:border-neutral-950 dark:focus:border-neutral-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
              О себе
            </label>
            <input
              type="text"
              maxLength={MAX_BIO_LENGTH}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Коротко о себе"
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0C0C0E] text-neutral-950 dark:text-neutral-100 focus:outline-none focus:border-neutral-950 dark:focus:border-neutral-400"
            />
          </div>

          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

          <div className="flex items-center justify-between gap-2 pt-3 border-t border-neutral-200 dark:border-neutral-800">
            <button
              type="button"
              onClick={() => void onLogout()}
              className="px-3 py-2 text-xs font-medium rounded-xl text-red-600 dark:text-red-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
            >
              Выйти
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium rounded-xl bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Сохранение...' : 'Сохранить'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

/* -------------------- Chat Info & Management Modal -------------------- */

interface ChatInfoModalProps {
  open: boolean;
  onClose: () => void;
  chat: Chat | null;
  currentUser: PublicUser;
  userDirectory: Record<string, PublicUser>;
  onLookupHandle: (handle: string) => Promise<HandleLookup | null>;
  onRenameChat: (
    chatId: string,
    name: string,
    description: string,
    avatarUrl?: string,
  ) => Promise<void>;
  onAddMember: (chatId: string, currentMemberIds: string[], newUid: string) => Promise<boolean>;
  onLeaveOrDelete: (chat: Chat) => Promise<void>;
}

export function ChatInfoModal({
  open,
  onClose,
  chat,
  currentUser,
  userDirectory,
  onLookupHandle,
  onRenameChat,
  onAddMember,
  onLeaveOrDelete,
}: ChatInfoModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [addHandle, setAddHandle] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const groupPhotoRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open || !chat) return;
    setName(chat.name);
    setDescription(chat.description);
    setAvatarUrl(chat.avatarUrl || '');
    setAddHandle('');
    setStatusMsg('');
    setConfirmDelete(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, chat, onClose]);

  if (!open || !chat) return null;

  const isCreator = chat.createdBy === currentUser.uid;
  const canEditMeta = isCreator && (chat.type === 'group' || chat.type === 'notes');
  const canAddMembers = isCreator && chat.type === 'group';

  const handleGroupAvatarUpload = async (file: File) => {
    setStatusMsg('');
    try {
      const compressed = await compressAvatarToDataUrl(file);
      setAvatarUrl(compressed);
    } catch {
      setStatusMsg('Не удалось загрузить фото');
    }
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setStatusMsg('');
    setBusy(true);
    try {
      await onRenameChat(chat.id, name, description, avatarUrl);
      setStatusMsg('Сохранено');
    } catch {
      setStatusMsg('Не удалось сохранить изменения');
    } finally {
      setBusy(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg('');
    const clean = cleanHandleForQuery(addHandle);
    if (!isReadableHandleFormat(clean)) {
      setStatusMsg('Введите корректный @user');
      return;
    }
    setBusy(true);
    try {
      const found = await onLookupHandle(clean);
      if (!found) {
        setStatusMsg(`Пользователь @${clean} не найден`);
        return;
      }
      const added = await onAddMember(chat.id, chat.memberIds, found.uid);
      if (!added) {
        setStatusMsg('Уже в группе или достигнут лимит (20)');
      } else {
        setAddHandle('');
        setStatusMsg(`Добавлен @${found.handle}`);
      }
    } catch {
      setStatusMsg('Не удалось добавить участника');
    } finally {
      setBusy(false);
    }
  };

  const peerUser =
    chat.type === 'direct'
      ? userDirectory[chat.memberIds.find((id) => id !== currentUser.uid) || '']
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="chat-info-title"
        className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#121215] p-6 animate-modal-pop max-h-[85dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 id="chat-info-title" className="text-base font-semibold text-neutral-950 dark:text-neutral-50">
            {chat.type === 'notes'
              ? 'Заметки'
              : chat.type === 'direct'
                ? 'О собеседнике'
                : 'О группе'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          ref={groupPhotoRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void handleGroupAvatarUpload(f);
          }}
        />

        {canEditMeta ? (
          <form onSubmit={(e) => void handleSaveMeta(e)} className="space-y-3 mb-5">
            {chat.type === 'group' && (
              <div className="flex items-center gap-3 pb-2">
                <div className="relative">
                  <UserAvatar
                    name={name || chat.name}
                    src={avatarUrl}
                    color="#27272A"
                    kind="group"
                    size="lg"
                  />
                  <button
                    type="button"
                    onClick={() => groupPhotoRef.current?.click()}
                    aria-label="Изменить фото группы"
                    className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 border border-white dark:border-neutral-900 flex items-center justify-center cursor-pointer"
                  >
                    <Camera className="w-3 h-3" />
                  </button>
                </div>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl('')}
                    className="text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 underline cursor-pointer"
                  >
                    Удалить фото
                  </button>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                Название
              </label>
              <input
                type="text"
                maxLength={MAX_CHAT_NAME_LENGTH}
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0C0C0E] text-neutral-950 dark:text-neutral-100 focus:outline-none focus:border-neutral-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                Описание
              </label>
              <input
                type="text"
                maxLength={MAX_CHAT_DESC_LENGTH}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0C0C0E] text-neutral-950 dark:text-neutral-100 focus:outline-none focus:border-neutral-950"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-medium rounded-xl bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 hover:opacity-90 cursor-pointer"
            >
              Сохранить
            </button>
          </form>
        ) : chat.type === 'direct' ? (
          <div className="mb-5 flex items-center gap-3.5">
            <UserAvatar
              name={peerUser?.displayName || 'Собеседник'}
              src={peerUser?.photoURL}
              color={peerUser?.avatarColor || '#27272A'}
              kind="user"
              size="lg"
            />
            <div className="min-w-0">
              <div className="text-base font-semibold text-neutral-950 dark:text-neutral-100 truncate">
                {peerUser?.displayName || 'Собеседник'}
              </div>
              {peerUser?.handle && (
                <div className="text-xs text-neutral-500 font-mono-tabular">
                  @{peerUser.handle}
                </div>
              )}
              {peerUser?.statusText && (
                <div className="text-xs text-neutral-700 dark:text-neutral-300 mt-1">
                  {peerUser.statusText}
                </div>
              )}
              {peerUser?.bio && (
                <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                  {peerUser.bio}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="mb-5 flex items-center gap-3.5">
            <UserAvatar
              name={chat.name}
              src={chat.avatarUrl}
              color="#27272A"
              kind={chat.type === 'group' ? 'group' : 'notes'}
              size="lg"
            />
            <div className="min-w-0">
              <div className="text-base font-semibold text-neutral-950 dark:text-neutral-100 truncate">
                {chat.name}
              </div>
              {chat.description && (
                <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                  {chat.description}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Members — ONLY for group chats */}
        {chat.type === 'group' && (
          <div className="mb-5 pt-4 border-t border-neutral-200 dark:border-neutral-800">
            <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-2.5">
              Участники ({chat.memberIds.length})
            </div>
            <div className="space-y-2 max-h-44 overflow-y-auto">
              {chat.memberIds.map((uid) => {
                const user = uid === currentUser.uid ? currentUser : userDirectory[uid];
                return (
                  <div key={uid} className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar
                        name={user?.displayName || 'Пользователь'}
                        src={user?.photoURL}
                        color={user?.avatarColor || '#3F3F46'}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-neutral-950 dark:text-neutral-100 truncate">
                          {user?.displayName || 'Пользователь'}
                          {uid === currentUser.uid ? ' (Вы)' : ''}
                        </div>
                        {user?.handle && (
                          <div className="text-xs text-neutral-500 font-mono-tabular truncate">
                            @{user.handle}
                          </div>
                        )}
                      </div>
                    </div>
                    {uid === chat.createdBy && (
                      <span className="text-[11px] text-neutral-500 shrink-0">Создатель</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Invite to Group */}
        {canAddMembers && (
          <form
            onSubmit={(e) => void handleInvite(e)}
            className="mb-5 pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-2"
          >
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
              Пригласить по @user
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={addHandle}
                onChange={(e) => setAddHandle(e.target.value)}
                placeholder="@user"
                className="flex-1 px-3 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0C0C0E] text-neutral-950 dark:text-neutral-100 focus:outline-none focus:border-neutral-950"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Добавить</span>
              </button>
            </div>
          </form>
        )}

        {statusMsg && (
          <p className="text-xs text-neutral-700 dark:text-neutral-300 mb-3">{statusMsg}</p>
        )}

        <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2">
          {chat.type === 'notes' ? (
            <div />
          ) : !confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl text-red-600 dark:text-red-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                {chat.type === 'direct'
                  ? 'Удалить чат'
                  : isCreator
                    ? 'Удалить группу'
                    : 'Покинуть группу'}
              </span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setStatusMsg('');
                  try {
                    await onLeaveOrDelete(chat);
                    onClose();
                  } catch {
                    setStatusMsg('Не удалось выполнить действие');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-3 py-1.5 text-xs font-medium rounded-xl bg-red-600 text-white hover:bg-red-700 cursor-pointer"
              >
                Подтвердить
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-3 py-1.5 text-xs font-medium rounded-xl border border-neutral-200 dark:border-neutral-700 cursor-pointer"
              >
                Отмена
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
          >
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
}
