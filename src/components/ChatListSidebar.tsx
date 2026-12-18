import {
  Check,
  Copy,
  Loader2,
  LogOut,
  Moon,
  MoreVertical,
  Search,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Chat, ChatFilter, HandleLookup, PublicUser, ThemeMode } from '../types';
import { formatChatListTime } from '../utils/format';
import { LogoMark } from './LogoMark';
import { UserAvatar } from './UserAvatar';

interface ChatListSidebarProps {
  currentUser: PublicUser;
  chats: Chat[];
  activeChatId: string | null;
  userDirectory: Record<string, PublicUser>;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  filter: ChatFilter;
  onFilterChange: (f: ChatFilter) => void;
  onSelectChat: (chatId: string) => void;
  onSearchUsers: (query: string) => Promise<HandleLookup[]>;
  onSelectGlobalUser: (user: HandleLookup) => Promise<void>;
  onOpenCreateGroup: () => void;
  onOpenProfile: () => void;
  onLogout: () => Promise<void>;
  theme: ThemeMode;
  onToggleTheme: () => void;
  loadingChats: boolean;
}

const FILTER_TABS: { id: ChatFilter; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'direct', label: 'Личные' },
  { id: 'group', label: 'Группы' },
  { id: 'notes', label: 'Заметки' },
];

