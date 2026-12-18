import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { CallKind, CallSession, CallStatus, PublicUser } from '../types';
import { createClientId } from './messengerService';

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

export function createCallPeerConnection(): RTCPeerConnection {
  return new RTCPeerConnection(ICE_SERVERS);
}

export async function createCallSessionDoc(params: {
  chatId: string;
  caller: PublicUser;
  callee: PublicUser;
  kind: CallKind;
  offer: RTCSessionDescriptionInit;
}): Promise<string> {
  const callId = createClientId('call');
  const path = `calls/${callId}`;
  try {
    await setDoc(doc(db, 'calls', callId), {
      id: callId,
      chatId: params.chatId,
      callerId: params.caller.uid,
      callerName: params.caller.displayName.slice(0, 60),
      callerPhotoURL: (params.caller.photoURL || '').slice(0, 65536),
      callerColor: params.caller.avatarColor || '#27272A',
      calleeId: params.callee.uid,
      calleeName: params.callee.displayName.slice(0, 60),
      calleePhotoURL: (params.callee.photoURL || '').slice(0, 65536),
      calleeColor: params.callee.avatarColor || '#27272A',
      participantIds: [params.caller.uid, params.callee.uid],
      kind: params.kind,
      status: 'ringing',
      offer: JSON.stringify(params.offer),
      answer: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } satisfies CallSession);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return callId;
}

export async function acceptCallSessionDoc(
  callId: string,
  answer: RTCSessionDescriptionInit,
): Promise<void> {
  const path = `calls/${callId}`;
  try {
    await updateDoc(doc(db, 'calls', callId), {
      answer: JSON.stringify(answer),
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCallStatus(callId: string, status: CallStatus): Promise<void> {
  const path = `calls/${callId}`;
  try {
    await updateDoc(doc(db, 'calls', callId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Call doc might already be ended or deleted
  }
}

export async function sendCallIceCandidate(
  callId: string,
  role: 'caller' | 'callee',
  senderId: string,
  candidate: RTCIceCandidate,
): Promise<void> {
  const subcol = role === 'caller' ? 'callerCandidates' : 'calleeCandidates';
  try {
    await addDoc(collection(db, 'calls', callId, subcol), {
      senderId,
      candidate: JSON.stringify(candidate.toJSON()),
    });
  } catch {
    // Ignore transient candidate failures when call is closing
  }
}

export function subscribeCallSession(
  callId: string,
  onChange: (session: CallSession | null) => void,
): Unsubscribe {
  return onSnapshot(doc(db, 'calls', callId), (snap) => {
    if (!snap.exists()) {
      onChange(null);
      return;
    }
    onChange(snap.data() as CallSession);
  });
}

export function subscribeCallCandidates(
  callId: string,
  remoteRole: 'caller' | 'callee',
  onCandidate: (candidate: RTCIceCandidateInit) => void,
): Unsubscribe {
  const subcol = remoteRole === 'caller' ? 'callerCandidates' : 'calleeCandidates';
  const seen = new Set<string>();
  return onSnapshot(collection(db, 'calls', callId, subcol), (snap) => {
    snap.docChanges().forEach((change) => {
      if (change.type !== 'added' || seen.has(change.doc.id)) return;
      seen.add(change.doc.id);
      const raw = change.doc.data().candidate;
      if (typeof raw === 'string') {
        try {
          onCandidate(JSON.parse(raw) as RTCIceCandidateInit);
        } catch {
          // ignore malformed candidate
        }
      }
    });
  });
}

export function startRingtone(): () => void {
  let stopped = false;
  let timerId: number | null = null;
  let ctx: AudioContext | null = null;

  const playChime = () => {
    if (stopped) return;
    try {
      if (!ctx) {
        ctx = new AudioContext();
      }
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const playTone = (freq: number, start: number, dur: number) => {
        if (!ctx) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.06, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.02);
      };
      playTone(523.25, now, 0.22);
      playTone(659.25, now + 0.24, 0.28);
    } catch {
      // AudioContext blocked before gesture
    }
  };

  playChime();
  timerId = window.setInterval(playChime, 2400);

  return () => {
    stopped = true;
    if (timerId !== null) window.clearInterval(timerId);
    if (ctx) {
      void ctx.close().catch(() => {});
      ctx = null;
    }
  };
}
