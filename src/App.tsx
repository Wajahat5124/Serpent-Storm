import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from './firebase';
import {
  POWER_ORB_COLORS,
  PUBLIC_ROOM_ID,
  getEvolutionLabel,
  sanitizePlayerName,
  sanitizeRoomCode,
  type EvolutionStage,
  type MatchStats,
  type PowerOrbType,
  type RoomStatePayload,
} from './game/constants';
import { ArenaEngine } from './game/engine';
import { ArenaRenderer } from './game/renderer';
import {
  getQuestStorageScope,
  getTodayDateKey,
  loadDailyQuests,
  mergeRemoteDailyQuests,
  saveDailyQuests,
  createFreshDailyQuests,
  type DailyQuestState,
} from './game/quests';
import { soundManager } from './game/sound';
import {
  loadOrCreateUserProfile,
  recordMatchResult,
  saveUserDailyQuests,
  saveUserPreferences,
  signInWithGoogle,
  signOutUser,
  subscribeHallOfFame,
  syncRoomJoin,
  syncRoomLeave,
  syncRoomPlayerHeartbeat,
  type HallOfFameEntry,
  type UserProfileData,
} from './services/firebaseService';
import { LobbyOverlay } from './components/LobbyOverlay';
import { GameHUD, type JoystickVisualState } from './components/GameHUD';
import { GameOverModal } from './components/GameOverModal';
import { HowToPlayModal } from './components/HowToPlayModal';

type ScreenState = 'LOBBY' | 'PLAYING' | 'GAME_OVER';

const NAME_STORAGE_KEY = 'snake_arena_io_name';
const SKIN_STORAGE_KEY = 'snake_arena_io_skin';