export function ChatListSidebar({
  currentUser,
  chats,
  activeChatId,
  userDirectory,
  searchQuery,
  onSearchChange,
  filter,
  onFilterChange,
  onSelectChat,
  onSearchUsers,
  onSelectGlobalUser,
  onOpenCreateGroup,
  onOpenProfile,
  onLogout,
  theme,
  onToggleTheme,
  loadingChats,
}: ChatListSidebarProps) {
  const [copiedHandle, setCopiedHandle] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [globalUsers, setGlobalUsers] = useState<HandleLookup[]>([]);
  const [searchingGlobal, setSearchingGlobal] = useState(false);
  const [openingUid, setOpeningUid] = useState<string | null>(null);
  const [openError, setOpenError] = useState('');
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setGlobalUsers([]);
      setSearchingGlobal(false);
      return;
    }

    let cancelled = false;
    setSearchingGlobal(true);
    const timer = window.setTimeout(() => {
      void onSearchUsers(trimmed)
        .then((results) => {
          if (!cancelled) setGlobalUsers(results);
        })
        .catch(() => {
          if (!cancelled) setGlobalUsers([]);
        })
        .finally(() => {
          if (!cancelled) setSearchingGlobal(false);
        });
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, onSearchUsers]);

  const resolveChatMeta = (chat: Chat) => {
    if (chat.type === 'direct') {
      const peerId = chat.memberIds.find((id) => id !== currentUser.uid) || currentUser.uid;
      const peer = userDirectory[peerId];
      const fallbackTitle = chat.createdBy === currentUser.uid ? chat.name : 'Собеседник';
      return {
        peerId,
        title: peer?.displayName || fallbackTitle,
        subtitle: peer ? `@${peer.handle}` : '',
        avatarColor: peer?.avatarColor || '#27272A',
        avatarSrc: peer?.photoURL || '',
        kind: 'user' as const,
      };
    }
    return {
      peerId: '',
      title: chat.name,
      subtitle: chat.type === 'group' ? `${chat.memberIds.length} уч.` : 'Заметки',
      avatarColor: '#27272A',
      avatarSrc: chat.avatarUrl || '',
      kind: chat.type === 'notes' ? ('notes' as const) : ('group' as const),
    };
  };

  const trimmedQuery = searchQuery.trim();
  const qLower = trimmedQuery.toLowerCase();

  const filteredChats = chats.filter((chat) => {
    if (filter !== 'all' && chat.type !== filter) return false;
    if (!qLower) return true;
    const meta = resolveChatMeta(chat);
    return (
      meta.title.toLowerCase().includes(qLower) ||
      meta.subtitle.toLowerCase().includes(qLower) ||
      chat.lastMessageText.toLowerCase().includes(qLower)
    );
  });

  const existingDirectPeerIds = new Set(
    filteredChats
      .filter((c) => c.type === 'direct')
      .map((c) => c.memberIds.find((id) => id !== currentUser.uid) || '')
      .filter(Boolean),
  );

  const visibleGlobalUsers = trimmedQuery
    ? globalUsers.filter((u) => !existingDirectPeerIds.has(u.uid))
    : [];

  const handleCopyMyHandle = async () => {
    try {
      await navigator.clipboard.writeText(`@${currentUser.handle}`);
      setCopiedHandle(true);
      setTimeout(() => setCopiedHandle(false), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  const handlePickGlobalUser = async (user: HandleLookup) => {
    if (openingUid) return;
    setOpeningUid(user.uid);
    setOpenError('');
    try {
      await onSelectGlobalUser(user);
      onSearchChange('');
      if (filter !== 'all' && filter !== 'direct') {
        onFilterChange('all');
      }
    } catch {
      setOpenError('Не удалось открыть чат');
    } finally {
      setOpeningUid(null);
    }
  };

  return (
    <aside className="flex flex-col h-full w-full min-h-0 min-w-0 overflow-hidden border-r border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0C0C0E] select-none">
      {/* Top Bar */}
      <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2 shrink-0 min-h-[64px]">
        <LogoMark size="sm" imgClassName="w-[177px] h-[37px]" />
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
            title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
            className="w-9 h-9 inline-flex items-center justify-center rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Меню"
              aria-expanded={menuOpen}
              className={`w-9 h-9 inline-flex items-center justify-center rounded-xl border border-neutral-200 dark:border-neutral-800 transition-colors cursor-pointer ${
                menuOpen
                  ? 'bg-neutral-100 dark:bg-neutral-900 text-neutral-950 dark:text-neutral-50'
                  : 'text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900'
              }`}
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-full mt-2 w-52 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] shadow-lg p-1.5 z-40 animate-modal-pop">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenCreateGroup();
                  }}
                  className="w-full px-3 py-2 rounded-lg flex items-center gap-2.5 text-sm text-neutral-900 dark:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer text-left"
                >
                  <Users className="w-4 h-4 text-neutral-500 shrink-0" />
                  <span>Создать группу</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenProfile();
                  }}
                  className="w-full px-3 py-2 rounded-lg flex items-center gap-2.5 text-sm text-neutral-900 dark:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer text-left"
                >
                  <Settings className="w-4 h-4 text-neutral-500 shrink-0" />
                  <span>Настройки профиля</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="px-3.5 py-3 border-b border-neutral-200 dark:border-neutral-800 space-y-2.5 shrink-0">
        <div className="relative">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Поиск людей и чатов..."
            aria-label="Поиск людей и чатов"
            className="w-full pl-9 pr-8 py-2 text-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#141417] text-neutral-950 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-950 dark:focus:border-neutral-400 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Очистить поиск"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-4 gap-1 p-1 bg-neutral-100 dark:bg-[#141417] rounded-xl">
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onFilterChange(tab.id)}
                className={`py-1.5 px-1 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap truncate ${
                  active
                    ? 'bg-white dark:bg-neutral-800 text-neutral-950 dark:text-neutral-50'
                    : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-neutral-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Chat List + Telegram-style Global Search */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-0.5">
        {loadingChats ? (
          <div className="space-y-2 p-2">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-15 rounded-xl bg-neutral-100 dark:bg-neutral-900 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <>
            {trimmedQuery && filteredChats.length > 0 && visibleGlobalUsers.length > 0 && (
              <div className="px-3 pt-1 pb-1 text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
                Чаты
              </div>
            )}

            {filteredChats.map((chat) => {
              const meta = resolveChatMeta(chat);
              const isActive = chat.id === activeChatId;
              const previewSender =
                chat.type === 'notes'
                  ? ''
                  : chat.lastMessageText && chat.lastMessageSenderId === currentUser.uid
                    ? 'Вы: '
                    : chat.type === 'group' && chat.lastMessageSenderName && chat.lastMessageText
                      ? `${chat.lastMessageSenderName}: `
                      : '';

              return (
                <button
                  key={chat.id}
                  type="button"
                  onClick={() => onSelectChat(chat.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-3 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-neutral-100 dark:bg-[#1C1C20]'
                      : 'hover:bg-neutral-50 dark:hover:bg-[#141417]'
                  }`}
                >
                  <UserAvatar
                    name={meta.title}
                    src={meta.avatarSrc}
                    color={meta.avatarColor}
                    kind={meta.kind}
                    size="md"
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="text-sm font-medium text-neutral-950 dark:text-neutral-100 truncate">
                        {meta.title}
                      </span>
                      <span className="text-[11px] text-neutral-400 dark:text-neutral-500 font-mono-tabular shrink-0">
                        {formatChatListTime(chat.lastMessageAt || chat.updatedAt)}
                      </span>
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                      {chat.lastMessageText ? (
                        <>
                          {previewSender && (
                            <span className="text-neutral-700 dark:text-neutral-300 font-medium">
                              {previewSender}
                            </span>
                          )}
                          {chat.lastMessageText}
                        </>
                      ) : (
                        <span className="opacity-70">Нет сообщений</span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}

            {trimmedQuery && (
              <div className="pt-2">
                {(visibleGlobalUsers.length > 0 || searchingGlobal) && (
                  <div className="px-3 pb-1 flex items-center justify-between text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
                    <span>Глобальный поиск</span>
                    {searchingGlobal && <Loader2 className="w-3 h-3 animate-spin" />}
                  </div>
                )}

                {openError && (
                  <div className="px-3 pb-1 text-xs text-red-600 dark:text-red-400">
                    {openError}
                  </div>
                )}

                {visibleGlobalUsers.map((user) => (
                  <button
                    key={user.uid}
                    type="button"
                    disabled={openingUid === user.uid}
                    onClick={() => void handlePickGlobalUser(user)}
                    className="w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-3 hover:bg-neutral-50 dark:hover:bg-[#141417] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <UserAvatar
                      name={user.displayName}
                      src={user.photoURL}
                      color={user.avatarColor}
                      size="md"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-neutral-950 dark:text-neutral-100 truncate">
                        {user.displayName}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400 font-mono-tabular truncate">
                        @{user.handle}
                      </div>
                    </div>
                    {openingUid === user.uid && (
                      <Loader2 className="w-4 h-4 animate-spin text-neutral-400 shrink-0" />
                    )}
                  </button>
                ))}
              </div>
            )}

            {filteredChats.length === 0 && !searchingGlobal && visibleGlobalUsers.length === 0 && (
              <div className="h-full flex flex-col items-center justify-center text-center px-5 py-10">
                <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                  {trimmedQuery || filter !== 'all' ? 'Ничего не найдено' : 'Чатов пока нет'}
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-4">
                  {trimmedQuery || filter !== 'all'
                    ? 'Попробуйте ввести другое имя или @user'
                    : 'Найдите человека через поиск выше или создайте группу'}
                </p>
                {trimmedQuery || filter !== 'all' ? (
                  <button
                    type="button"
                    onClick={() => {
                      onSearchChange('');
                      onFilterChange('all');
                    }}
                    className="px-3.5 py-2 text-xs font-medium rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer"
                  >
                    Сбросить
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenCreateGroup}
                    className="px-4 py-2 text-xs font-medium rounded-xl bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 cursor-pointer"
                  >
                    Создать группу
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* User Footer */}
      <div className="px-3.5 py-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenProfile}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-xl p-1 -ml-1 hover:bg-neutral-100 dark:hover:bg-[#141417] transition-colors cursor-pointer"
        >
          <UserAvatar
            name={currentUser.displayName}
            src={currentUser.photoURL}
            color={currentUser.avatarColor}
            size="sm"
          />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-neutral-950 dark:text-neutral-100 truncate">
              {currentUser.displayName}
            </div>
            <div className="text-xs text-neutral-500 dark:text-neutral-400 font-mono-tabular truncate">
              @{currentUser.handle}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopyMyHandle()}
            aria-label="Скопировать @user"
            title="Скопировать @user"
            className="w-9 h-9 inline-flex items-center justify-center rounded-xl text-neutral-500 hover:bg-neutral-100 dark:hover:bg-[#141417] hover:text-neutral-950 dark:hover:text-neutral-100 transition-colors cursor-pointer"
          >
            {copiedHandle ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onOpenProfile}
            aria-label="Профиль"
            title="Профиль"
            className="w-9 h-9 inline-flex items-center justify-center rounded-xl text-neutral-500 hover:bg-neutral-100 dark:hover:bg-[#141417] hover:text-neutral-950 dark:hover:text-neutral-100 transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => void onLogout()}
            aria-label="Выйти"
            title="Выйти"
            className="w-9 h-9 inline-flex items-center justify-center rounded-xl text-neutral-500 hover:bg-neutral-100 dark:hover:bg-[#141417] hover:text-neutral-950 dark:hover:text-neutral-100 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
