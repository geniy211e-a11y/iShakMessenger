import { Download, FileText, Film, Loader2, Music, Pause, Play, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { loadMediaObjectUrl } from '../services/messengerService';
import { Message } from '../types';
import { formatDuration, formatFileSize } from '../utils/media';

/* -------------------- Voice Message Player -------------------- */

interface VoiceMessagePlayerProps {
  chatId: string;
  message: Message;
  isOutgoing: boolean;
}

export function VoiceMessagePlayer({ chatId, message, isOutgoing }: VoiceMessagePlayerProps) {
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentSec, setCurrentSec] = useState(0);
  const [error, setError] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const bars =
    message.attachmentWaveform && message.attachmentWaveform.length > 0
      ? message.attachmentWaveform
      : [24, 42, 65, 38, 78, 55, 86, 48, 72, 34, 60, 82, 44, 68, 50, 30, 58, 74, 40, 26];

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [message.id]);

  const togglePlay = async () => {
    if (playing && audioRef.current) {
      audioRef.current.pause();
      setPlaying(false);
      return;
    }

    if (audioRef.current) {
      try {
        await audioRef.current.play();
        setPlaying(true);
      } catch {
        setError(true);
      }
      return;
    }

    setLoading(true);
    setError(false);
    try {
      const url = await loadMediaObjectUrl(
        chatId,
        message.attachmentId,
        message.attachmentMime || 'audio/webm',
      );
      const audio = new Audio(url);
      audioRef.current = audio;

      audio.addEventListener('timeupdate', () => {
        const dur =
          Number.isFinite(audio.duration) && audio.duration > 0
            ? audio.duration
            : message.attachmentDuration || 1;
        setCurrentSec(audio.currentTime);
        setProgress(Math.min(1, audio.currentTime / dur));
      });

      audio.addEventListener('ended', () => {
        setPlaying(false);
        setProgress(0);
        setCurrentSec(0);
      });

      await audio.play();
      setPlaying(true);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  const handleSeek = (ratio: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const dur =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : message.attachmentDuration || 0;
    if (dur > 0) {
      audio.currentTime = ratio * dur;
      setProgress(ratio);
      setCurrentSec(audio.currentTime);
    }
  };

  return (
    <div className="flex items-center gap-3 w-[220px] sm:w-[250px] max-w-full min-w-0 py-0.5">
      <button
        type="button"
        onClick={() => void togglePlay()}
        aria-label={playing ? 'Пауза' : 'Воспроизвести'}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer ${
          isOutgoing
            ? 'bg-white text-neutral-950 dark:bg-neutral-950 dark:text-white'
            : 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
        }`}
      >
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : playing ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current translate-x-[1px]" />
        )}
      </button>

      <div className="flex-1 min-w-0">
        <div
          className="flex items-center gap-[3px] h-7 cursor-pointer"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            handleSeek(ratio);
          }}
        >
          {bars.map((heightPct, idx) => {
            const barRatio = idx / bars.length;
            const active = barRatio <= progress && progress > 0;
            return (
              <div
                key={idx}
                className={`flex-1 rounded-full transition-colors ${
                  isOutgoing
                    ? active
                      ? 'bg-white dark:bg-neutral-950'
                      : 'bg-white/30 dark:bg-neutral-950/25'
                    : active
                      ? 'bg-neutral-950 dark:bg-white'
                      : 'bg-neutral-300 dark:bg-neutral-700'
                }`}
                style={{ height: `${Math.max(18, Math.min(100, heightPct))}%` }}
              />
            );
          })}
        </div>

        <div
          className={`text-[11px] font-mono-tabular mt-0.5 ${
            isOutgoing
              ? 'text-white/75 dark:text-neutral-950/70'
              : 'text-neutral-500 dark:text-neutral-400'
          }`}
        >
          {error
            ? 'Ошибка аудио'
            : playing || currentSec > 0
              ? `${formatDuration(currentSec)} / ${formatDuration(message.attachmentDuration)}`
              : formatDuration(message.attachmentDuration)}
        </div>
      </div>
    </div>
  );
}

/* -------------------- Image Attachment -------------------- */

interface ImageAttachmentProps {
  chatId: string;
  message: Message;
  onOpenLightbox: (url: string, name: string) => void;
}

export function ImageAttachment({ chatId, message, onOpenLightbox }: ImageAttachmentProps) {
  const [fullUrl, setFullUrl] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const handleOpen = async () => {
    if (fullUrl) {
      onOpenLightbox(fullUrl, message.attachmentName);
      return;
    }
    setLoading(true);
    try {
      const url = await loadMediaObjectUrl(
        chatId,
        message.attachmentId,
        message.attachmentMime || 'image/webp',
      );
      setFullUrl(url);
      onOpenLightbox(url, message.attachmentName);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    if (!message.attachmentId) return;
    void loadMediaObjectUrl(
      chatId,
      message.attachmentId,
      message.attachmentMime || 'image/webp',
    )
      .then((url) => {
        if (active) setFullUrl(url);
      })
      .catch(() => {
        // Fallback to thumb
      });
    return () => {
      active = false;
    };
  }, [chatId, message.attachmentId, message.attachmentMime]);

  const displaySrc = fullUrl || message.attachmentThumb;

  return (
    <button
      type="button"
      onClick={() => void handleOpen()}
      className="relative block overflow-hidden rounded-xl mb-1.5 max-w-full sm:max-w-[320px] bg-black/5 dark:bg-white/5 cursor-pointer"
    >
      {displaySrc ? (
        <img
          src={displaySrc}
          alt={message.attachmentName || 'Фото'}
          className="max-h-72 w-auto object-cover rounded-xl"
        />
      ) : (
        <div className="w-56 h-40 flex items-center justify-center text-xs opacity-70">
          Загрузка фото...
        </div>
      )}
      {loading && (
        <div className="absolute inset-0 bg-black/30 flex items-center justify-center text-white">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      )}
    </button>
  );
}

/* -------------------- File Attachment -------------------- */

interface FileAttachmentProps {
  chatId: string;
  message: Message;
  isOutgoing: boolean;
}

export function FileAttachment({ chatId, message, isOutgoing }: FileAttachmentProps) {
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const url = await loadMediaObjectUrl(
        chatId,
        message.attachmentId,
        message.attachmentMime || 'application/octet-stream',
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = message.attachmentName || 'file';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setDownloading(false);
    }
  };

  const mime = message.attachmentMime || '';
  const Icon = mime.startsWith('video/')
    ? Film
    : mime.startsWith('audio/')
      ? Music
      : FileText;

  return (
    <button
      type="button"
      onClick={() => void handleDownload()}
      className={`w-full min-w-0 max-w-[260px] flex items-center gap-3 p-2.5 rounded-xl text-left transition-colors cursor-pointer mb-1 ${
        isOutgoing
          ? 'bg-white/10 dark:bg-black/10 hover:bg-white/15 dark:hover:bg-black/15'
          : 'bg-neutral-200/60 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700'
      }`}
    >
      <div
        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
          isOutgoing
            ? 'bg-white text-neutral-950 dark:bg-neutral-950 dark:text-white'
            : 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
        }`}
      >
        {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Icon className="w-4 h-4" />}
      </div>

      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium truncate">{message.attachmentName}</div>
        <div
          className={`text-[11px] font-mono-tabular ${
            isOutgoing
              ? 'text-white/70 dark:text-neutral-950/65'
              : 'text-neutral-500 dark:text-neutral-400'
          }`}
        >
          {formatFileSize(message.attachmentSize)}
        </div>
      </div>

      <Download className="w-4 h-4 opacity-70 shrink-0" />
    </button>
  );
}

/* -------------------- Image Lightbox -------------------- */

interface ImageLightboxProps {
  src: string | null;
  name: string;
  onClose: () => void;
}

export function ImageLightbox({ src, name, onClose }: ImageLightboxProps) {
  useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [src, onClose]);

  if (!src) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl flex items-center justify-between text-white mb-3 px-2"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-sm font-medium truncate pr-4">{name || 'Фото'}</span>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href={src}
            download={name || 'image.webp'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Скачать</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть просмотр"
            className="p-2 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <img
        src={src}
        alt={name || 'Фото'}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[82dvh] max-w-full object-contain rounded-xl"
      />
    </div>
  );
}
