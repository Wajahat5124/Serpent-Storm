import { signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import {
  PUBLIC_ROOM_ID,
  sanitizePlayerName,
  sanitizeRoomCode,
  type MatchStats,
} from '../game/constants';
import type { DailyQuestState } from '../game/quests';

export interface UserProfileData {
  uid: string;
  displayName: string;
  selectedSkin: number;
  bestLength: number;
  bestKills: number;
  totalKills: number;
  gamesPlayed: number;
  completedQuests: number;
  dailyQuestDate?: string;
  dailyQuestSurviveShrinks?: number;
  dailyQuestEvolvedWyvern?: boolean;
  dailyQuestBestMatchKills?: number;
}

export interface HallOfFameEntry {
  uid: string;
  playerName: string;
  skinIndex: number;
  bestLength: number;
  kills: number;
  survivalSeconds: number;
  completedQuests: number;
}

export interface SyncedRoomPlayer {
  uid: string;
  name: string;
  skinIndex: number;
  length: number;
  kills: number;
  alive: boolean;
}

function clampInt(val: number, min: number, max: number): number {
  const n = Math.floor(Number.isFinite(val) ? val : min);
  return Math.max(min, Math.min(max, n));
}

function clampNum(val: number, min: number, max: number): number {
  const n = Number.isFinite(val) ? val : 0;
  return Math.max(min, Math.min(max, n));
}

function formatFirestoreRoomId(roomId: string): string {
  if (roomId === PUBLIC_ROOM_ID) return 'public-arena';
  const clean = sanitizeRoomCode(roomId);
  return clean.length >= 4 ? clean.slice(0, 32) : 'public-arena';
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function loadOrCreateUserProfile(
  user: User,
  fallbackName: string,
  fallbackSkin: number
): Promise<UserProfileData> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: user.uid,
        displayName: sanitizePlayerName(String(data.displayName || fallbackName)),
        selectedSkin: clampInt(Number(data.selectedSkin ?? fallbackSkin), 0, 7),
        bestLength: clampInt(Number(data.bestLength ?? 0), 0, 1000000),
        bestKills: clampInt(Number(data.bestKills ?? 0), 0, 10000),
        totalKills: clampInt(Number(data.totalKills ?? 0), 0, 1000000),
        gamesPlayed: clampInt(Number(data.gamesPlayed ?? 0), 0, 1000000),
        completedQuests: clampInt(Number(data.completedQuests ?? 0), 0, 100000),
        dailyQuestDate: typeof data.dailyQuestDate === 'string' ? data.dailyQuestDate : undefined,
        dailyQuestSurviveShrinks: clampInt(Number(data.dailyQuestSurviveShrinks ?? 0), 0, 2),
        dailyQuestEvolvedWyvern: Boolean(data.dailyQuestEvolvedWyvern),
        dailyQuestBestMatchKills: clampInt(Number(data.dailyQuestBestMatchKills ?? 0), 0, 3),
      };
    }

    const cleanName = sanitizePlayerName(fallbackName || user.displayName || 'NeonPlayer');
    const cleanSkin = clampInt(fallbackSkin, 0, 7);
    await setDoc(ref, {
      uid: user.uid,
      displayName: cleanName,
      selectedSkin: cleanSkin,
      bestLength: 0,
      bestKills: 0,
      totalKills: 0,
      gamesPlayed: 0,
      completedQuests: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      uid: user.uid,
      displayName: cleanName,
      selectedSkin: cleanSkin,
      bestLength: 0,
      bestKills: 0,
      totalKills: 0,
      gamesPlayed: 0,
      completedQuests: 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveUserDailyQuests(user: User, quests: DailyQuestState): Promise<void> {
  if (!user.emailVerified) return;
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(quests.dateKey) ? quests.dateKey : '2026-01-01';
  const safeShrinks = clampInt(quests.surviveShrinks, 0, 2);
  const safeWyvern = Boolean(quests.evolvedWyvern);
  const safeKills = clampInt(quests.bestMatchKills, 0, 3);
  const safeCompleted = clampInt(quests.totalCompletedQuests, 0, 100000);

  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const prevCompleted = clampInt(Number(snap.data().completedQuests ?? 0), 0, 100000);
      const nextCompleted = Math.max(prevCompleted, safeCompleted);
      await updateDoc(userRef, {
        completedQuests: nextCompleted,
        dailyQuestDate: safeDate,
        dailyQuestSurviveShrinks: safeShrinks,
        dailyQuestEvolvedWyvern: safeWyvern,
        dailyQuestBestMatchKills: safeKills,
        updatedAt: serverTimestamp(),
      });

      const lbRef = doc(db, 'leaderboard', user.uid);
      const lbSnap = await getDoc(lbRef);
      if (lbSnap.exists()) {
        const prevLbCompleted = clampInt(Number(lbSnap.data().completedQuests ?? 0), 0, 100000);
        if (nextCompleted > prevLbCompleted) {
          await updateDoc(lbRef, {
            completedQuests: nextCompleted,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function saveUserPreferences(
  user: User,
  displayName: string,
  selectedSkin: number
): Promise<void> {
  if (!user.emailVerified) return;
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const cleanName = sanitizePlayerName(displayName);
    const cleanSkin = clampInt(selectedSkin, 0, 7);
    if (snap.exists()) {
      await updateDoc(ref, {
        displayName: cleanName,
        selectedSkin: cleanSkin,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: user.uid,
        displayName: cleanName,
        selectedSkin: cleanSkin,
        bestLength: 0,
        bestKills: 0,
        totalKills: 0,
        gamesPlayed: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordMatchResult(
  user: User,
  stats: MatchStats,
  playerName: string,
  skinIndex: number,
  completedQuestsCount: number = 0
): Promise<{ profile: UserProfileData; isNewBest: boolean }> {
  const cleanName = sanitizePlayerName(playerName);
  const cleanSkin = clampInt(skinIndex, 0, 7);
  const finalLength = clampInt(stats.finalLength, 10, 1000000);
  const kills = clampInt(stats.kills, 0, 10000);
  const survivalSeconds = clampInt(stats.survivalSeconds, 0, 86400);
  const safeQuests = clampInt(completedQuestsCount, 0, 100000);

  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  let isNewBest = false;
  let updatedProfile: UserProfileData;
  let nextCompletedQuests = safeQuests;

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const existing = snap.data();
      const prevBestLength = clampInt(Number(existing.bestLength ?? 0), 0, 1000000);
      const prevBestKills = clampInt(Number(existing.bestKills ?? 0), 0, 10000);
      const prevTotalKills = clampInt(Number(existing.totalKills ?? 0), 0, 1000000);
      const prevGamesPlayed = clampInt(Number(existing.gamesPlayed ?? 0), 0, 1000000);
      const prevCompletedQuests = clampInt(Number(existing.completedQuests ?? 0), 0, 100000);

      isNewBest = finalLength > prevBestLength;
      const nextBestLength = Math.max(prevBestLength, finalLength);
      const nextBestKills = Math.max(prevBestKills, kills);
      const nextTotalKills = clampInt(prevTotalKills + kills, 0, 1000000);
      const nextGamesPlayed = clampInt(prevGamesPlayed + 1, 0, 1000000);
      nextCompletedQuests = Math.max(prevCompletedQuests, safeQuests);

      await updateDoc(userRef, {
        displayName: cleanName,
        selectedSkin: cleanSkin,
        bestLength: nextBestLength,
        bestKills: nextBestKills,
        totalKills: nextTotalKills,
        gamesPlayed: nextGamesPlayed,
        completedQuests: nextCompletedQuests,
        updatedAt: serverTimestamp(),
      });

      updatedProfile = {
        uid: user.uid,
        displayName: cleanName,
        selectedSkin: cleanSkin,
        bestLength: nextBestLength,
        bestKills: nextBestKills,
        totalKills: nextTotalKills,
        gamesPlayed: nextGamesPlayed,
        completedQuests: nextCompletedQuests,
        dailyQuestDate: typeof existing.dailyQuestDate === 'string' ? existing.dailyQuestDate : undefined,
        dailyQuestSurviveShrinks: clampInt(Number(existing.dailyQuestSurviveShrinks ?? 0), 0, 2),
        dailyQuestEvolvedWyvern: Boolean(existing.dailyQuestEvolvedWyvern),
        dailyQuestBestMatchKills: clampInt(Number(existing.dailyQuestBestMatchKills ?? 0), 0, 3),
      };
    } else {
      isNewBest = true;
      await setDoc(userRef, {
        uid: user.uid,
        displayName: cleanName,
        selectedSkin: cleanSkin,
        bestLength: finalLength,
        bestKills: kills,
        totalKills: kills,
        gamesPlayed: 1,
        completedQuests: safeQuests,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      updatedProfile = {
        uid: user.uid,
        displayName: cleanName,
        selectedSkin: cleanSkin,
        bestLength: finalLength,
        bestKills: kills,
        totalKills: kills,
        gamesPlayed: 1,
        completedQuests: safeQuests,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  // Upsert public Hall of Fame record if new personal best, first entry, or higher completed quests
  const lbPath = `leaderboard/${user.uid}`;
  const lbRef = doc(db, 'leaderboard', user.uid);
  try {
    const lbSnap = await getDoc(lbRef);
    if (!lbSnap.exists()) {
      await setDoc(lbRef, {
        uid: user.uid,
        playerName: cleanName,
        skinIndex: cleanSkin,
        bestLength: finalLength,
        kills,
        survivalSeconds,
        completedQuests: nextCompletedQuests,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const prev = lbSnap.data();
      const prevLen = clampInt(Number(prev.bestLength ?? 10), 10, 1000000);
      const prevLbQuests = clampInt(Number(prev.completedQuests ?? 0), 0, 100000);
      const mergedQuests = Math.max(prevLbQuests, nextCompletedQuests);
      if (finalLength >= prevLen) {
        await updateDoc(lbRef, {
          playerName: cleanName,
          skinIndex: cleanSkin,
          bestLength: finalLength,
          kills,
          survivalSeconds,
          completedQuests: mergedQuests,
          updatedAt: serverTimestamp(),
        });
      } else if (mergedQuests > prevLbQuests) {
        await updateDoc(lbRef, {
          completedQuests: mergedQuests,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, lbPath);
  }

  return { profile: updatedProfile, isNewBest };
}

export function subscribeHallOfFame(
  onUpdate: (entries: HallOfFameEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'leaderboard';
  const q = query(
    collection(db, path),
    where('bestLength', '>=', 10),
    orderBy('bestLength', 'desc'),
    limit(12)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const entries: HallOfFameEntry[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid || d.id),
          playerName: sanitizePlayerName(String(data.playerName || 'Player')),
          skinIndex: clampInt(Number(data.skinIndex ?? 0), 0, 7),
          bestLength: clampInt(Number(data.bestLength ?? 10), 10, 1000000),
          kills: clampInt(Number(data.kills ?? 0), 0, 10000),
          survivalSeconds: clampInt(Number(data.survivalSeconds ?? 0), 0, 86400),
          completedQuests: clampInt(Number(data.completedQuests ?? 0), 0, 100000),
        };
      });
      onUpdate(entries);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function syncRoomJoin(
  user: User,
  rawRoomId: string,
  playerName: string,
  skinIndex: number,
  playerCount: number
): Promise<void> {
  if (!user.emailVerified) return;
  const fsRoomId = formatFirestoreRoomId(rawRoomId);
  const roomType = rawRoomId === PUBLIC_ROOM_ID ? 'public' : 'private';
  const cleanName = sanitizePlayerName(playerName);
  const cleanSkin = clampInt(skinIndex, 0, 7);
  const safeCount = clampInt(playerCount, 1, 50);

  const roomPath = `rooms/${fsRoomId}`;
  const roomRef = doc(db, 'rooms', fsRoomId);
  try {
    const roomSnap = await getDoc(roomRef);
    if (!roomSnap.exists()) {
      await setDoc(roomRef, {
        roomId: fsRoomId,
        roomType,
        hostUid: user.uid,
        hostName: cleanName,
        status: 'active',
        playerCount: safeCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (roomSnap.data().status === 'active') {
      await updateDoc(roomRef, {
        playerCount: safeCount,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, roomPath);
  }

  const playerPath = `rooms/${fsRoomId}/players/${user.uid}`;
  const playerRef = doc(db, 'rooms', fsRoomId, 'players', user.uid);
  try {
    const existing = await getDoc(playerRef);
    if (!existing.exists()) {
      await setDoc(playerRef, {
        uid: user.uid,
        roomId: fsRoomId,
        name: cleanName,
        skinIndex: cleanSkin,
        length: 24,
        kills: 0,
        alive: true,
        x: 0,
        y: 0,
        angle: 0,
        boosting: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(playerRef, {
        name: cleanName,
        skinIndex: cleanSkin,
        length: 24,
        kills: 0,
        alive: true,
        x: 0,
        y: 0,
        angle: 0,
        boosting: false,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, playerPath);
  }
}

export async function syncRoomPlayerHeartbeat(
  user: User,
  rawRoomId: string,
  state: {
    name: string;
    skinIndex: number;
    length: number;
    kills: number;
    alive: boolean;
    x: number;
    y: number;
    angle: number;
    boosting: boolean;
  }
): Promise<void> {
  if (!user.emailVerified) return;
  const fsRoomId = formatFirestoreRoomId(rawRoomId);
  const playerPath = `rooms/${fsRoomId}/players/${user.uid}`;
  const playerRef = doc(db, 'rooms', fsRoomId, 'players', user.uid);
  try {
    await updateDoc(playerRef, {
      name: sanitizePlayerName(state.name),
      skinIndex: clampInt(state.skinIndex, 0, 7),
      length: clampInt(state.length, 1, 1000000),
      kills: clampInt(state.kills, 0, 10000),
      alive: Boolean(state.alive),
      x: clampNum(state.x, -5000, 5000),
      y: clampNum(state.y, -5000, 5000),
      angle: clampNum(state.angle, -10, 10),
      boosting: Boolean(state.boosting),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Heartbeat skips silently if player already left room
  }
}

export async function syncRoomLeave(user: User, rawRoomId: string): Promise<void> {
  if (!user.emailVerified) return;
  const fsRoomId = formatFirestoreRoomId(rawRoomId);
  const playerPath = `rooms/${fsRoomId}/players/${user.uid}`;
  const playerRef = doc(db, 'rooms', fsRoomId, 'players', user.uid);
  try {
    await deleteDoc(playerRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, playerPath);
  }
}

export function subscribeRoomPlayers(
  rawRoomId: string,
  onUpdate: (players: SyncedRoomPlayer[]) => void
): Unsubscribe {
  const fsRoomId = formatFirestoreRoomId(rawRoomId);
  const path = `rooms/${fsRoomId}/players`;
  const q = query(collection(db, 'rooms', fsRoomId, 'players'), where('roomId', '==', fsRoomId));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: SyncedRoomPlayer[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid || d.id),
          name: sanitizePlayerName(String(data.name || 'Player')),
          skinIndex: clampInt(Number(data.skinIndex ?? 0), 0, 7),
          length: clampInt(Number(data.length ?? 24), 1, 1000000),
          kills: clampInt(Number(data.kills ?? 0), 0, 10000),
          alive: Boolean(data.alive),
        };
      });
      onUpdate(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}
