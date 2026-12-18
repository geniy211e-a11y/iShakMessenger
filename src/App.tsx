import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthScreen } from './components/AuthScreen';
import { ActiveCallViewModel, CallOverlay } from './components/CallOverlay';
import { ChatListSidebar } from './components/ChatListSidebar';
import { ChatWindow } from './components/ChatWindow';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ChatInfoModal, CreateGroupModal, ProfileModal } from './components/Modals';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import {
  acceptCallSessionDoc,
  createCallPeerConnection,
  createCallSessionDoc,
  sendCallIceCandidate,
  startRingtone,
  subscribeCallCandidates,
  subscribeCallSession,
  updateCallStatus,
} from './services/callService';
import {
  addGroupMember,
  createGroupChat,
  createOrOpenDirectChat,
  deleteMessage,
  editMessage,
  ensureUserAccount,
  fetchPublicUser,
  leaveOrDeleteChat,
  lookupHandle,
  pinMessage,
  renameChat,
  searchUsersGlobally,
  sendAttachmentMessage,
  sendMessage,
  toggleReaction,
  unpinMessage,
  updateUserProfile,
  updateUserTheme,
} from './services/messengerService';
import {
  CallKind,
  CallSession,
  Chat,
  ChatFilter,
  Contact,
  HandleLookup,
  Message,
  PublicUser,
  ReactionKey,
  ThemeMode,
} from './types';
import { getMillis } from './utils/format';
import { formatDuration } from './utils/media';

const THEME_STORAGE_KEY = 'ishak_msgr_theme_v1';

function readInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch {
    // ignore
  }
  return 'light';
}

