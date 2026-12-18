import {
  ArrowDown,
  ArrowLeft,
  Check,
  Copy,
  FileText,
  Info,
  Mic,
  Paperclip,
  Pencil,
  Phone,
  Pin,
  PinOff,
  Reply,
  Search,
  Send,
  Smile,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CallKind,
  Chat,
  MAX_MESSAGE_LENGTH,
  MAX_UPLOAD_BYTES,
  Message,
  PublicUser,
  REACTION_OPTIONS,
  ReactionKey,
} from '../types';
import {
  formatDateDivider,
  formatMessageTime,
  getDateKey,
  getMillis,
} from '../utils/format';
import { formatDuration, formatFileSize, prepareImageForChat } from '../utils/media';
import {
  FileAttachment,
  ImageAttachment,
  ImageLightbox,
  VoiceMessagePlayer,
} from './MediaWidgets';
import { UserAvatar } from './UserAvatar';

interface PendingAttachment {
  kind: 'image' | 'file';
  blob: Blob;
  fileName: string;
  mimeType: string;
  thumbDataUrl?: string;
  previewUrl?: string;
}

interface ChatWindowProps {
  chat: Chat | null;
  messages: Message[];
  loadingMessages: boolean;
  currentUser: PublicUser;
  userDirectory: Record<string, PublicUser>;
  onBackMobile: () => void;
  onOpenChatInfo: () => void;
  onSendMessage: (text: string, replyTo?: Message | null) => Promise<void>;
  onSendAttachment: (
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
  ) => Promise<void>;
  onEditMessage: (messageId: string, text: string, isLatest: boolean) => Promise<void>;
  onDeleteMessage: (
    messageId: string,
    isLatest: boolean,
    fallbackPrev: Message | null,
    isPinned: boolean,
  ) => Promise<void>;
  onToggleReaction: (message: Message, key: ReactionKey) => Promise<void>;
  onPinMessage: (messageId: string, text: string) => Promise<void>;
  onUnpinMessage: () => Promise<void>;
  onStartCall?: (kind: CallKind, peer: PublicUser) => void;
  callBusy?: boolean;
}

function formatMembersCount(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} участник`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} участника`;
  return `${count} участников`;
}