function getStoredName(): string {
  try {
    return localStorage.getItem(NAME_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function getStoredSkin(): number {
  try {
    const raw = Number(localStorage.getItem(SKIN_STORAGE_KEY));
    return Number.isInteger(raw) && raw >= 0 && raw <= 7 ? raw : 0;
  } catch {
    return 0;
  }
}

export default function App() {
  const [screen, setScreen] = useState<ScreenState>('LOBBY');
  const [playerName, setPlayerName] = useState<string>(getStoredName);
  const [skinIndex, setSkinIndex] = useState<number>(getStoredSkin);
  const [roomMode, setRoomMode] = useState<'public' | 'private'>('public');
  const [privateRoomCode, setPrivateRoomCode] = useState<string>('');
  const [activeRoomId, setActiveRoomId] = useState<string>(PUBLIC_ROOM_ID);
  const [muted, setMuted] = useState<boolean>(() => soundManager.isMuted());
  const [showHowToPlay, setShowHowToPlay] = useState<boolean>(false);
  const [hudState, setHudState] = useState<RoomStatePayload | null>(null);
  const [boostingUI, setBoostingUI] = useState<boolean>(false);
  const [matchStats, setMatchStats] = useState<MatchStats | null>(null);
  const [isNewBest, setIsNewBest] = useState<boolean>(false);
  const [showDesktopHint, setShowDesktopHint] = useState<boolean>(false);
  const [evolutionBanner, setEvolutionBanner] = useState<string | null>(null);
  const evolutionBannerTimerRef = useRef<number | null>(null);
  const [questBanner, setQuestBanner] = useState<string | null>(null);
  const questBannerTimerRef = useRef<number | null>(null);
  const [dailyQuests, setDailyQuests] = useState<DailyQuestState>(() =>
    loadDailyQuests(getQuestStorageScope(null, getStoredName()))
  );
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(pointer: coarse)').matches : false
  );
  const [joystick, setJoystick] = useState<JoystickVisualState>({
    active: false,
    originX: 0,
    originY: 0,
    knobX: 0,
    knobY: 0,
  });

  // Firebase auth + Firestore state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [signingIn, setSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfileData | null>(null);
  const [hallOfFame, setHallOfFame] = useState<HallOfFameEntry[]>([]);

  // Core mutable refs for 60fps loop without React re-render stalls
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLElement | null>(null);
  const rendererRef = useRef<ArenaRenderer | null>(null);
  const latestStateRef = useRef<RoomStatePayload | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const wsConnectedRef = useRef<boolean>(false);
  const wsJoinedRef = useRef<boolean>(false);
  const useLocalMatchRef = useRef<boolean>(false);
  const joinAttemptAtRef = useRef<number>(0);
  const joinRetriedRef = useRef<boolean>(false);
  const lastWsStateAtRef = useRef<number>(0);
  const initialAngleSyncedRef = useRef<boolean>(false);
  const lastStormAnnouncementIdRef = useRef<number>(0);
  const lastBossAnnouncementIdRef = useRef<number>(0);
  const prevStormShrinkingRef = useRef<boolean>(false);
  const localEngineRef = useRef<ArenaEngine | null>(null);
  const localPlayerIdRef = useRef<string>('local_player');

  const screenRef = useRef<ScreenState>('LOBBY');
  const userRef = useRef<User | null>(null);
  const playerNameRef = useRef<string>(playerName);
  const skinIndexRef = useRef<number>(skinIndex);
  const activeRoomIdRef = useRef<string>(PUBLIC_ROOM_ID);
  const dailyQuestsRef = useRef<DailyQuestState>(dailyQuests);

  const steerAngleRef = useRef<number>(0);
  const boostingRef = useRef<boolean>(false);
  const pointerBoostRef = useRef<boolean>(false);
  const keyBoostRef = useRef<boolean>(false);
  const buttonBoostRef = useRef<boolean>(false);
  const steerTouchIdRef = useRef<number | null>(null);
  const steerOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastHudSyncMsRef = useRef<number>(0);
  const lastInputSentMsRef = useRef<number>(0);

  screenRef.current = screen;
  userRef.current = user;
  playerNameRef.current = playerName;
  skinIndexRef.current = skinIndex;
  activeRoomIdRef.current = activeRoomId;
  dailyQuestsRef.current = dailyQuests;

  // Persist name & skin locally
  useEffect(() => {
    try {
      localStorage.setItem(NAME_STORAGE_KEY, playerName);
    } catch {
      // Ignore
    }
  }, [playerName]);

  useEffect(() => {
    try {
      localStorage.setItem(SKIN_STORAGE_KEY, String(skinIndex));
    } catch {
      // Ignore
    }
  }, [skinIndex]);

  // Listen for pointer type changes (tablet/touch)
  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)');
    const onChange = () => setIsTouchDevice(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Reload guest daily quests when guest name changes in Lobby
  useEffect(() => {
    if (user || screen !== 'LOBBY') return;
    const scope = getQuestStorageScope(null, playerName);
    const loaded = loadDailyQuests(scope);
    dailyQuestsRef.current = loaded;
    setDailyQuests(loaded);
  }, [playerName, user, screen]);

  // Firebase Auth listener + Profile + Hall of Fame real-time subscription
  useEffect(() => {
    let unsubHall: (() => void) | null = null;
    const unsubAuth = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (unsubHall) {
        unsubHall();
        unsubHall = null;
      }

      if (nextUser) {
        try {
          const loaded = await loadOrCreateUserProfile(
            nextUser,
            playerNameRef.current || nextUser.displayName || 'NeonPlayer',
            skinIndexRef.current
          );
          setProfile(loaded);
          if (!playerNameRef.current && loaded.displayName) {
            setPlayerName(loaded.displayName);
          }
          setSkinIndex(loaded.selectedSkin);

          // Merge local daily quests with signed-in profile's daily quests
          const uidScope = getQuestStorageScope(nextUser.uid, loaded.displayName);
          const localUidQuests = loadDailyQuests(uidScope);
          const mergedWithGuest = mergeRemoteDailyQuests(localUidQuests, {
            dailyQuestDate: dailyQuestsRef.current.dateKey,
            dailyQuestSurviveShrinks: dailyQuestsRef.current.surviveShrinks,
            dailyQuestEvolvedWyvern: dailyQuestsRef.current.evolvedWyvern,
            dailyQuestBestMatchKills: dailyQuestsRef.current.bestMatchKills,
            completedQuests: dailyQuestsRef.current.totalCompletedQuests,
          });
          const merged = mergeRemoteDailyQuests(mergedWithGuest, loaded);
          saveDailyQuests(uidScope, merged);
          dailyQuestsRef.current = merged;
          setDailyQuests(merged);
          if (nextUser.emailVerified) {
            saveUserDailyQuests(nextUser, merged).catch(() => {});
          }
        } catch {
          // Non-fatal; user can still play
        }

        unsubHall = subscribeHallOfFame((entries) => {
          setHallOfFame(entries);
        });
      } else {
        setProfile(null);
        setHallOfFame([]);
        const guestScope = getQuestStorageScope(null, playerNameRef.current);
        const guestQuests = loadDailyQuests(guestScope);
        dailyQuestsRef.current = guestQuests;
        setDailyQuests(guestQuests);
      }
    });

    return () => {
      unsubAuth();
      if (unsubHall) unsubHall();
    };
  }, []);

  const triggerEvolutionBanner = useCallback((stage: EvolutionStage) => {
    if (stage === 'hatchling') return;
    const label = getEvolutionLabel(stage);
    setEvolutionBanner(`You evolved into a ${label}!`);
    soundManager.playEvolution();
    if (evolutionBannerTimerRef.current !== null) {
      window.clearTimeout(evolutionBannerTimerRef.current);
    }
    evolutionBannerTimerRef.current = window.setTimeout(() => {
      setEvolutionBanner(null);
      evolutionBannerTimerRef.current = null;
    }, 4200);
  }, []);

  const clearEvolutionBanner = useCallback(() => {
    if (evolutionBannerTimerRef.current !== null) {
      window.clearTimeout(evolutionBannerTimerRef.current);
      evolutionBannerTimerRef.current = null;
    }
    setEvolutionBanner(null);
  }, []);

  const triggerQuestBanner = useCallback((questTitle: string) => {
    setQuestBanner(`Quest complete! — ${questTitle}`);
    soundManager.playQuestComplete();
    if (questBannerTimerRef.current !== null) {
      window.clearTimeout(questBannerTimerRef.current);
    }
    questBannerTimerRef.current = window.setTimeout(() => {
      setQuestBanner(null);
      questBannerTimerRef.current = null;
    }, 4400);
  }, []);

  const clearQuestBanner = useCallback(() => {
    if (questBannerTimerRef.current !== null) {
      window.clearTimeout(questBannerTimerRef.current);
      questBannerTimerRef.current = null;
    }
    setQuestBanner(null);
  }, []);

  const evaluateQuestsFromSnapshot = useCallback(
    (payload: RoomStatePayload) => {
      if (screenRef.current !== 'PLAYING' || !payload.selfId) return;
      const me = payload.snakes.find((s) => s.id === payload.selfId);
      if (!me || !me.alive) return;

      const today = getTodayDateKey();
      let current = dailyQuestsRef.current;
      if (current.dateKey !== today) {
        current = createFreshDailyQuests(current.totalCompletedQuests);
      }

      let nextShrinks = current.surviveShrinks;
      let nextWyvern = current.evolvedWyvern;
      let nextKills = current.bestMatchKills;

      // 1. Survive 2 storm shrinks (increment when a shrink phase finishes while player is alive)
      const isShrinkingNow = Boolean(payload.storm?.shrinking);
      if (prevStormShrinkingRef.current && !isShrinkingNow) {
        nextShrinks = Math.min(2, nextShrinks + 1);
      }
      prevStormShrinkingRef.current = isShrinkingNow;

      // 2. Evolve into a Wyvern (or Dragon)
      if (!nextWyvern && (me.evolution === 'wyvern' || me.evolution === 'dragon')) {
        nextWyvern = true;
      }

      // 3. Get 3 kills in one match
      if (me.kills > nextKills) {
        nextKills = Math.min(3, me.kills);
      }

      const changed =
        current.dateKey !== dailyQuestsRef.current.dateKey ||
        nextShrinks !== current.surviveShrinks ||
        nextWyvern !== current.evolvedWyvern ||
        nextKills !== current.bestMatchKills;

      if (!changed) return;

      const newlyCompletedLabels: string[] = [];
      if (current.surviveShrinks < 2 && nextShrinks >= 2) {
        newlyCompletedLabels.push('Survive 2 storm shrinks');
      }
      if (!current.evolvedWyvern && nextWyvern) {
        newlyCompletedLabels.push('Evolve into a Wyvern');
      }
      if (current.bestMatchKills < 3 && nextKills >= 3) {
        newlyCompletedLabels.push('Get 3 kills in one match');
      }

      const nextState: DailyQuestState = {
        dateKey: today,
        surviveShrinks: nextShrinks,
        evolvedWyvern: nextWyvern,
        bestMatchKills: nextKills,
        totalCompletedQuests: current.totalCompletedQuests + newlyCompletedLabels.length,
      };

      dailyQuestsRef.current = nextState;
      setDailyQuests(nextState);

      const scope = getQuestStorageScope(userRef.current?.uid, playerNameRef.current);
      saveDailyQuests(scope, nextState);

      if (newlyCompletedLabels.length > 0) {
        triggerQuestBanner(newlyCompletedLabels[0]);
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                completedQuests: Math.max(prev.completedQuests, nextState.totalCompletedQuests),
              }
            : prev
        );
      }

      const currentUser = userRef.current;
      if (currentUser && currentUser.emailVerified) {
        saveUserDailyQuests(currentUser, nextState).catch(() => {});
      }
    },
    [triggerQuestBanner]
  );

  const handleMatchEnded = useCallback((stats: MatchStats, deathPos?: { x: number; y: number }, color?: string) => {
    soundManager.playDeath();
    clearEvolutionBanner();
    clearQuestBanner();
    prevStormShrinkingRef.current = false;
    if (deathPos && rendererRef.current) {
      rendererRef.current.spawnDeathExplosion(deathPos.x, deathPos.y, color || '#00F5FF', 1.35);
    }

    boostingRef.current = false;
    pointerBoostRef.current = false;
    keyBoostRef.current = false;
    buttonBoostRef.current = false;
    setBoostingUI(false);
    setJoystick((j) => (j.active ? { ...j, active: false } : j));

    setMatchStats(stats);
    setIsNewBest(false);
    screenRef.current = 'GAME_OVER';
    wsJoinedRef.current = false;
    useLocalMatchRef.current = false;
    setScreen('GAME_OVER');

    const currentUser = userRef.current;
    if (currentUser && currentUser.emailVerified) {
      recordMatchResult(
        currentUser,
        stats,
        sanitizePlayerName(playerNameRef.current),
        skinIndexRef.current,
        dailyQuestsRef.current.totalCompletedQuests
      )
        .then(({ profile: updated, isNewBest: newBest }) => {
          setProfile(updated);
          setIsNewBest(newBest);
        })
        .catch(() => {});

      syncRoomLeave(currentUser, activeRoomIdRef.current).catch(() => {});
    }
  }, [clearEvolutionBanner, clearQuestBanner]);

  const handleMatchVictory = useCallback((stats: MatchStats) => {
    soundManager.playVictory();
    clearEvolutionBanner();
    clearQuestBanner();
    prevStormShrinkingRef.current = false;
    boostingRef.current = false;
    pointerBoostRef.current = false;
    keyBoostRef.current = false;
    buttonBoostRef.current = false;
    setBoostingUI(false);
    setJoystick((j) => (j.active ? { ...j, active: false } : j));

    setMatchStats({ ...stats, isVictory: true });
    setIsNewBest(false);
    screenRef.current = 'GAME_OVER';
    wsJoinedRef.current = false;
    useLocalMatchRef.current = false;
    setScreen('GAME_OVER');

    const currentUser = userRef.current;
    if (currentUser && currentUser.emailVerified) {
      recordMatchResult(
        currentUser,
        stats,
        sanitizePlayerName(playerNameRef.current),
        skinIndexRef.current,
        dailyQuestsRef.current.totalCompletedQuests
      )
        .then(({ profile: updated, isNewBest: newBest }) => {
          setProfile(updated);
          setIsNewBest(newBest);
        })
        .catch(() => {});

      syncRoomLeave(currentUser, activeRoomIdRef.current).catch(() => {});
    }
  }, [clearEvolutionBanner, clearQuestBanner]);

  // Ensure a local fallback simulation engine exists (for offline / reconnect resilience)
  const ensureLocalEngine = useCallback(() => {
    if (!localEngineRef.current) {
      localEngineRef.current = new ArenaEngine(PUBLIC_ROOM_ID, {
        onPlayerDied: (_id, stats, deathPos, color) => {
          if (screenRef.current === 'PLAYING') {
            handleMatchEnded(stats, deathPos, color);
          }
        },
        onPlayerVictory: (_id, stats) => {
          if (screenRef.current === 'PLAYING') {
            handleMatchVictory(stats);
          }
        },
        onSnakeDied: (_snakeId, pos, color) => {
          rendererRef.current?.spawnDeathExplosion(pos.x, pos.y, color, 1);
        },
        onPlayerAte: (_id, x, y, color, isLoot) => {
          soundManager.playEat(isLoot);
          rendererRef.current?.spawnEatParticles(x, y, color, isLoot);
        },
        onPlayerKill: () => {
          soundManager.playKill();
        },
        onPowerPickup: (snakeId, powerType, pos) => {
          const pColor = POWER_ORB_COLORS[powerType].primary;
          rendererRef.current?.spawnPowerBurst(pos.x, pos.y, pColor);
          if (snakeId === localPlayerIdRef.current && screenRef.current === 'PLAYING') {
            soundManager.playPowerUp(powerType);
          }
        },
        onShieldBreak: (snakeId, pos) => {
          rendererRef.current?.spawnPowerBurst(pos.x, pos.y, '#38BDF8');
          if (snakeId === localPlayerIdRef.current && screenRef.current === 'PLAYING') {
            soundManager.playShieldBreak();
          }
        },
        onSnakeEvolved: (snakeId, stage, pos, color) => {
          rendererRef.current?.spawnEvolutionBurst(pos.x, pos.y, color);
          if (snakeId === localPlayerIdRef.current && screenRef.current === 'PLAYING') {
            triggerEvolutionBanner(stage);
          }
        },
        onBossSpawned: (pos) => {
          rendererRef.current?.spawnPowerBurst(pos.x, pos.y, '#DC2626');
          if (screenRef.current === 'PLAYING') {
            soundManager.playBossRoar();
          }
        },
        onBossDamaged: (pos) => {
          rendererRef.current?.spawnPowerBurst(pos.x, pos.y, '#EF4444');
        },
        onBossDefeated: (pos) => {
          rendererRef.current?.spawnBossExplosion(pos.x, pos.y);
          if (screenRef.current === 'PLAYING') {
            soundManager.playVictory();
          }
        },
      });
    }
    return localEngineRef.current;
  }, [handleMatchEnded, handleMatchVictory, triggerEvolutionBanner]);

  // WebSocket Multiplayer Client with Auto-Reconnect
  useEffect(() => {
    let closed = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;

      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          wsConnectedRef.current = true;
          // If playing in WS mode (not local fallback), ensure join is sent
          if (screenRef.current === 'PLAYING' && !useLocalMatchRef.current) {
            wsJoinedRef.current = false;
            joinAttemptAtRef.current = performance.now();
            joinRetriedRef.current = false;
            ws.send(
              JSON.stringify({
                type: 'join',
                roomId: activeRoomIdRef.current,
                name: sanitizePlayerName(playerNameRef.current),
                skinIndex: skinIndexRef.current,
              })
            );
          }
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(String(event.data));
            // Ignore remote WebSocket frames while running an active local fallback match
            if (screenRef.current === 'PLAYING' && useLocalMatchRef.current) {
              return;
            }
            if (msg.type === 'state' && msg.payload) {
              const payload = msg.payload as RoomStatePayload;
              lastWsStateAtRef.current = performance.now();
              if (screenRef.current === 'PLAYING' && payload.selfId) {
                wsJoinedRef.current = true;
                if (!initialAngleSyncedRef.current) {
                  const me = payload.snakes.find((s) => s.id === payload.selfId);
                  if (me) {
                    steerAngleRef.current = me.angle;
                    initialAngleSyncedRef.current = true;
                  }
                }
                if (
                  payload.storm &&
                  payload.storm.announcementId > lastStormAnnouncementIdRef.current
                ) {
                  lastStormAnnouncementIdRef.current = payload.storm.announcementId;
                  soundManager.playStormAlert();
                }
                if (
                  payload.boss &&
                  payload.boss.announcementId > lastBossAnnouncementIdRef.current
                ) {
                  lastBossAnnouncementIdRef.current = payload.boss.announcementId;
                  if (payload.boss.active) {
                    soundManager.playBossRoar();
                  }
                }
                evaluateQuestsFromSnapshot(payload);
              }
              latestStateRef.current = payload;
              rendererRef.current?.ingestSnapshot(payload);
              const now = performance.now();
              if (now - lastHudSyncMsRef.current > 110) {
                lastHudSyncMsRef.current = now;
                setHudState(payload);
              }
            } else if (msg.type === 'fx_eat') {
              soundManager.playEat(Boolean(msg.isLoot));
              rendererRef.current?.spawnEatParticles(msg.x, msg.y, msg.color, Boolean(msg.isLoot));
            } else if (msg.type === 'fx_death') {
              rendererRef.current?.spawnDeathExplosion(msg.x, msg.y, msg.color, msg.isYourKill ? 1.25 : 0.9);
            } else if (msg.type === 'fx_kill') {
              soundManager.playKill();
            } else if (msg.type === 'fx_power' && msg.powerType) {
              const pType = msg.powerType as PowerOrbType;
              const pColor = POWER_ORB_COLORS[pType]?.primary || '#38BDF8';
              rendererRef.current?.spawnPowerBurst(msg.x, msg.y, pColor);
              if (msg.isSelf && screenRef.current === 'PLAYING') {
                soundManager.playPowerUp(pType);
              }
            } else if (msg.type === 'fx_shield_break') {
              rendererRef.current?.spawnPowerBurst(msg.x, msg.y, '#38BDF8');
              if (msg.isSelf && screenRef.current === 'PLAYING') {
                soundManager.playShieldBreak();
              }
            } else if (msg.type === 'fx_evolve' && msg.stage) {
              rendererRef.current?.spawnEvolutionBurst(msg.x, msg.y, msg.color || '#FFD700');
              if (msg.isSelf && screenRef.current === 'PLAYING') {
                triggerEvolutionBanner(msg.stage as EvolutionStage);
              }
            } else if (msg.type === 'fx_boss_spawn') {
              rendererRef.current?.spawnPowerBurst(msg.x ?? 0, msg.y ?? 0, '#DC2626');
              if (screenRef.current === 'PLAYING') {
                soundManager.playBossRoar();
              }
            } else if (msg.type === 'fx_boss_hit') {
              rendererRef.current?.spawnPowerBurst(msg.x ?? 0, msg.y ?? 0, '#EF4444');
            } else if (msg.type === 'fx_boss_defeat') {
              rendererRef.current?.spawnBossExplosion(msg.x ?? 0, msg.y ?? 0);
              if (screenRef.current === 'PLAYING') {
                soundManager.playVictory();
              }
            } else if (msg.type === 'match_victory' && msg.stats) {
              handleMatchVictory(msg.stats as MatchStats);
            } else if (msg.type === 'game_over' && msg.stats) {
              handleMatchEnded(msg.stats as MatchStats, msg.deathPos, msg.color);
            }
          } catch {
            // Ignore malformed socket frames
          }
        };

        ws.onclose = () => {
          wsConnectedRef.current = false;
          wsJoinedRef.current = false;
          wsRef.current = null;
          if (!closed) {
            reconnectTimer = window.setTimeout(connect, 2500);
          }
        };

        ws.onerror = () => {
          wsConnectedRef.current = false;
          wsJoinedRef.current = false;
        };
      } catch {
        wsConnectedRef.current = false;
      }
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [handleMatchEnded, handleMatchVictory, triggerEvolutionBanner, evaluateQuestsFromSnapshot]);

  // Throttled Firestore presence heartbeat while playing & authenticated
  useEffect(() => {
    if (screen !== 'PLAYING' || !user || !user.emailVerified) return;
    const interval = window.setInterval(() => {
      const st = latestStateRef.current;
      const selfSnake = st?.snakes.find((s) => s.id === st.selfId);
      if (!selfSnake || selfSnake.segments.length === 0) return;
      const head = selfSnake.segments[0];
      syncRoomPlayerHeartbeat(user, activeRoomIdRef.current, {
        name: sanitizePlayerName(playerNameRef.current),
        skinIndex: skinIndexRef.current,
        length: selfSnake.score,
        kills: selfSnake.kills,
        alive: selfSnake.alive,
        x: head.x,
        y: head.y,
        angle: selfSnake.angle,
        boosting: selfSnake.boosting,
      }).catch(() => {});
    }, 3500);

    return () => window.clearInterval(interval);
  }, [screen, user]);

  // Helper to sync boost state + thruster hum
  const syncBoostState = useCallback(() => {
    const next =
      screenRef.current === 'PLAYING' &&
      (pointerBoostRef.current || keyBoostRef.current || buttonBoostRef.current);
    if (next !== boostingRef.current) {
      boostingRef.current = next;
      setBoostingUI(next);
      if (next) {
        soundManager.startBoostHum();
      } else {
        soundManager.stopBoostHum();
      }
    }
  }, []);

  // Main 60fps requestAnimationFrame Game & Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const renderer = new ArenaRenderer();
    rendererRef.current = renderer;

    let width = Math.max(1, containerRef.current?.clientWidth || window.innerWidth);
    let height = Math.max(1, containerRef.current?.clientHeight || window.innerHeight);
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const handleResize = () => {
      const nextW = containerRef.current?.clientWidth || window.innerWidth;
      const nextH = containerRef.current?.clientHeight || window.innerHeight;
      if (nextW <= 0 || nextH <= 0) return;
      width = nextW;
      height = nextH;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && containerRef.current
        ? new ResizeObserver(() => handleResize())
        : null;
    if (resizeObserver && containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    let rafId = 0;
    let prevTime = performance.now();

    const activateLocalMatch = () => {
      useLocalMatchRef.current = true;
      const engine = ensureLocalEngine();
      engine.startFreshMatch([
        {
          id: localPlayerIdRef.current,
          name: sanitizePlayerName(playerNameRef.current),
          skinIndex: skinIndexRef.current,
        },
      ]);
      const spawned = engine.getSnake(localPlayerIdRef.current);
      if (spawned) {
        steerAngleRef.current = spawned.angle;
      }
      initialAngleSyncedRef.current = true;
      lastStormAnnouncementIdRef.current = 0;
      lastBossAnnouncementIdRef.current = 0;
      prevStormShrinkingRef.current = false;
      renderer.requestCameraSnap();
    };

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;

      if (screenRef.current === 'PLAYING') {
        const wsReady =
          !useLocalMatchRef.current &&
          wsConnectedRef.current &&
          wsRef.current &&
          wsRef.current.readyState === WebSocket.OPEN;

        if (wsReady && wsRef.current) {
          // Guard against dropped/stalled join acks or stalled WebSocket proxies
          if (!wsJoinedRef.current) {
            const elapsed = now - joinAttemptAtRef.current;
            if (elapsed > 450 && !joinRetriedRef.current) {
              joinRetriedRef.current = true;
              wsRef.current.send(
                JSON.stringify({
                  type: 'join',
                  roomId: activeRoomIdRef.current,
                  name: sanitizePlayerName(playerNameRef.current),
                  skinIndex: skinIndexRef.current,
                })
              );
            } else if (elapsed > 1400) {
              activateLocalMatch();
            }
          } else if (lastWsStateAtRef.current > 0 && now - lastWsStateAtRef.current > 2200) {
            activateLocalMatch();
          }

          if (!useLocalMatchRef.current && now - lastInputSentMsRef.current >= 32) {
            lastInputSentMsRef.current = now;
            wsRef.current.send(
              JSON.stringify({
                type: 'input',
                angle: steerAngleRef.current,
                boosting: boostingRef.current,
              })
            );
          }
        } else {
          // Run seamless 60fps local arena simulation if WebSocket is unavailable or stalled
          if (!useLocalMatchRef.current) {
            activateLocalMatch();
          }
          const engine = ensureLocalEngine();
          if (!engine.getSnake(localPlayerIdRef.current)) {
            const spawned = engine.addPlayer(
              localPlayerIdRef.current,
              sanitizePlayerName(playerNameRef.current),
              skinIndexRef.current
            );
            steerAngleRef.current = spawned.angle;
            renderer.requestCameraSnap();
          }
          engine.setPlayerInput(localPlayerIdRef.current, steerAngleRef.current, boostingRef.current);
          engine.step(dt);
          const snap = engine.getStateForViewer(localPlayerIdRef.current);
          if (
            snap.storm &&
            snap.storm.announcementId > lastStormAnnouncementIdRef.current
          ) {
            lastStormAnnouncementIdRef.current = snap.storm.announcementId;
            soundManager.playStormAlert();
          }
          if (
            snap.boss &&
            snap.boss.announcementId > lastBossAnnouncementIdRef.current
          ) {
            lastBossAnnouncementIdRef.current = snap.boss.announcementId;
          }
          evaluateQuestsFromSnapshot(snap);
          latestStateRef.current = snap;
          renderer.ingestSnapshot(snap);
          if (now - lastHudSyncMsRef.current > 110) {
            lastHudSyncMsRef.current = now;
            setHudState(snap);
          }
        }
      } else if (!wsConnectedRef.current || (lastWsStateAtRef.current > 0 && now - lastWsStateAtRef.current > 2500)) {
        // Live attract-mode bots on Lobby when socket is offline
        const engine = ensureLocalEngine();
        engine.step(dt);
        const snap = engine.getStateForViewer(null);
        latestStateRef.current = snap;
        renderer.ingestSnapshot(snap);
        if (now - lastHudSyncMsRef.current > 350) {
          lastHudSyncMsRef.current = now;
          setHudState(snap);
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderer.render(ctx, width, height, latestStateRef.current, dt, screenRef.current === 'PLAYING');

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      resizeObserver?.disconnect();
      soundManager.stopBoostHum();
    };
  }, [ensureLocalEngine, evaluateQuestsFromSnapshot]);

  // Desktop Mouse + Keyboard Controls
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (screenRef.current !== 'PLAYING') return;
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      if (dx * dx + dy * dy > 16) {
        steerAngleRef.current = Math.atan2(dy, dx);
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (screenRef.current !== 'PLAYING' || e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest('button')) return;
      soundManager.unlock();
      pointerBoostRef.current = true;
      syncBoostState();
    };

    const onMouseUp = () => {
      if (!pointerBoostRef.current) return;
      pointerBoostRef.current = false;
      syncBoostState();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (screenRef.current !== 'PLAYING') return;
      if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyW') {
        e.preventDefault();
        soundManager.unlock();
        keyBoostRef.current = true;
        syncBoostState();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyW') {
        keyBoostRef.current = false;
        syncBoostState();
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('blur', onMouseUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('blur', onMouseUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [syncBoostState]);

  // Mobile Multi-Touch Steering Joystick on Canvas
  const handleCanvasTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (screenRef.current !== 'PLAYING') return;
    soundManager.unlock();
    setIsTouchDevice(true);

    if (steerTouchIdRef.current !== null) return;
    const touch = e.changedTouches[0];
    if (!touch) return;

    steerTouchIdRef.current = touch.identifier;
    steerOriginRef.current = { x: touch.clientX, y: touch.clientY };
    setJoystick({
      active: true,
      originX: touch.clientX,
      originY: touch.clientY,
      knobX: touch.clientX,
      knobY: touch.clientY,
    });
  };

  const handleCanvasTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (screenRef.current !== 'PLAYING' || steerTouchIdRef.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      if (touch.identifier === steerTouchIdRef.current) {
        const dx = touch.clientX - steerOriginRef.current.x;
        const dy = touch.clientY - steerOriginRef.current.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 6) {
          steerAngleRef.current = Math.atan2(dy, dx);
        }
        const maxRadius = 46;
        const clamped = Math.min(dist, maxRadius);
        const angle = Math.atan2(dy, dx);
        setJoystick({
          active: true,
          originX: steerOriginRef.current.x,
          originY: steerOriginRef.current.y,
          knobX: steerOriginRef.current.x + Math.cos(angle) * clamped,
          knobY: steerOriginRef.current.y + Math.sin(angle) * clamped,
        });
        break;
      }
    }
  };

  const handleCanvasTouchEnd = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (steerTouchIdRef.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === steerTouchIdRef.current) {
        steerTouchIdRef.current = null;
        setJoystick((prev) => ({ ...prev, active: false }));
        break;
      }
    }
  };

  // Start / Join Match
  const startMatch = useCallback(
    (targetRoomId: string, freshMatch: boolean = false) => {
      soundManager.unlock();
      soundManager.playUiClick();

      const cleanName = sanitizePlayerName(playerNameRef.current);
      const cleanRoom =
        targetRoomId === PUBLIC_ROOM_ID
          ? PUBLIC_ROOM_ID
          : sanitizeRoomCode(targetRoomId) || PUBLIC_ROOM_ID;

      setPlayerName(cleanName);
      setActiveRoomId(cleanRoom);
      activeRoomIdRef.current = cleanRoom;
      setMatchStats(null);
      setIsNewBest(false);
      clearEvolutionBanner();
      clearQuestBanner();
      // Set screenRef synchronously before network dispatch so onopen/onmessage never race
      screenRef.current = 'PLAYING';
      setScreen('PLAYING');
      setShowDesktopHint(true);
      window.setTimeout(() => setShowDesktopHint(false), 5500);

      initialAngleSyncedRef.current = false;
      wsJoinedRef.current = false;
      joinRetriedRef.current = false;
      lastStormAnnouncementIdRef.current = 0;
      lastBossAnnouncementIdRef.current = 0;
      prevStormShrinkingRef.current = false;
      rendererRef.current?.requestCameraSnap();

      if (wsConnectedRef.current && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        useLocalMatchRef.current = false;
        joinAttemptAtRef.current = performance.now();
        wsRef.current.send(
          JSON.stringify({
            type: 'join',
            roomId: cleanRoom,
            name: cleanName,
            skinIndex: skinIndexRef.current,
            freshMatch,
          })
        );
      } else {
        useLocalMatchRef.current = true;
        const engine = ensureLocalEngine();
        engine.startFreshMatch([
          {
            id: localPlayerIdRef.current,
            name: cleanName,
            skinIndex: skinIndexRef.current,
          },
        ]);
        const spawned = engine.getSnake(localPlayerIdRef.current);
        if (spawned) {
          steerAngleRef.current = spawned.angle;
        }
        initialAngleSyncedRef.current = true;
        const initialSnap = engine.getStateForViewer(localPlayerIdRef.current);
        latestStateRef.current = initialSnap;
        rendererRef.current?.ingestSnapshot(initialSnap);
        setHudState(initialSnap);
      }

      const currentUser = userRef.current;
      if (currentUser && currentUser.emailVerified) {
        saveUserPreferences(currentUser, cleanName, skinIndexRef.current).catch(() => {});
        syncRoomJoin(
          currentUser,
          cleanRoom,
          cleanName,
          skinIndexRef.current,
          Math.max(1, (latestStateRef.current?.playerCount ?? 0) + 1)
        ).catch(() => {});
      }
    },
    [ensureLocalEngine, clearEvolutionBanner, clearQuestBanner]
  );

  const handlePlayFromLobby = () => {
    const targetRoom =
      roomMode === 'private' ? sanitizeRoomCode(privateRoomCode) || PUBLIC_ROOM_ID : PUBLIC_ROOM_ID;
    startMatch(targetRoom, false);
  };

  const handlePlayAgain = () => {
    startMatch(activeRoomId, true);
  };

  const handleExitToLobby = () => {
    soundManager.playUiClick();
    soundManager.stopBoostHum();
    clearEvolutionBanner();
    clearQuestBanner();
    prevStormShrinkingRef.current = false;
    boostingRef.current = false;
    pointerBoostRef.current = false;
    keyBoostRef.current = false;
    buttonBoostRef.current = false;
    steerTouchIdRef.current = null;
    setBoostingUI(false);
    setJoystick((prev) => ({ ...prev, active: false }));
    screenRef.current = 'LOBBY';
    wsJoinedRef.current = false;
    useLocalMatchRef.current = false;
    setScreen('LOBBY');

    if (wsConnectedRef.current && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'spectate' }));
    }
    if (localEngineRef.current) {
      localEngineRef.current.removePlayer(localPlayerIdRef.current);
    }

    if (user && user.emailVerified) {
      syncRoomLeave(user, activeRoomId).catch(() => {});
    }
  };

  const handleToggleMute = () => {
    const nextMuted = soundManager.toggleMute();
    setMuted(nextMuted);
    if (!nextMuted) {
      soundManager.unlock();
      soundManager.playUiClick();
    }
  };

  const handleSignIn = async () => {
    soundManager.unlock();
    soundManager.playUiClick();
    setSigningIn(true);
    setAuthError(null);
    try {
      const signedUser = await signInWithGoogle();
      // If signing in from Game Over screen, save the just-finished match immediately
      if (screenRef.current === 'GAME_OVER' && matchStats && signedUser.emailVerified) {
        const res = await recordMatchResult(
          signedUser,
          matchStats,
          sanitizePlayerName(playerNameRef.current),
          skinIndexRef.current,
          dailyQuestsRef.current.totalCompletedQuests
        );
        setProfile(res.profile);
        setIsNewBest(res.isNewBest);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Could not sign in right now. Please try again.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    soundManager.playUiClick();
    await signOutUser();
  };

  return (
    <main
      ref={containerRef}
      className="fixed inset-0 h-[100dvh] w-screen overflow-hidden bg-[#060812] select-none touch-none"
    >
      {/* Full-Screen 60fps Arena Canvas */}
      <canvas
        ref={canvasRef}
        onTouchStart={handleCanvasTouchStart}
        onTouchMove={handleCanvasTouchMove}
        onTouchEnd={handleCanvasTouchEnd}
        onTouchCancel={handleCanvasTouchEnd}
        className="block h-full w-full touch-none"
      />

      {/* Start Screen & Multiplayer Lobby */}
      {screen === 'LOBBY' && (
        <LobbyOverlay
          playerName={playerName}
          onPlayerNameChange={setPlayerName}
          skinIndex={skinIndex}
          onSkinChange={(idx) => {
            soundManager.unlock();
            soundManager.playUiClick();
            setSkinIndex(idx);
          }}
          roomMode={roomMode}
          onRoomModeChange={(mode) => {
            soundManager.unlock();
            soundManager.playUiClick();
            setRoomMode(mode);
          }}
          privateRoomCode={privateRoomCode}
          onPrivateRoomCodeChange={setPrivateRoomCode}
          publicSnakesCount={hudState?.totalSnakes ?? 15}
          onlineHumansCount={hudState?.playerCount ?? 1}
          muted={muted}
          onToggleMute={handleToggleMute}
          onOpenHowToPlay={() => {
            soundManager.unlock();
            soundManager.playUiClick();
            setShowHowToPlay(true);
          }}
          onPlay={handlePlayFromLobby}
          isSignedIn={Boolean(user)}
          authReady={authReady}
          signingIn={signingIn}
          authError={authError}
          userEmail={user?.email ?? null}
          profile={profile}
          hallOfFame={hallOfFame}
          dailyQuests={dailyQuests}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
        />
      )}

      {/* Active Gameplay HUD & Touch Controls */}
      {screen === 'PLAYING' && (
        <GameHUD
          roomId={activeRoomId}
          state={hudState}
          boosting={boostingUI}
          muted={muted}
          isTouchDevice={isTouchDevice}
          joystick={joystick}
          showDesktopHint={showDesktopHint}
          evolutionBanner={evolutionBanner}
          questBanner={questBanner}
          onToggleMute={handleToggleMute}
          onExitToLobby={handleExitToLobby}
          onBoostStart={() => {
            soundManager.unlock();
            buttonBoostRef.current = true;
            syncBoostState();
          }}
          onBoostEnd={() => {
            buttonBoostRef.current = false;
            syncBoostState();
          }}
        />
      )}

      {/* Game Over Modal */}
      {screen === 'GAME_OVER' && matchStats && (
        <GameOverModal
          stats={matchStats}
          isNewBest={isNewBest}
          isSignedIn={Boolean(user)}
          signingIn={signingIn}
          onPlayAgain={handlePlayAgain}
          onBackToLobby={handleExitToLobby}
          onSignIn={handleSignIn}
        />
      )}

      {/* How to Play Guide */}
      <HowToPlayModal open={showHowToPlay} onClose={() => setShowHowToPlay(false)} />
    </main>
  );
}