function MessengerApp() {
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');

  const [chats, setChats] = useState<Chat[]>([]);
  const [loadingChats, setLoadingChats] = useState(true);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);

  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [userDirectory, setUserDirectory] = useState<Record<string, PublicUser>>({});

  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<ChatFilter>('all');

  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [chatInfoOpen, setChatInfoOpen] = useState(false);

  const [incomingCall, setIncomingCall] = useState<CallSession | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCallViewModel | null>(null);
  const activeCallRef = useRef<ActiveCallViewModel | null>(null);
  activeCallRef.current = activeCall;
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const callUnsubsRef = useRef<(() => void)[]>([]);
  const callTimerRef = useRef<number | null>(null);
  const ringTimeoutRef = useRef<number | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const callClosedRef = useRef<boolean>(false);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      if (firebaseUser && firebaseUser.emailVerified) {
        void updateUserTheme(firebaseUser.uid, next);
      }
      return next;
    });
  }, [firebaseUser]);

  const loadAccountProfile = useCallback(async (user: User) => {
    setAuthLoading(true);
    setAuthError('');
    try {
      const { privateData, publicData } = await ensureUserAccount(user, readInitialTheme());
      setCurrentUser(publicData);
      setTheme(privateData.theme);
      setUserDirectory((prev) => ({ ...prev, [publicData.uid]: publicData }));
    } catch (error) {
      const raw = error instanceof Error ? error.message : String(error);
      const lower = raw.toLowerCase();
      if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
        setAuthError(
          'Нет соединения с сервером. Проверьте интернет или VPN и попробуйте снова.',
        );
      } else {
        setAuthError('Не удалось загрузить профиль. Попробуйте ещё раз.');
      }
    } finally {
      setAuthLoading(false);
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setCurrentUser(null);
        setChats([]);
        setMessages([]);
        setContacts([]);
        setActiveChatId(null);
        setMobileChatOpen(false);
        setLoadingChats(false);
        setAuthReady(true);
        return;
      }

      if (!user.emailVerified) {
        setCurrentUser(null);
        setAuthLoading(false);
        setAuthReady(true);
        return;
      }

      await loadAccountProfile(user);
    });
    return unsub;
  }, [loadAccountProfile]);

  const uid = firebaseUser?.uid || null;
  const userReady = Boolean(authReady && uid && firebaseUser?.emailVerified && currentUser);

  useEffect(() => {
    if (!userReady || !uid) return;
    const path = `publicUsers/${uid}`;
    const unsub = onSnapshot(
      doc(db, 'publicUsers', uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as PublicUser;
          setCurrentUser(data);
          setUserDirectory((prev) => ({ ...prev, [data.uid]: data }));
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      },
    );
    return unsub;
  }, [userReady, uid]);

  useEffect(() => {
    if (!userReady || !uid) return;
    const path = `usersPrivate/${uid}/contacts`;
    const q = query(collection(db, 'usersPrivate', uid, 'contacts'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Contact)
          .sort((a, b) => a.displayName.localeCompare(b.displayName, 'ru'));
        setContacts(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );
    return unsub;
  }, [userReady, uid]);

  useEffect(() => {
    if (!userReady || !uid) return;
    setLoadingChats(true);
    const path = 'chats';
    const q = query(
      collection(db, 'chats'),
      where('memberIds', 'array-contains', uid),
      limit(50),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Chat)
          .sort(
            (a, b) =>
              getMillis(b.lastMessageAt || b.updatedAt) -
              getMillis(a.lastMessageAt || a.updatedAt),
          );
        setChats(list);
        setLoadingChats(false);
        setActiveChatId((prev) => {
          if (prev && list.some((c) => c.id === prev)) return prev;
          return list[0]?.id || null;
        });
      },
      (error) => {
        setLoadingChats(false);
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );
    return unsub;
  }, [userReady, uid]);

  useEffect(() => {
    if (!userReady || chats.length === 0) return;
    const neededUids = new Set<string>();
    for (const chat of chats) {
      for (const memberId of chat.memberIds) {
        if (!userDirectory[memberId]) {
          neededUids.add(memberId);
        }
      }
    }
    if (neededUids.size === 0) return;

    let cancelled = false;
    void (async () => {
      const updates: Record<string, PublicUser> = {};
      await Promise.all(
        Array.from(neededUids).map(async (memberUid) => {
          try {
            const prof = await fetchPublicUser(memberUid);
            if (prof) updates[memberUid] = prof;
          } catch {
            // ignore
          }
        }),
      );
      if (!cancelled && Object.keys(updates).length > 0) {
        setUserDirectory((prev) => ({ ...prev, ...updates }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userReady, chats, userDirectory]);

  useEffect(() => {
    if (!userReady || !activeChatId) {
      setMessages([]);
      setLoadingMessages(false);
      return;
    }

    setLoadingMessages(true);
    const path = `chats/${activeChatId}/messages`;
    const q = query(
      collection(db, 'chats', activeChatId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(200),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMessages(snap.docs.map((d) => d.data() as Message));
        setLoadingMessages(false);
      },
      (error) => {
        setLoadingMessages(false);
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );
    return unsub;
  }, [userReady, activeChatId]);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) || null,
    [chats, activeChatId],
  );

  const cleanupCallResources = useCallback(() => {
    callUnsubsRef.current.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore
      }
    });
    callUnsubsRef.current = [];
    if (callTimerRef.current !== null) {
      window.clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }
    if (ringTimeoutRef.current !== null) {
      window.clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // ignore
      }
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    pendingIceRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      cleanupCallResources();
    };
  }, [cleanupCallResources]);

  useEffect(() => {
    if (!userReady || !uid) {
      setIncomingCall(null);
      return;
    }
    const q = query(
      collection(db, 'calls'),
      where('participantIds', 'array-contains', uid),
      limit(10),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const nowMs = Date.now();
        const ringing = snap.docs
          .map((d) => d.data() as CallSession)
          .filter((c) => {
            if (c.calleeId !== uid || c.status !== 'ringing') return false;
            if (activeCallRef.current?.session.id === c.id) return false;
            const createdMs = getMillis(c.createdAt);
            return !createdMs || nowMs - createdMs < 65000;
          })
          .sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
        setIncomingCall(ringing[0] || null);
      },
      () => {
        // Non-fatal if call listener closes
      },
    );
    return unsub;
  }, [userReady, uid]);

  useEffect(() => {
    if (!incomingCall || activeCall) return;
    return startRingtone();
  }, [incomingCall, activeCall]);

  const flushPendingCandidates = useCallback(async (pc: RTCPeerConnection) => {
    const queued = [...pendingIceRef.current];
    pendingIceRef.current = [];
    for (const c of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {
        // ignore stale ICE
      }
    }
  }, []);

  const attachRemoteIce = useCallback(async (pc: RTCPeerConnection, candidate: RTCIceCandidateInit) => {
    if (!pc.remoteDescription) {
      pendingIceRef.current.push(candidate);
      return;
    }
    try {
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {
      // ignore stale ICE
    }
  }, []);

  const finishCallSession = useCallback(
    async (newStatus: 'ended' | 'declined' | 'missed', logCallInChat: boolean) => {
      if (callClosedRef.current) return;
      callClosedRef.current = true;
      const snapshot = activeCallRef.current;
      cleanupCallResources();
      setActiveCall(null);

      if (!snapshot) return;
      await updateCallStatus(snapshot.session.id, newStatus);

      if (logCallInChat && currentUser && snapshot.role === 'caller') {
        const prefix = snapshot.session.kind === 'video' ? 'Видеозвонок' : 'Аудиозвонок';
        const label =
          newStatus === 'missed'
            ? `Пропущенный ${prefix.toLowerCase()}`
            : newStatus === 'declined'
              ? `Отклонённый ${prefix.toLowerCase()}`
              : snapshot.elapsedSec > 0
                ? `${prefix} · ${formatDuration(snapshot.elapsedSec)}`
                : `${prefix} завершён`;
        try {
          await sendMessage(snapshot.session.chatId, currentUser, label);
        } catch {
          // ignore if chat was deleted
        }
      }
    },
    [cleanupCallResources, currentUser],
  );

  const handleStartCall = useCallback(
    async (kind: CallKind, peer: PublicUser) => {
      if (!currentUser || !activeChat || activeCallRef.current || incomingCall) return;
      callClosedRef.current = false;

      let localStream: MediaStream;
      try {
        localStream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: kind === 'video',
        });
      } catch {
        const placeholder: CallSession = {
          id: 'err',
          chatId: activeChat.id,
          callerId: currentUser.uid,
          callerName: currentUser.displayName,
          callerPhotoURL: currentUser.photoURL,
          callerColor: currentUser.avatarColor,
          calleeId: peer.uid,
          calleeName: peer.displayName,
          calleePhotoURL: peer.photoURL,
          calleeColor: peer.avatarColor,
          participantIds: [currentUser.uid, peer.uid],
          kind,
          status: 'ended',
          offer: '',
          answer: '',
        };
        setActiveCall({
          session: placeholder,
          role: 'caller',
          localStream: null,
          remoteStream: null,
          micMuted: false,
          cameraOff: kind !== 'video',
          elapsedSec: 0,
          minimized: false,
          error:
            kind === 'video'
              ? 'Нет доступа к камере или микрофону'
              : 'Нет доступа к микрофону',
        });
        window.setTimeout(() => {
          setActiveCall((prev) => (prev?.session.id === 'err' ? null : prev));
        }, 2500);
        return;
      }

      localStreamRef.current = localStream;
      const pc = createCallPeerConnection();
      pcRef.current = pc;
      const remoteStream = new MediaStream();

      localStream.getTracks().forEach((track) => {
        pc.addTrack(track, localStream);
      });

      pc.ontrack = (event) => {
        event.streams[0]?.getTracks().forEach((t) => {
          if (!remoteStream.getTracks().some((existing) => existing.id === t.id)) {
            remoteStream.addTrack(t);
          }
        });
        if (!event.streams[0] && event.track) {
          if (!remoteStream.getTracks().some((existing) => existing.id === event.track.id)) {
            remoteStream.addTrack(event.track);
          }
        }
        const snapshot = new MediaStream(remoteStream.getTracks());
        setActiveCall((prev) => (prev ? { ...prev, remoteStream: snapshot } : prev));
      };

      const bufferedLocalIce: RTCIceCandidate[] = [];
      let createdCallId = '';

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        if (createdCallId) {
          void sendCallIceCandidate(createdCallId, 'caller', currentUser.uid, event.candidate);
        } else {
          bufferedLocalIce.push(event.candidate);
        }
      };

      const tempSession: CallSession = {
        id: 'pending',
        chatId: activeChat.id,
        callerId: currentUser.uid,
        callerName: currentUser.displayName,
        callerPhotoURL: currentUser.photoURL,
        callerColor: currentUser.avatarColor,
        calleeId: peer.uid,
        calleeName: peer.displayName,
        calleePhotoURL: peer.photoURL,
        calleeColor: peer.avatarColor,
        participantIds: [currentUser.uid, peer.uid],
        kind,
        status: 'ringing',
        offer: '',
        answer: '',
      };

      setActiveCall({
        session: tempSession,
        role: 'caller',
        localStream,
        remoteStream: null,
        micMuted: false,
        cameraOff: kind !== 'video',
        elapsedSec: 0,
        minimized: false,
        error: '',
      });

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        createdCallId = await createCallSessionDoc({
          chatId: activeChat.id,
          caller: currentUser,
          callee: peer,
          kind,
          offer,
        });

        setActiveCall((prev) =>
          prev ? { ...prev, session: { ...prev.session, id: createdCallId } } : prev,
        );

        for (const cand of bufferedLocalIce) {
          void sendCallIceCandidate(createdCallId, 'caller', currentUser.uid, cand);
        }

        const unsubDoc = subscribeCallSession(createdCallId, (updated) => {
          if (!updated) {
            void finishCallSession('ended', false);
            return;
          }
          setActiveCall((prev) => (prev ? { ...prev, session: updated } : prev));

          if (updated.answer && !pc.currentRemoteDescription) {
            try {
              const desc = JSON.parse(updated.answer) as RTCSessionDescriptionInit;
              void pc.setRemoteDescription(new RTCSessionDescription(desc)).then(() => {
                void flushPendingCandidates(pc);
              });
            } catch {
              // ignore malformed SDP
            }
          }

          if (updated.status === 'active') {
            if (ringTimeoutRef.current !== null) {
              window.clearTimeout(ringTimeoutRef.current);
              ringTimeoutRef.current = null;
            }
            if (callTimerRef.current === null) {
              callTimerRef.current = window.setInterval(() => {
                setActiveCall((prev) =>
                  prev ? { ...prev, elapsedSec: prev.elapsedSec + 1 } : prev,
                );
              }, 1000);
            }
          }

          if (
            updated.status === 'declined' ||
            updated.status === 'ended' ||
            updated.status === 'missed'
          ) {
            void finishCallSession(updated.status, updated.status === 'declined');
          }
        });

        const unsubIce = subscribeCallCandidates(createdCallId, 'callee', (cand) => {
          void attachRemoteIce(pc, cand);
        });

        callUnsubsRef.current.push(unsubDoc, unsubIce);

        ringTimeoutRef.current = window.setTimeout(() => {
          if (activeCallRef.current?.session.status === 'ringing') {
            void finishCallSession('missed', true);
          }
        }, 45000);
      } catch {
        cleanupCallResources();
        setActiveCall(null);
      }
    },
    [
      activeChat,
      attachRemoteIce,
      cleanupCallResources,
      currentUser,
      finishCallSession,
      flushPendingCandidates,
      incomingCall,
    ],
  );

  const handleAcceptIncoming = useCallback(
    async (call: CallSession) => {
      if (!currentUser || activeCallRef.current) return;
      callClosedRef.current = false;
      setIncomingCall(null);

      let localStream: MediaStream;
      try {
        localStream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: call.kind === 'video',
        });
      } catch {
        await updateCallStatus(call.id, 'declined');
        return;
      }

      localStreamRef.current = localStream;
      const pc = createCallPeerConnection();
      pcRef.current = pc;
      const remoteStream = new MediaStream();

      localStream.getTracks().forEach((track) => {
        pc.addTrack(track, localStream);
      });

      pc.ontrack = (event) => {
        event.streams[0]?.getTracks().forEach((t) => {
          if (!remoteStream.getTracks().some((existing) => existing.id === t.id)) {
            remoteStream.addTrack(t);
          }
        });
        if (!event.streams[0] && event.track) {
          if (!remoteStream.getTracks().some((existing) => existing.id === event.track.id)) {
            remoteStream.addTrack(event.track);
          }
        }
        const snapshot = new MediaStream(remoteStream.getTracks());
        setActiveCall((prev) => (prev ? { ...prev, remoteStream: snapshot } : prev));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void sendCallIceCandidate(call.id, 'callee', currentUser.uid, event.candidate);
        }
      };

      setActiveCall({
        session: { ...call, status: 'active' },
        role: 'callee',
        localStream,
        remoteStream: null,
        micMuted: false,
        cameraOff: call.kind !== 'video',
        elapsedSec: 0,
        minimized: false,
        error: '',
      });

      try {
        const offerDesc = JSON.parse(call.offer) as RTCSessionDescriptionInit;
        await pc.setRemoteDescription(new RTCSessionDescription(offerDesc));

        const unsubIce = subscribeCallCandidates(call.id, 'caller', (cand) => {
          void attachRemoteIce(pc, cand);
        });

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await acceptCallSessionDoc(call.id, answer);

        callTimerRef.current = window.setInterval(() => {
          setActiveCall((prev) => (prev ? { ...prev, elapsedSec: prev.elapsedSec + 1 } : prev));
        }, 1000);

        const unsubDoc = subscribeCallSession(call.id, (updated) => {
          if (!updated || updated.status === 'ended' || updated.status === 'missed') {
            void finishCallSession('ended', false);
          } else {
            setActiveCall((prev) => (prev ? { ...prev, session: updated } : prev));
          }
        });

        callUnsubsRef.current.push(unsubDoc, unsubIce);
      } catch {
        void finishCallSession('ended', false);
      }
    },
    [attachRemoteIce, currentUser, finishCallSession],
  );

  const handleDeclineIncoming = useCallback(async (call: CallSession) => {
    setIncomingCall(null);
    await updateCallStatus(call.id, 'declined');
  }, []);

  const handleEndActiveCall = useCallback(async () => {
    const current = activeCallRef.current;
    if (!current) return;
    if (current.session.id === 'err') {
      setActiveCall(null);
      return;
    }
    const status =
      current.session.status === 'ringing' && current.role === 'caller' ? 'missed' : 'ended';
    await finishCallSession(status, true);
  }, [finishCallSession]);

  const handleToggleMic = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    setActiveCall((prev) => {
      if (!prev) return prev;
      const nextMuted = !prev.micMuted;
      stream.getAudioTracks().forEach((t) => {
        t.enabled = !nextMuted;
      });
      return { ...prev, micMuted: nextMuted };
    });
  }, []);

  const handleToggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    setActiveCall((prev) => {
      if (!prev) return prev;
      const nextOff = !prev.cameraOff;
      stream.getVideoTracks().forEach((t) => {
        t.enabled = !nextOff;
      });
      return { ...prev, cameraOff: nextOff };
    });
  }, []);

  const mapAuthError = (error: unknown, fallback: string): string => {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password') || msg.includes('auth/user-not-found')) {
      return 'Неверный email или пароль';
    }
    if (msg.includes('auth/email-already-in-use')) {
      return 'Аккаунт с этим email уже зарегистрирован';
    }
    if (msg.includes('auth/weak-password')) {
      return 'Пароль должен содержать минимум 6 символов';
    }
    if (msg.includes('auth/invalid-email')) {
      return 'Введите корректный email';
    }
    if (msg.includes('auth/too-many-requests')) {
      return 'Слишком много попыток. Попробуйте позже';
    }
    if (msg.includes('auth/operation-not-allowed')) {
      return 'Вход по email и паролю нужно включить в настройках авторизации Firebase';
    }
    if (msg.includes('auth/popup-blocked')) {
      return 'Разрешите всплывающие окна в браузере';
    }
    return fallback;
  };

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setAuthNotice('');
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(mapAuthError(error, 'Не удалось войти через Google'));
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    setAuthError('');
    setAuthNotice('');
    setAuthLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (error) {
      setAuthError(mapAuthError(error, 'Не удалось войти'));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleEmailSignUp = async (displayName: string, email: string, password: string) => {
    setAuthError('');
    setAuthNotice('');
    setAuthLoading(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (displayName.trim()) {
        await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 60) });
      }
      await sendEmailVerification(cred.user);
      setAuthNotice('Письмо для подтверждения отправлено на вашу почту.');
    } catch (error) {
      setAuthError(mapAuthError(error, 'Не удалось создать аккаунт'));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResetPassword = async (email: string) => {
    setAuthError('');
    setAuthNotice('');
    setAuthLoading(true);
    try {
      await sendPasswordResetEmail(auth, email);
      setAuthNotice(`Письмо для сброса пароля отправлено на ${email}`);
    } catch (error) {
      setAuthError(mapAuthError(error, 'Не удалось отправить письмо для сброса'));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCheckVerification = async () => {
    if (!auth.currentUser) return;
    setAuthError('');
    setAuthNotice('');
    setAuthLoading(true);
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      const updatedUser = auth.currentUser;
      setFirebaseUser(updatedUser);
      if (updatedUser.emailVerified) {
        await loadAccountProfile(updatedUser);
      } else {
        setAuthError('Email ещё не подтверждён. Откройте письмо и перейдите по ссылке.');
      }
    } catch (error) {
      setAuthError(mapAuthError(error, 'Не удалось проверить статус подтверждения'));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    setAuthError('');
    setAuthNotice('');
    setAuthLoading(true);
    try {
      await sendEmailVerification(auth.currentUser);
      setAuthNotice('Письмо отправлено повторно. Проверьте «Входящие» и «Спам».');
    } catch (error) {
      setAuthError(mapAuthError(error, 'Не удалось отправить письмо'));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    setAuthError('');
    setAuthNotice('');
    await signOut(auth);
  };

  if (!authReady || (firebaseUser && firebaseUser.emailVerified && !currentUser && authLoading)) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-white dark:bg-[#0C0C0E] text-neutral-500 dark:text-neutral-400 text-sm">
        Загрузка...
      </div>
    );
  }

  if (!firebaseUser || !firebaseUser.emailVerified || !currentUser) {
    return (
      <AuthScreen
        onGoogleSignIn={handleGoogleSignIn}
        onEmailSignIn={handleEmailSignIn}
        onEmailSignUp={handleEmailSignUp}
        onResetPassword={handleResetPassword}
        pendingVerificationEmail={
          firebaseUser && !firebaseUser.emailVerified ? firebaseUser.email || '' : null
        }
        pendingRetryEmail={
          firebaseUser && firebaseUser.emailVerified && !currentUser
            ? firebaseUser.email || ''
            : null
        }
        onRetryProfileLoad={
          firebaseUser ? () => loadAccountProfile(firebaseUser) : undefined
        }
        onCheckVerification={handleCheckVerification}
        onResendVerification={handleResendVerification}
        onCancelVerification={handleLogout}
        loading={authLoading}
        error={authError}
        notice={authNotice}
        onClearAlerts={() => {
          setAuthError('');
          setAuthNotice('');
        }}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />
    );
  }

  return (
    <div className="h-dvh w-full overflow-hidden bg-white dark:bg-[#0C0C0E] text-neutral-950 dark:text-neutral-100 grid grid-cols-1 md:grid-cols-[290px_minmax(0,1fr)] lg:grid-cols-[330px_minmax(0,1fr)]">
      <div className={`h-full min-h-0 min-w-0 overflow-hidden ${mobileChatOpen ? 'hidden md:block' : 'block'}`}>
        <ChatListSidebar
          currentUser={currentUser}
          chats={chats}
          activeChatId={activeChatId}
          userDirectory={userDirectory}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          filter={filter}
          onFilterChange={setFilter}
          onSelectChat={(id) => {
            setActiveChatId(id);
            setMobileChatOpen(true);
          }}
          onSearchUsers={(q) => searchUsersGlobally(q, currentUser.uid)}
          onSelectGlobalUser={async (target: HandleLookup) => {
            setUserDirectory((prev) => ({
              ...prev,
              [target.uid]: prev[target.uid] || {
                uid: target.uid,
                displayName: target.displayName,
                handle: target.handle,
                bio: '',
                statusText: '',
                avatarColor: target.avatarColor,
                photoURL: target.photoURL || '',
                createdAt: target.updatedAt,
                updatedAt: target.updatedAt,
              },
            }));
            const id = await createOrOpenDirectChat(currentUser, target);
            setActiveChatId(id);
            setMobileChatOpen(true);
          }}
          onOpenCreateGroup={() => setCreateGroupOpen(true)}
          onOpenProfile={() => setProfileOpen(true)}
          onLogout={handleLogout}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          loadingChats={loadingChats}
        />
      </div>

      <div className={`h-full min-h-0 min-w-0 overflow-hidden ${mobileChatOpen ? 'block' : 'hidden md:block'}`}>
        <ChatWindow
          chat={activeChat}
          messages={messages}
          loadingMessages={loadingMessages}
          currentUser={currentUser}
          userDirectory={userDirectory}
          onBackMobile={() => setMobileChatOpen(false)}
          onOpenChatInfo={() => setChatInfoOpen(true)}
          onSendMessage={async (text, replyTo) => {
            if (!activeChat) return;
            await sendMessage(activeChat.id, currentUser, text, replyTo);
          }}
          onSendAttachment={async (params, replyTo) => {
            if (!activeChat) return;
            await sendAttachmentMessage(activeChat.id, currentUser, params, replyTo);
          }}
          onEditMessage={async (msgId, text, isLatest) => {
            if (!activeChat) return;
            await editMessage(activeChat.id, msgId, text, isLatest, currentUser);
          }}
          onDeleteMessage={async (msgId, isLatest, prevMsg, isPinned) => {
            if (!activeChat) return;
            await deleteMessage(activeChat.id, msgId, isLatest, prevMsg, isPinned);
          }}
          onToggleReaction={async (msg, key: ReactionKey) => {
            if (!activeChat) return;
            await toggleReaction(activeChat.id, msg, key, currentUser.uid);
          }}
          onPinMessage={async (msgId, text) => {
            if (!activeChat) return;
            await pinMessage(activeChat.id, msgId, text);
          }}
          onUnpinMessage={async () => {
            if (!activeChat) return;
            await unpinMessage(activeChat.id);
          }}
          onStartCall={(kind, peer) => void handleStartCall(kind, peer)}
          callBusy={Boolean(activeCall || incomingCall)}
        />
      </div>

      <CreateGroupModal
        open={createGroupOpen}
        onClose={() => setCreateGroupOpen(false)}
        contacts={contacts}
        onSearchUsers={(q) => searchUsersGlobally(q, currentUser.uid)}
        onCreateGroup={async (name, desc, memberIds, avatarUrl) => {
          const id = await createGroupChat(currentUser, name, desc, memberIds, avatarUrl);
          setActiveChatId(id);
          setMobileChatOpen(true);
        }}
      />

      <ProfileModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        currentUser={currentUser}
        email={firebaseUser.email || ''}
        onSaveProfile={(updates) =>
          updateUserProfile(currentUser.uid, currentUser.handle, updates)
        }
        onLogout={handleLogout}
      />

      <ChatInfoModal
        open={chatInfoOpen}
        onClose={() => setChatInfoOpen(false)}
        chat={activeChat}
        currentUser={currentUser}
        userDirectory={userDirectory}
        onLookupHandle={lookupHandle}
        onRenameChat={renameChat}
        onAddMember={addGroupMember}
        onLeaveOrDelete={async (chatToClose) => {
          await leaveOrDeleteChat(chatToClose, currentUser.uid);
          if (activeChatId === chatToClose.id) {
            setActiveChatId(null);
            setMobileChatOpen(false);
          }
        }}
      />

      <CallOverlay
        incomingCall={incomingCall}
        activeCall={activeCall}
        onAcceptIncoming={handleAcceptIncoming}
        onDeclineIncoming={handleDeclineIncoming}
        onEndActiveCall={handleEndActiveCall}
        onToggleMic={handleToggleMic}
        onToggleCamera={handleToggleCamera}
        onToggleMinimize={() =>
          setActiveCall((prev) => (prev ? { ...prev, minimized: !prev.minimized } : prev))
        }
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MessengerApp />
    </ErrorBoundary>
  );
}
