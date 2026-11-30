export type DailyQuestId = 'survive_shrinks' | 'evolve_wyvern' | 'kills_in_match';

export interface DailyQuestState {
  dateKey: string;
  surviveShrinks: number; // 0..2
  evolvedWyvern: boolean;
  bestMatchKills: number; // 0..3
  totalCompletedQuests: number;
}

export interface QuestProgressItem {
  id: DailyQuestId;
  label: string;
  current: number;
  target: number;
  completed: boolean;
}

const QUEST_STORAGE_PREFIX = 'serpent_storm_daily_quests_v1_';

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createFreshDailyQuests(totalCompletedQuests: number = 0): DailyQuestState {
  return {
    dateKey: getTodayDateKey(),
    surviveShrinks: 0,
    evolvedWyvern: false,
    bestMatchKills: 0,
    totalCompletedQuests: Math.max(0, Math.floor(totalCompletedQuests)),
  };
}

export function getQuestStorageScope(uid: string | null | undefined, playerName?: string): string {
  if (uid) return `uid_${uid}`;
  const cleanGuest = (playerName || 'guest')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 20);
  return `guest_${cleanGuest || 'default'}`;
}

export function loadDailyQuests(scopeKey: string): DailyQuestState {
  const today = getTodayDateKey();
  try {
    const raw = localStorage.getItem(`${QUEST_STORAGE_PREFIX}${scopeKey}`);
    if (!raw) return createFreshDailyQuests(0);
    const parsed = JSON.parse(raw) as Partial<DailyQuestState>;
    const total = Math.max(0, Math.floor(Number(parsed.totalCompletedQuests) || 0));

    if (parsed.dateKey !== today) {
      const fresh = createFreshDailyQuests(total);
      saveDailyQuests(scopeKey, fresh);
      return fresh;
    }

    return {
      dateKey: today,
      surviveShrinks: Math.max(0, Math.min(2, Math.floor(Number(parsed.surviveShrinks) || 0))),
      evolvedWyvern: Boolean(parsed.evolvedWyvern),
      bestMatchKills: Math.max(0, Math.min(3, Math.floor(Number(parsed.bestMatchKills) || 0))),
      totalCompletedQuests: total,
    };
  } catch {
    return createFreshDailyQuests(0);
  }
}

export function saveDailyQuests(scopeKey: string, state: DailyQuestState): void {
  try {
    localStorage.setItem(`${QUEST_STORAGE_PREFIX}${scopeKey}`, JSON.stringify(state));
  } catch {
    // Ignore storage quota / iframe restrictions
  }
}

export function mergeRemoteDailyQuests(
  local: DailyQuestState,
  remote: {
    dailyQuestDate?: string;
    dailyQuestSurviveShrinks?: number;
    dailyQuestEvolvedWyvern?: boolean;
    dailyQuestBestMatchKills?: number;
    completedQuests?: number;
  }
): DailyQuestState {
  const today = getTodayDateKey();
  const baseLocal =
    local.dateKey === today ? local : createFreshDailyQuests(local.totalCompletedQuests);
  const remoteIsToday = remote.dailyQuestDate === today;

  const surviveShrinks = remoteIsToday
    ? Math.max(baseLocal.surviveShrinks, Math.min(2, Math.max(0, Math.floor(remote.dailyQuestSurviveShrinks ?? 0))))
    : baseLocal.surviveShrinks;
  const evolvedWyvern = remoteIsToday
    ? baseLocal.evolvedWyvern || Boolean(remote.dailyQuestEvolvedWyvern)
    : baseLocal.evolvedWyvern;
  const bestMatchKills = remoteIsToday
    ? Math.max(baseLocal.bestMatchKills, Math.min(3, Math.max(0, Math.floor(remote.dailyQuestBestMatchKills ?? 0))))
    : baseLocal.bestMatchKills;

  const todayCompletedCount =
    (surviveShrinks >= 2 ? 1 : 0) + (evolvedWyvern ? 1 : 0) + (bestMatchKills >= 3 ? 1 : 0);

  const totalCompletedQuests = Math.max(
    baseLocal.totalCompletedQuests,
    Math.max(0, Math.floor(remote.completedQuests ?? 0)),
    todayCompletedCount
  );

  return {
    dateKey: today,
    surviveShrinks,
    evolvedWyvern,
    bestMatchKills,
    totalCompletedQuests,
  };
}

export function getQuestProgressList(state: DailyQuestState): QuestProgressItem[] {
  return [
    {
      id: 'survive_shrinks',
      label: 'Survive 2 storm shrinks',
      current: Math.min(2, state.surviveShrinks),
      target: 2,
      completed: state.surviveShrinks >= 2,
    },
    {
      id: 'evolve_wyvern',
      label: 'Evolve into a Wyvern',
      current: state.evolvedWyvern ? 1 : 0,
      target: 1,
      completed: state.evolvedWyvern,
    },
    {
      id: 'kills_in_match',
      label: 'Get 3 kills in one match',
      current: Math.min(3, state.bestMatchKills),
      target: 3,
      completed: state.bestMatchKills >= 3,
    },
  ];
}