const QUICK_INSERT_EMOJIS = ['👍', '❤️', '🔥', '😂', '👏', '✅', '👀', '🎉', '🙏', '💡'];
const URL_REGEX = /(https?:\/\/[^\s<]+[^\s<.,:;"')\]!?])/g;

function renderTextWithLinks(text: string): React.ReactNode {
  const parts = text.split(URL_REGEX);
  return parts.map((part, idx) => {
    if (/^https?:\/\//.test(part)) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 break-all hover:opacity-75"
        >
          {part}
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function ChatWindow({
  chat,
  messages,
  loadingMessages,
  currentUser,
  userDirectory,
  onBackMobile,
  onOpenChatInfo,
  onSendMessage,
  onSendAttachment,
  onEditMessage,
  onDeleteMessage,
  onToggleReaction,
  onPinMessage,
  onUnpinMessage,
  onStartCall,
  callBusy = false,
}: ChatWindowProps) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [replyTarget, setReplyTarget] = useState<Message | null>(null);
  const [editingTarget, setEditingTarget] = useState<Message | null>(null);
  const [pendingAttachment, setPendingAttachment] = useState<PendingAttachment | null>(null);
  const [mediaError, setMediaError] = useState('');
  const [dragOver, setDragOver] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [showInChatSearch, setShowInChatSearch] = useState(false);
  const [inChatQuery, setInChatQuery] = useState('');
  const [showEmojiInsert, setShowEmojiInsert] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [sending, setSending] = useState(false);
  const [lightbox, setLightbox] = useState<{ src: string | null; name: string }>({
    src: null,
    name: '',
  });

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [recordingBars, setRecordingBars] = useState<number[]>([]);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const waveformSamplesRef = useRef<number[]>([]);
  const recordCancelledRef = useRef(false);
  const recordStartRef = useRef(0);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const emojiMenuRef = useRef<HTMLDivElement | null>(null);
  const msgRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const lastScrolledChatRef = useRef<string | null>(null);

  const currentDraft = chat ? drafts[chat.id] || '' : '';

  const setCurrentDraft = (val: string) => {
    if (!chat) return;
    setDrafts((prev) => ({ ...prev, [chat.id]: val }));
  };

  const cleanupRecording = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recordStreamRef.current) {
      recordStreamRef.current.getTracks().forEach((t) => t.stop());
      recordStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    mediaRecorderRef.current = null;
    setRecording(false);
    setRecordingSec(0);
    setRecordingBars([]);
  };

  useEffect(() => {
    return () => {
      cleanupRecording();
    };
  }, []);

  useEffect(() => {
    setReplyTarget(null);
    setEditingTarget(null);
    setConfirmDeleteId(null);
    setReactionPickerMsgId(null);
    setShowInChatSearch(false);
    setInChatQuery('');
    setShowEmojiInsert(false);
    setMediaError('');
    setPendingAttachment((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    if (recording) {
      recordCancelledRef.current = true;
      mediaRecorderRef.current?.stop();
      cleanupRecording();
    }
  }, [chat?.id]);

  useEffect(() => {
    if (!showEmojiInsert && !reactionPickerMsgId && !confirmDeleteId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowEmojiInsert(false);
        setReactionPickerMsgId(null);
        setConfirmDeleteId(null);
      }
    };
    const onDown = (e: MouseEvent) => {
      if (
        showEmojiInsert &&
        emojiMenuRef.current &&
        !emojiMenuRef.current.contains(e.target as Node)
      ) {
        setShowEmojiInsert(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [showEmojiInsert, reactionPickerMsgId, confirmDeleteId]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || !chat?.id || loadingMessages) return;
    const switchedChat = lastScrolledChatRef.current !== chat.id;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (switchedChat || distFromBottom < 240) {
      el.scrollTop = el.scrollHeight;
      lastScrolledChatRef.current = chat.id;
      setShowScrollBottom(false);
    }
  }, [messages.length, chat?.id, loadingMessages]);

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`;
  }, [currentDraft, editingTarget]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(dist > 260);
  };

  const scrollToBottom = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  };

  const jumpToMessage = (messageId: string) => {
    const target = msgRefs.current[messageId];
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(messageId);
    setTimeout(() => setHighlightedMsgId((prev) => (prev === messageId ? null : prev)), 1600);
  };

  const directPeer = useMemo(() => {
    if (!chat || chat.type !== 'direct') return null;
    const peerId = chat.memberIds.find((id) => id !== currentUser.uid);
    if (!peerId) return null;
    return userDirectory[peerId] || null;
  }, [chat, currentUser.uid, userDirectory]);

  const chatHeaderMeta = useMemo(() => {
    if (!chat) return null;
    if (chat.type === 'direct') {
      const fallbackTitle = chat.createdBy === currentUser.uid ? chat.name : 'Собеседник';
      return {
        title: directPeer?.displayName || fallbackTitle,
        subtitle: directPeer
          ? `@${directPeer.handle}${directPeer.statusText ? ` · ${directPeer.statusText}` : ''}`
          : 'Личный чат',
        avatarColor: directPeer?.avatarColor || '#27272A',
        avatarSrc: directPeer?.photoURL || '',
        kind: 'user' as const,
      };
    }
    if (chat.type === 'group') {
      return {
        title: chat.name,
        subtitle: `${formatMembersCount(chat.memberIds.length)}${chat.description ? ` · ${chat.description}` : ''}`,
        avatarColor: '#27272A',
        avatarSrc: chat.avatarUrl || '',
        kind: 'group' as const,
      };
    }
    return {
      title: chat.name,
      subtitle: chat.description || 'Личные заметки',
      avatarColor: '#18181B',
      avatarSrc: '',
      kind: 'notes' as const,
    };
  }, [chat, currentUser.uid, directPeer]);

  const matchingSearchIds = useMemo(() => {
    const q = inChatQuery.trim().toLowerCase();
    if (!q) return [];
    return messages
      .filter(
        (m) =>
          m.text.toLowerCase().includes(q) ||
          m.attachmentName.toLowerCase().includes(q),
      )
      .map((m) => m.id);
  }, [inChatQuery, messages]);

  const handleSelectFile = async (file: File) => {
    setMediaError('');
    try {
      if (file.type.startsWith('image/')) {
        const prepared = await prepareImageForChat(file);
        if (prepared.blob.size > MAX_UPLOAD_BYTES) {
          setMediaError('Фото слишком большое (макс. 3.5 МБ)');
          return;
        }
        const previewUrl = URL.createObjectURL(prepared.blob);
        setPendingAttachment((prev) => {
          if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
          return {
            kind: 'image',
            blob: prepared.blob,
            fileName: file.name,
            mimeType: prepared.mimeType,
            thumbDataUrl: prepared.thumbDataUrl,
            previewUrl,
          };
        });
      } else {
        if (file.size > MAX_UPLOAD_BYTES) {
          setMediaError(`Файл больше 3.5 МБ (${formatFileSize(file.size)})`);
          return;
        }
        if (file.size === 0) {
          setMediaError('Файл пустой');
          return;
        }
        setPendingAttachment((prev) => {
          if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
          return {
            kind: 'file',
            blob: file,
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
          };
        });
      }
      textareaRef.current?.focus();
    } catch {
      setMediaError('Не удалось подготовить файл');
    }
  };

  const startVoiceRecording = async () => {
    if (recording || !chat) return;
    setMediaError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMediaError('Запись голоса не поддерживается в этом браузере');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 28000 })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      recordChunksRef.current = [];
      waveformSamplesRef.current = [];
      recordCancelledRef.current = false;
      recordStartRef.current = Date.now();

      try {
        const ctx = new AudioContext();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        const dataArr = new Uint8Array(analyser.frequencyBinCount);

        recordTimerRef.current = window.setInterval(() => {
          analyser.getByteFrequencyData(dataArr);
          const avg = dataArr.reduce((acc, v) => acc + v, 0) / dataArr.length;
          const level = Math.max(12, Math.min(100, Math.round((avg / 140) * 100)));
          waveformSamplesRef.current.push(level);
          setRecordingBars(waveformSamplesRef.current.slice(-24));
          const elapsed = (Date.now() - recordStartRef.current) / 1000;
          setRecordingSec(elapsed);
          if (elapsed >= 120) {
            stopAndSendVoice();
          }
        }, 120);
      } catch {
        recordTimerRef.current = window.setInterval(() => {
          const level = 25 + Math.floor(Math.random() * 55);
          waveformSamplesRef.current.push(level);
          setRecordingBars(waveformSamplesRef.current.slice(-24));
          setRecordingSec((Date.now() - recordStartRef.current) / 1000);
        }, 150);
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const cancelled = recordCancelledRef.current;
        const durationSec = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        const finalType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(recordChunksRef.current, { type: finalType });
        const rawSamples = [...waveformSamplesRef.current];
        cleanupRecording();

        if (cancelled || blob.size < 100) return;

        const targetBars = 24;
        const waveform: number[] = [];
        if (rawSamples.length === 0) {
          for (let i = 0; i < targetBars; i += 1) waveform.push(35);
        } else {
          for (let i = 0; i < targetBars; i += 1) {
            const idx = Math.min(
              rawSamples.length - 1,
              Math.floor((i / targetBars) * rawSamples.length),
            );
            waveform.push(rawSamples[idx]);
          }
        }

        const ext = finalType.includes('mp4') ? 'm4a' : 'webm';
        setSending(true);
        void onSendAttachment(
          {
            kind: 'voice',
            blob,
            fileName: `voice_${Date.now()}.${ext}`,
            mimeType: finalType,
            durationSec,
            waveform,
          },
          replyTarget,
        )
          .then(() => {
            setReplyTarget(null);
            scrollToBottom();
          })
          .catch((err) => {
            setMediaError(err instanceof Error ? err.message : 'Не удалось отправить голосовое');
          })
          .finally(() => setSending(false));
      };

      recorder.start(250);
      setRecording(true);
    } catch {
      cleanupRecording();
      setMediaError('Нет доступа к микрофону');
    }
  };

  const cancelVoiceRecording = () => {
    if (!recording) return;
    recordCancelledRef.current = true;
    mediaRecorderRef.current?.stop();
  };

  const stopAndSendVoice = () => {
    if (!recording) return;
    recordCancelledRef.current = false;
    mediaRecorderRef.current?.stop();
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!chat || sending) return;
    const text = currentDraft.trim();
    if (!text && !pendingAttachment) return;

    setSending(true);
    setMediaError('');
    try {
      if (editingTarget) {
        const isLatest = messages[messages.length - 1]?.id === editingTarget.id;
        await onEditMessage(editingTarget.id, text, isLatest);
        setEditingTarget(null);
        setCurrentDraft('');
      } else if (pendingAttachment) {
        const att = pendingAttachment;
        const reply = replyTarget;
        setPendingAttachment(null);
        setCurrentDraft('');
        setReplyTarget(null);
        await onSendAttachment(
          {
            kind: att.kind,
            blob: att.blob,
            fileName: att.fileName,
            mimeType: att.mimeType,
            caption: text,
            thumbDataUrl: att.thumbDataUrl,
          },
          reply,
        );
        if (att.previewUrl) URL.revokeObjectURL(att.previewUrl);
        scrollToBottom();
      } else {
        const reply = replyTarget;
        setCurrentDraft('');
        setReplyTarget(null);
        await onSendMessage(text, reply);
        scrollToBottom();
      }
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Ошибка отправки');
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    } else if (e.key === 'Escape') {
      if (editingTarget) {
        setEditingTarget(null);
        setCurrentDraft('');
      } else if (replyTarget) {
        setReplyTarget(null);
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void handleSelectFile(file);
          return;
        }
      }
    }
  };

  const startEdit = (msg: Message) => {
    setReplyTarget(null);
    setEditingTarget(msg);
    setCurrentDraft(msg.text);
    textareaRef.current?.focus();
  };

  const copyMessageText = async (msg: Message) => {
    try {
      await navigator.clipboard.writeText(msg.text || msg.attachmentName);
      setCopiedMsgId(msg.id);
      setTimeout(() => setCopiedMsgId((prev) => (prev === msg.id ? null : prev)), 1500);
    } catch {
      // Clipboard blocked
    }
  };

  if (!chat || !chatHeaderMeta) {
    return (
      <main className="h-full w-full min-h-0 min-w-0 overflow-hidden flex flex-col items-center justify-center bg-white dark:bg-[#0C0C0E] p-8 text-center">
        <div className="max-w-xs">
          <h2 className="text-base font-medium text-neutral-900 dark:text-neutral-100 mb-1">
            Выберите чат
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Откройте переписку слева или найдите собеседника через поиск
          </p>
        </div>
      </main>
    );
  }

  return (
    <main
      className="h-full w-full min-h-0 min-w-0 overflow-hidden flex flex-col bg-white dark:bg-[#0C0C0E] relative"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file) void handleSelectFile(file);
      }}
    >
      {/* Drag & Drop Overlay */}
      {dragOver && (
        <div className="absolute inset-0 z-40 bg-white/90 dark:bg-[#0C0C0E]/90 border-2 border-dashed border-neutral-400 dark:border-neutral-600 m-3 rounded-2xl flex flex-col items-center justify-center pointer-events-none">
          <Upload className="w-7 h-7 text-neutral-800 dark:text-neutral-200 mb-2" />
          <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
            Отпустите файл, чтобы прикрепить
          </p>
        </div>
      )}

      {/* Chat Header */}
      <header className="w-full min-w-0 px-4 sm:px-5 py-3 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0C0C0E] flex items-center justify-between gap-3 shrink-0 min-h-[64px]">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBackMobile}
            aria-label="Назад к чатам"
            className="md:hidden w-9 h-9 inline-flex items-center justify-center rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onOpenChatInfo}
            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
          >
            <UserAvatar
              name={chatHeaderMeta.title}
              src={chatHeaderMeta.avatarSrc}
              color={chatHeaderMeta.avatarColor}
              kind={chatHeaderMeta.kind}
              size="md"
            />
            <div className="min-w-0 flex-1">
              <h1 className="text-sm sm:text-[15px] font-semibold text-neutral-950 dark:text-neutral-50 truncate">
                {chatHeaderMeta.title}
              </h1>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                {chatHeaderMeta.subtitle}
              </p>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {chat.type === 'direct' && directPeer && onStartCall && (
            <>
              <button
                type="button"
                disabled={callBusy}
                onClick={() => onStartCall('audio', directPeer)}
                aria-label="Аудиозвонок"
                title="Аудиозвонок"
                className="w-9 h-9 inline-flex items-center justify-center rounded-xl text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-900 hover:text-neutral-950 dark:hover:text-neutral-100 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Phone className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={callBusy}
                onClick={() => onStartCall('video', directPeer)}
                aria-label="Видеозвонок"
                title="Видеозвонок"
                className="w-9 h-9 inline-flex items-center justify-center rounded-xl text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-900 hover:text-neutral-950 dark:hover:text-neutral-100 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Video className="w-4 h-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setShowInChatSearch((v) => !v);
              setInChatQuery('');
            }}
            aria-label="Поиск в чате"
            title="Поиск в чате"
            className={`w-9 h-9 inline-flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
              showInChatSearch
                ? 'bg-neutral-100 dark:bg-neutral-800 text-neutral-950 dark:text-neutral-50'
                : 'text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-900 hover:text-neutral-950 dark:hover:text-neutral-100'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenChatInfo}
            aria-label={chat.type === 'group' ? 'О группе' : 'Информация'}
            title={chat.type === 'group' ? 'О группе' : 'Информация'}
            className="w-9 h-9 inline-flex items-center justify-center rounded-xl text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-900 hover:text-neutral-950 dark:hover:text-neutral-100 transition-colors cursor-pointer"
          >
            <Info className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* In-Chat Search Bar */}
      {showInChatSearch && (
        <div className="w-full min-w-0 px-4 sm:px-5 py-2.5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#141417] flex items-center gap-2 shrink-0">
          <Search className="w-4 h-4 text-neutral-400 shrink-0" />
          <input
            type="search"
            value={inChatQuery}
            onChange={(e) => setInChatQuery(e.target.value)}
            placeholder="Поиск по сообщениям..."
            autoFocus
            className="flex-1 min-w-0 bg-transparent text-sm text-neutral-950 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none"
          />
          {inChatQuery && (
            <span className="text-xs text-neutral-500 font-mono-tabular shrink-0">
              {matchingSearchIds.length}
            </span>
          )}
          {matchingSearchIds.length > 0 && (
            <button
              type="button"
              onClick={() => jumpToMessage(matchingSearchIds[matchingSearchIds.length - 1])}
              className="px-2.5 py-1 text-xs font-medium rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-white dark:hover:bg-neutral-800 cursor-pointer shrink-0"
            >
              Перейти
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setShowInChatSearch(false);
              setInChatQuery('');
            }}
            aria-label="Закрыть поиск"
            className="p-1.5 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Pinned Message Banner */}
      {chat.pinnedMessageId && chat.pinnedMessageText && (
        <div className="w-full min-w-0 px-4 sm:px-5 py-2 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#141417] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => jumpToMessage(chat.pinnedMessageId)}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer hover:opacity-80"
          >
            <Pin className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                Закреплено
              </div>
              <div className="text-xs text-neutral-900 dark:text-neutral-100 truncate">
                {chat.pinnedMessageText}
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => void onUnpinMessage()}
            aria-label="Открепить"
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 cursor-pointer shrink-0"
          >
            <PinOff className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Messages Area */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 w-full min-h-0 min-w-0 overflow-y-auto overflow-x-hidden px-3 sm:px-6 pt-8 pb-4 space-y-1"
      >
        {loadingMessages ? (
          <div className="space-y-3 py-4">
            <div className="h-12 w-56 rounded-2xl bg-neutral-100 dark:bg-neutral-900 animate-pulse" />
            <div className="h-12 w-64 ml-auto rounded-2xl bg-neutral-200 dark:bg-neutral-800 animate-pulse" />
            <div className="h-12 w-48 rounded-2xl bg-neutral-100 dark:bg-neutral-900 animate-pulse" />
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4">
            <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              Сообщений пока нет
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Напишите сообщение, запишите голосовое или прикрепите файл
            </p>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isOut = msg.senderId === currentUser.uid;
            const prevMsg = idx > 0 ? messages[idx - 1] : null;
            const nextMsg = idx < messages.length - 1 ? messages[idx + 1] : null;

            const showDateDivider =
              !prevMsg || getDateKey(prevMsg.createdAt) !== getDateKey(msg.createdAt);

            const isSameSenderAsPrev =
              prevMsg &&
              !showDateDivider &&
              prevMsg.senderId === msg.senderId &&
              Math.abs(getMillis(msg.createdAt) - getMillis(prevMsg.createdAt)) < 180000;

            const isSameSenderAsNext =
              nextMsg &&
              getDateKey(nextMsg.createdAt) === getDateKey(msg.createdAt) &&
              nextMsg.senderId === msg.senderId &&
              Math.abs(getMillis(nextMsg.createdAt) - getMillis(msg.createdAt)) < 180000;

            const isSearchMatch =
              inChatQuery.trim().length > 0 &&
              (msg.text.toLowerCase().includes(inChatQuery.trim().toLowerCase()) ||
                msg.attachmentName.toLowerCase().includes(inChatQuery.trim().toLowerCase()));

            const activeReactions = REACTION_OPTIONS.filter(
              (opt) => Array.isArray(msg.reactions?.[opt.key]) && (msg.reactions[opt.key]?.length || 0) > 0,
            );

            const isPinned = chat.pinnedMessageId === msg.id;
            const senderProfile = userDirectory[msg.senderId];
            const showGroupAvatar = chat.type === 'group' && !isOut && !isSameSenderAsNext;

            return (
              <div key={msg.id}>
                {showDateDivider && (
                  <div className="flex items-center justify-center my-4">
                    <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 bg-neutral-100 dark:bg-[#141417] px-3 py-1 rounded-lg">
                      {formatDateDivider(msg.createdAt)}
                    </span>
                  </div>
                )}

                <div
                  ref={(el) => {
                    msgRefs.current[msg.id] = el;
                  }}
                  className={`group flex flex-col min-w-0 max-w-full ${isOut ? 'items-end' : 'items-start'} ${
                    isSameSenderAsPrev ? 'mt-0.5' : 'mt-3'
                  } animate-msg-enter`}
                >
                  <div
                    className={`relative flex items-end gap-2 min-w-0 max-w-[88%] sm:max-w-[74%] ${
                      isOut ? 'flex-row-reverse' : 'flex-row'
                    }`}
                  >
                    {chat.type === 'group' && !isOut && (
                      <div className="w-7 shrink-0">
                        {showGroupAvatar && (
                          <UserAvatar
                            name={senderProfile?.displayName || msg.senderName}
                            src={senderProfile?.photoURL}
                            color={senderProfile?.avatarColor || '#3F3F46'}
                            size="xs"
                          />
                        )}
                      </div>
                    )}

                    {/* Message Bubble (Pure Monochrome) */}
                    <div
                      className={`relative min-w-0 max-w-full px-3.5 py-2.5 text-sm leading-relaxed transition-all ${
                        isOut
                          ? 'bg-neutral-950 text-white dark:bg-neutral-100 dark:text-neutral-950'
                          : 'bg-neutral-100 text-neutral-950 dark:bg-[#18181B] dark:text-neutral-100'
                      } ${
                        isOut
                          ? `rounded-2xl ${isSameSenderAsNext ? 'rounded-br-md' : 'rounded-br-xs'}`
                          : `rounded-2xl ${isSameSenderAsNext ? 'rounded-bl-md' : 'rounded-bl-xs'}`
                      } ${
                        highlightedMsgId === msg.id || isSearchMatch
                          ? 'ring-2 ring-neutral-950 dark:ring-white ring-offset-2 dark:ring-offset-[#0C0C0E]'
                          : ''
                      }`}
                      style={{ overflowWrap: 'anywhere' }}
                    >
                      {!isOut && chat.type === 'group' && !isSameSenderAsPrev && (
                        <div className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                          {senderProfile?.displayName || msg.senderName}
                        </div>
                      )}

                      {msg.replyToId && msg.replyToText && (
                        <button
                          type="button"
                          onClick={() => jumpToMessage(msg.replyToId)}
                          className={`w-full text-left mb-2 px-2.5 py-1.5 rounded-xl text-xs cursor-pointer transition-opacity hover:opacity-80 ${
                            isOut
                              ? 'bg-white/12 dark:bg-black/10 text-white dark:text-neutral-950'
                              : 'bg-white/80 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300'
                          }`}
                        >
                          <div className="font-semibold truncate">{msg.replyToSender}</div>
                          <div className="truncate opacity-75">{msg.replyToText}</div>
                        </button>
                      )}

                      {msg.attachmentType === 'image' && (
                        <ImageAttachment
                          chatId={chat.id}
                          message={msg}
                          onOpenLightbox={(src, name) => setLightbox({ src, name })}
                        />
                      )}

                      {msg.attachmentType === 'voice' && (
                        <VoiceMessagePlayer
                          chatId={chat.id}
                          message={msg}
                          isOutgoing={isOut}
                        />
                      )}

                      {msg.attachmentType === 'file' && (
                        <FileAttachment
                          chatId={chat.id}
                          message={msg}
                          isOutgoing={isOut}
                        />
                      )}

                      {msg.text && (
                        <div className="whitespace-pre-wrap">
                          {renderTextWithLinks(msg.text)}
                        </div>
                      )}

                      <div
                        className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] font-mono-tabular ${
                          isOut
                            ? 'text-white/60 dark:text-neutral-950/60'
                            : 'text-neutral-400 dark:text-neutral-500'
                        }`}
                      >
                        {isPinned && <Pin className="w-2.5 h-2.5" />}
                        {msg.edited && <span>ред.</span>}
                        <span>{formatMessageTime(msg.createdAt)}</span>
                      </div>
                    </div>

                    {/* Hover / Focus Action Toolbar */}
                    <div
                      className={`absolute bottom-full mb-1 z-20 ${
                        isOut ? 'right-0' : chat.type === 'group' ? 'left-9' : 'left-0'
                      } flex items-center gap-0.5 px-1 py-0.5 rounded-xl bg-white dark:bg-[#141417] border border-neutral-200 dark:border-neutral-800 shadow-sm transition-opacity ${
                        reactionPickerMsgId === msg.id || confirmDeleteId === msg.id
                          ? 'opacity-100 pointer-events-auto'
                          : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setReactionPickerMsgId((prev) => (prev === msg.id ? null : msg.id))
                        }
                        title="Реакция"
                        aria-label="Реакция"
                        className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                      >
                        <Smile className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingTarget(null);
                          setReplyTarget(msg);
                          textareaRef.current?.focus();
                        }}
                        title="Ответить"
                        aria-label="Ответить"
                        className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                      >
                        <Reply className="w-3.5 h-3.5" />
                      </button>

                      {msg.text && (
                        <button
                          type="button"
                          onClick={() => void copyMessageText(msg)}
                          title="Копировать"
                          aria-label="Копировать"
                          className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                        >
                          {copiedMsgId === msg.id ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          isPinned
                            ? void onUnpinMessage()
                            : void onPinMessage(msg.id, msg.text || msg.attachmentName || 'Вложение')
                        }
                        title={isPinned ? 'Открепить' : 'Закрепить'}
                        aria-label={isPinned ? 'Открепить' : 'Закрепить'}
                        className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                      >
                        {isPinned ? (
                          <PinOff className="w-3.5 h-3.5" />
                        ) : (
                          <Pin className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {isOut && (
                        <>
                          {msg.text && (
                            <button
                              type="button"
                              onClick={() => startEdit(msg)}
                              title="Редактировать"
                              aria-label="Редактировать"
                              className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {confirmDeleteId === msg.id ? (
                            <div className="flex items-center gap-1 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg px-2 py-1">
                              <button
                                type="button"
                                onClick={() => {
                                  const isLatest = idx === messages.length - 1;
                                  const fallbackPrev = idx > 0 ? messages[idx - 1] : null;
                                  void onDeleteMessage(msg.id, isLatest, fallbackPrev, isPinned);
                                  setConfirmDeleteId(null);
                                }}
                                className="text-[11px] font-semibold text-red-600 dark:text-red-400 px-1 cursor-pointer"
                              >
                                Удалить
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-[11px] text-neutral-500 px-1 cursor-pointer"
                              >
                                Нет
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(msg.id)}
                              title="Удалить"
                              aria-label="Удалить"
                              className="p-1.5 rounded-lg text-neutral-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}

                      {reactionPickerMsgId === msg.id && (
                        <div
                          className={`absolute bottom-full mb-1.5 ${
                            isOut ? 'right-0' : 'left-0'
                          } z-20 flex items-center gap-1 px-2 py-1.5 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-lg`}
                        >
                          {REACTION_OPTIONS.map((opt) => (
                            <button
                              key={opt.key}
                              type="button"
                              onClick={() => {
                                void onToggleReaction(msg, opt.key);
                                setReactionPickerMsgId(null);
                              }}
                              title={opt.label}
                              className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-base cursor-pointer"
                            >
                              {opt.emoji}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Active Reactions Row */}
                  {activeReactions.length > 0 && (
                    <div
                      className={`flex flex-wrap items-center gap-1 mt-1 ${
                        chat.type === 'group' && !isOut ? 'pl-9' : 'px-1'
                      }`}
                    >
                      {activeReactions.map((opt) => {
                        const voters = msg.reactions[opt.key] || [];
                        const iVoted = voters.includes(currentUser.uid);
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => void onToggleReaction(msg, opt.key)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs border transition-colors cursor-pointer ${
                              iVoted
                                ? 'border-neutral-950 dark:border-neutral-200 bg-neutral-100 dark:bg-neutral-800 text-neutral-950 dark:text-neutral-50 font-medium'
                                : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141417] text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-900'
                            }`}
                          >
                            <span>{opt.emoji}</span>
                            <span className="font-mono-tabular text-[11px]">{voters.length}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Scroll to Bottom Button */}
      {showScrollBottom && (
        <button
          type="button"
          onClick={scrollToBottom}
          aria-label="Вниз"
          className="absolute bottom-24 right-5 w-10 h-10 rounded-full bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-sm flex items-center justify-center text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-all cursor-pointer z-10"
        >
          <ArrowDown className="w-4 h-4" />
        </button>
      )}

      {/* Composer */}
      <div className="w-full min-w-0 border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0C0C0E] px-3 sm:px-5 py-3 shrink-0">
        {mediaError && (
          <div className="w-full min-w-0 mb-2 px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs text-red-600 dark:text-red-400 flex items-center justify-between gap-2">
            <span className="min-w-0 truncate">{mediaError}</span>
            <button
              type="button"
              onClick={() => setMediaError('')}
              className="p-0.5 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {(replyTarget || editingTarget) && (
          <div className="w-full min-w-0 mb-2.5 px-3 py-2 rounded-xl bg-neutral-100 dark:bg-[#141417] flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                {editingTarget ? 'Редактирование' : `Ответ для ${replyTarget?.senderName}`}
              </div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                {editingTarget
                  ? editingTarget.text
                  : replyTarget?.text || replyTarget?.attachmentName}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (editingTarget) {
                  setEditingTarget(null);
                  setCurrentDraft('');
                } else {
                  setReplyTarget(null);
                }
              }}
              aria-label="Отменить"
              className="p-1 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {pendingAttachment && (
          <div className="w-full min-w-0 mb-2.5 p-2.5 rounded-xl bg-neutral-100 dark:bg-[#141417] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              {pendingAttachment.kind === 'image' && pendingAttachment.previewUrl ? (
                <img
                  src={pendingAttachment.previewUrl}
                  alt={pendingAttachment.fileName}
                  className="w-11 h-11 rounded-lg object-cover shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-lg bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100 truncate">
                  {pendingAttachment.fileName}
                </div>
                <div className="text-[11px] text-neutral-500 font-mono-tabular">
                  {formatFileSize(pendingAttachment.blob.size)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (pendingAttachment.previewUrl) {
                  URL.revokeObjectURL(pendingAttachment.previewUrl);
                }
                setPendingAttachment(null);
              }}
              aria-label="Убрать вложение"
              className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-950 dark:hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void handleSelectFile(file);
          }}
        />

        {recording ? (
          <div className="w-full min-w-0 flex items-center gap-3 px-3 py-1.5 rounded-xl bg-neutral-100 dark:bg-[#141417] border border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center gap-2 shrink-0">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              <span className="text-sm font-medium font-mono-tabular text-neutral-950 dark:text-neutral-100">
                {formatDuration(recordingSec)}
              </span>
            </div>

            <div className="flex-1 min-w-0 flex items-center gap-1 h-7 overflow-hidden">
              {recordingBars.map((val, i) => (
                <div
                  key={i}
                  className="flex-1 max-w-[4px] rounded-full bg-neutral-800 dark:bg-neutral-200 transition-all"
                  style={{ height: `${Math.max(16, val)}%` }}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={cancelVoiceRecording}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 cursor-pointer shrink-0"
            >
              Отмена
            </button>

            <button
              type="button"
              onClick={stopAndSendVoice}
              aria-label="Отправить голосовое"
              className="w-9 h-9 rounded-xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="w-full min-w-0 flex items-end gap-2 relative">
            {!editingTarget && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Прикрепить фото или файл"
                title="Фото или файл"
                className="w-10 h-10 inline-flex items-center justify-center rounded-xl text-neutral-500 hover:text-neutral-950 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer shrink-0"
              >
                <Paperclip className="w-4 h-4" />
              </button>
            )}

            <div className="relative shrink-0" ref={emojiMenuRef}>
              <button
                type="button"
                onClick={() => setShowEmojiInsert((v) => !v)}
                aria-label="Эмодзи"
                className="w-10 h-10 inline-flex items-center justify-center rounded-xl text-neutral-500 hover:text-neutral-950 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer"
              >
                <Smile className="w-4 h-4" />
              </button>

              {showEmojiInsert && (
                <div className="absolute bottom-full left-0 mb-2 p-2 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-lg flex flex-wrap gap-1 w-52 z-30">
                  {QUICK_INSERT_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        setCurrentDraft(`${currentDraft}${em}`);
                        setShowEmojiInsert(false);
                        textareaRef.current?.focus();
                      }}
                      className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-lg cursor-pointer"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <textarea
              ref={textareaRef}
              rows={1}
              value={currentDraft}
              maxLength={MAX_MESSAGE_LENGTH}
              onChange={(e) => setCurrentDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder={pendingAttachment ? 'Подпись...' : 'Сообщение...'}
              aria-label="Текст сообщения"
              className="flex-1 min-w-0 min-h-[40px] max-h-[140px] resize-none px-3.5 py-2.5 text-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#141417] text-neutral-950 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-950 dark:focus:border-neutral-400 transition-colors leading-relaxed"
            />

            {currentDraft.trim() || pendingAttachment || editingTarget ? (
              <button
                type="submit"
                disabled={sending}
                aria-label={editingTarget ? 'Сохранить' : 'Отправить'}
                className="w-10 h-10 inline-flex items-center justify-center rounded-xl bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 disabled:opacity-40 hover:opacity-90 transition-all cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startVoiceRecording()}
                disabled={sending}
                aria-label="Записать голосовое сообщение"
                title="Голосовое сообщение"
                className="w-10 h-10 inline-flex items-center justify-center rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer shrink-0"
              >
                <Mic className="w-4 h-4" />
              </button>
            )}
          </form>
        )}
      </div>

      <ImageLightbox
        src={lightbox.src}
        name={lightbox.name}
        onClose={() => setLightbox({ src: null, name: '' })}
      />
    </main>
  );
}
