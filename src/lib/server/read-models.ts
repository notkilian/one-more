import type { Client } from '@libsql/client';
import type { ChallengeContext, ParticipantStatus } from '@/lib/challenge';
import type {
  CalendarDayStatus,
  ChallengeFilter,
  ChallengeOverviewData,
  ChallengeSort,
  DashboardData,
  FriendCategory,
  FriendRequestDTO,
  FriendSummary,
  FriendsPageData,
  GlobalStatsDTO,
  ParticipantRow,
  ProfileData,
  TodayProgressDTO,
} from '@/lib/types';
import {
  bestStreakFromSet,
  challengeToDTO,
  currentStreakFromSet,
  ensureChallengeState,
  getCompletedDaySet,
  getProgressRow,
  progressToDTO,
  syntheticProgress,
} from './challenge-service';
import { all, one, type Queryable } from './db';
import { AppError } from './errors';
import { getFriendIdSet, relationBetween } from './friends';
import type { ChallengeResultRow, FriendshipRow, ProgressRow, UserRow } from './rows';
import { toUserDTO } from './rows';

async function loadYearData(q: Queryable, ctx: ChallengeContext): Promise<{
  users: UserRow[];
  completedByUser: Map<string, Set<number>>;
  todayByUser: Map<string, number>;
}> {
  const [users, completedRows, todayRows] = await Promise.all([
    all<UserRow>(q, 'SELECT * FROM users WHERE challenge_year = ?', [ctx.year]),
    all<{ user_id: string; challenge_day: number }>(
      q,
      `SELECT user_id, challenge_day FROM daily_progress
       WHERE challenge_year = ? AND status = 'COMPLETED'
       ORDER BY challenge_day`,
      [ctx.year],
    ),
    all<{ user_id: string; completed_repetitions: number }>(
      q,
      'SELECT user_id, completed_repetitions FROM daily_progress WHERE challenge_year = ? AND challenge_day = ?',
      [ctx.year, ctx.day],
    ),
  ]);

  const completedByUser = new Map<string, Set<number>>();
  for (const row of completedRows) {
    let set = completedByUser.get(row.user_id);
    if (!set) {
      set = new Set<number>();
      completedByUser.set(row.user_id, set);
    }
    set.add(row.challenge_day);
  }
  const todayByUser = new Map<string, number>();
  for (const row of todayRows) {
    todayByUser.set(row.user_id, row.completed_repetitions);
  }
  return { users, completedByUser, todayByUser };
}

function categoryFor(user: UserRow, todayCompleted: number, target: number): FriendCategory {
  if (user.challenge_status === 'ELIMINATED') return 'eliminated';
  if (user.challenge_status === 'DAY_COMPLETED' || user.challenge_status === 'WINNER' || todayCompleted >= target) return 'done';
  return 'training';
}

async function loadFriendIdMap(q: Queryable, viewerId: string): Promise<Map<string, string>> {
  const rows = await all<{ id: string; user_id: string; friend_id: string }>(
    q,
    `SELECT id, user_id, friend_id FROM friendships
     WHERE status = 'ACCEPTED' AND (user_id = ? OR friend_id = ?)`,
    [viewerId, viewerId],
  );
  const map = new Map<string, string>();
  for (const row of rows) {
    const other = row.user_id === viewerId ? row.friend_id : row.user_id;
    map.set(other, row.id);
  }
  return map;
}

async function buildParticipantRows(q: Queryable, viewerId: string, ctx: ChallengeContext): Promise<ParticipantRow[]> {
  const [data, friendMap] = await Promise.all([loadYearData(q, ctx), loadFriendIdMap(q, viewerId)]);
  return data.users.map((user) => {
    const days = data.completedByUser.get(user.id) ?? new Set<number>();
    const todayCompleted = Math.min(ctx.target, data.todayByUser.get(user.id) ?? 0);
    const category = categoryFor(user, todayCompleted, ctx.target);
    return {
      id: user.id,
      tag: user.tag,
      displayName: user.display_name,
      avatar: user.avatar,
      status: user.challenge_status,
      todayTarget: ctx.target,
      todayCompleted,
      currentStreak: currentStreakFromSet(days, ctx.day, user.challenge_status),
      lastSuccessfulDay: user.last_successful_day,
      totalPushups: user.total_pushups,
      eliminatedDay: user.eliminated_day,
      category,
      isSelf: user.id === viewerId,
      isFriend: friendMap.has(user.id),
      friendshipId: friendMap.get(user.id) ?? null,
      completedDays: days.size,
    };
  });
}

export function aggregateStats(participants: ParticipantRow[]): GlobalStatsDTO {
  let activePlayers = 0;
  let eliminatedPlayers = 0;
  let completedToday = 0;
  let stillTrainingToday = 0;
  let totalSuccessfulDays = 0;
  let longestActiveStreak = 0;
  let totalPushups = 0;

  for (const p of participants) {
    if (p.status === 'ELIMINATED') {
      eliminatedPlayers += 1;
    } else {
      activePlayers += 1;
      if (p.category === 'done') completedToday += 1;
      else stillTrainingToday += 1;
      if (p.currentStreak > longestActiveStreak) longestActiveStreak = p.currentStreak;
    }
    totalSuccessfulDays += p.completedDays;
    totalPushups += p.totalPushups;
  }

  return {
    totalPlayers: participants.length,
    activePlayers,
    eliminatedPlayers,
    completedToday,
    stillTrainingToday,
    totalSuccessfulDays,
    longestActiveStreak,
    totalPushups,
  };
}

async function requireUserRow(q: Queryable, userId: string): Promise<UserRow> {
  const user = await one<UserRow>(q, 'SELECT * FROM users WHERE id = ?', [userId]);
  if (!user) throw new AppError('NOT_FOUND', 404, 'Account not found.');
  return user;
}

export async function getDashboardData(db: Client, userId: string, now: number): Promise<DashboardData> {
  const ctx = await ensureChallengeState(db, now);
  const user = await requireUserRow(db, userId);
  const participants = await buildParticipantRows(db, userId, ctx);
  const stats = aggregateStats(participants);

  let today: TodayProgressDTO | null = null;
  if (ctx.phase === 'ACTIVE' && user.challenge_year === ctx.year && user.challenge_status !== 'ELIMINATED') {
    const row = await getProgressRow(db, userId, ctx.year, ctx.day);
    if (row) today = progressToDTO(row);
    else if (user.challenge_status === 'DAY_COMPLETED' || user.challenge_status === 'WINNER') today = syntheticProgress(ctx.day, ctx.target, 'COMPLETED');
    else today = syntheticProgress(ctx.day, ctx.target, 'PENDING');
  }

  const daySet = await getCompletedDaySet(db, userId, ctx.year);
  const current = currentStreakFromSet(daySet, ctx.day, user.challenge_status);
  const best = Math.max(user.streak_best, bestStreakFromSet(daySet), current);

  const pending = await one<{ count: number }>(
    db,
    `SELECT COUNT(*) AS count FROM friendships WHERE friend_id = ? AND status = 'PENDING'`,
    [userId],
  );

  return {
    serverNow: now,
    challenge: challengeToDTO(ctx),
    user: toUserDTO(user),
    today,
    streak: { current, best },
    stats,
    pendingFriendRequests: pending?.count ?? 0,
    nextChallenge: { year: ctx.year + 1, startAt: ctx.endAt },
  };
}

export async function getFriendsPageData(db: Client, userId: string, now: number): Promise<FriendsPageData> {
  const ctx = await ensureChallengeState(db, now);
  await requireUserRow(db, userId);
  const participants = await buildParticipantRows(db, userId, ctx);
  const friends: FriendSummary[] = participants.filter((p) => p.isFriend && !p.isSelf);

  const rank: Record<FriendCategory, number> = { training: 0, done: 1, eliminated: 2 };
  friends.sort(
    (a, b) =>
      rank[a.category] - rank[b.category] ||
      b.currentStreak - a.currentStreak ||
      b.lastSuccessfulDay - a.lastSuccessfulDay ||
      b.totalPushups - a.totalPushups ||
      a.tag.localeCompare(b.tag),
  );

  const [incomingRows, outgoingRows] = await Promise.all([
    all<UserRow & { friendship_id: string; friendship_created_at: number }>(
      db,
      `SELECT u.*, f.id AS friendship_id, f.created_at AS friendship_created_at
       FROM friendships f JOIN users u ON u.id = f.user_id
       WHERE f.friend_id = ? AND f.status = 'PENDING'
       ORDER BY f.created_at DESC`,
      [userId],
    ),
    all<UserRow & { friendship_id: string; friendship_created_at: number }>(
      db,
      `SELECT u.*, f.id AS friendship_id, f.created_at AS friendship_created_at
       FROM friendships f JOIN users u ON u.id = f.friend_id
       WHERE f.user_id = ? AND f.status = 'PENDING'
       ORDER BY f.created_at DESC`,
      [userId],
    ),
  ]);

  const toRequest = (
    row: UserRow & { friendship_id: string; friendship_created_at: number },
    direction: 'incoming' | 'outgoing',
  ): FriendRequestDTO => ({
    id: row.friendship_id,
    user: { id: row.id, tag: row.tag, displayName: row.display_name, avatar: row.avatar },
    direction,
    createdAt: row.friendship_created_at,
  });

  const counts = {
    training: friends.filter((f) => f.category === 'training').length,
    done: friends.filter((f) => f.category === 'done').length,
    eliminated: friends.filter((f) => f.category === 'eliminated').length,
  };

  return {
    serverNow: now,
    challenge: challengeToDTO(ctx),
    friends,
    incoming: incomingRows.map((r) => toRequest(r, 'incoming')),
    outgoing: outgoingRows.map((r) => toRequest(r, 'outgoing')),
    counts,
  };
}

export async function getChallengeOverview(
  db: Client,
  viewerId: string,
  filter: ChallengeFilter,
  sort: ChallengeSort,
  now: number,
): Promise<ChallengeOverviewData> {
  const ctx = await ensureChallengeState(db, now);
  const participants = await buildParticipantRows(db, viewerId, ctx);
  const stats = aggregateStats(participants);
  const friendIds = await getFriendIdSet(db, viewerId);

  const eliminatedDistribution: Array<{ day: number; count: number }> = Array.from({ length: ctx.daysInYear }, (_, i) => ({
    day: i + 1,
    count: 0,
  }));
  for (const p of participants) {
    if (p.status !== 'ELIMINATED') continue;
    const day = Math.min(ctx.daysInYear, Math.max(1, p.eliminatedDay ?? p.lastSuccessfulDay + 1));
    eliminatedDistribution[day - 1].count += 1;
  }

  let list = participants.filter((p) => {
    if (filter === 'all') return true;
    if (filter === 'active') return p.status !== 'ELIMINATED';
    if (filter === 'eliminated') return p.status === 'ELIMINATED';
    return p.isFriend && !p.isSelf;
  });

  const compare = (a: ParticipantRow, b: ParticipantRow): number => {
    // Eliminated participants never appear ahead of active participants.
    const groupA = a.status === 'ELIMINATED' ? 1 : 0;
    const groupB = b.status === 'ELIMINATED' ? 1 : 0;
    if (groupA !== groupB) return groupA - groupB;

    if (sort === 'lastDay') {
      return (
        b.lastSuccessfulDay - a.lastSuccessfulDay ||
        b.currentStreak - a.currentStreak ||
        b.totalPushups - a.totalPushups ||
        a.tag.localeCompare(b.tag)
      );
    }
    if (sort === 'streak') {
      return (
        b.currentStreak - a.currentStreak ||
        b.lastSuccessfulDay - a.lastSuccessfulDay ||
        b.totalPushups - a.totalPushups ||
        a.tag.localeCompare(b.tag)
      );
    }
    return (
      b.totalPushups - a.totalPushups ||
      b.lastSuccessfulDay - a.lastSuccessfulDay ||
      b.currentStreak - a.currentStreak ||
      a.tag.localeCompare(b.tag)
    );
  };
  list = [...list].sort(compare);

  return {
    serverNow: now,
    challenge: challengeToDTO(ctx),
    stats: { ...stats, registeredPlayers: stats.totalPlayers },
    eliminatedDistribution,
    participants: list,
    viewerFriendIds: [...friendIds],
    filter,
    sort,
  };
}

export async function getProfileData(
  db: Client,
  viewerId: string,
  target: { tag?: string; id?: string },
  now: number,
): Promise<ProfileData | null> {
  const ctx = await ensureChallengeState(db, now);
  let user: UserRow | null = null;
  if (target.id) {
    user = await one<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [target.id]);
  } else if (target.tag) {
    user = await one<UserRow>(db, 'SELECT * FROM users WHERE tag_lower = ?', [target.tag.trim().replace(/^@+/, '').toLowerCase()]);
  }
  if (!user) return null;

  const completedSet = await getCompletedDaySet(db, user.id, ctx.year);
  const progressRows = await all<ProgressRow>(
    db,
    'SELECT * FROM daily_progress WHERE user_id = ? AND challenge_year = ? ORDER BY challenge_day',
    [user.id, ctx.year],
  );
  const progressByDay = new Map<number, ProgressRow>();
  for (const row of progressRows) progressByDay.set(row.challenge_day, row);

  const closedDays = ctx.day - 1;
  const completedDays = completedSet.size;
  const missedDays = Math.max(0, closedDays - completedDays);
  const currentStreak = currentStreakFromSet(completedSet, ctx.day, user.challenge_status);
  const bestStreak = Math.max(user.streak_best, bestStreakFromSet(completedSet), currentStreak);
  const totalPushups = user.total_pushups;
  const avgPerDay = completedDays > 0 ? Math.round(totalPushups / completedDays) : 0;
  // Due days = closed days plus today once it has been completed. Before the
  // first deadline there is no rate yet unless day 1 is already done.
  const dueDays = closedDays + (completedSet.has(ctx.day) ? 1 : 0);
  const successRate = dueDays > 0 ? completedDays / dueDays : null;

  let today: TodayProgressDTO | null = null;
  if (user.challenge_year === ctx.year && user.challenge_status !== 'ELIMINATED' && ctx.phase === 'ACTIVE') {
    const row = progressByDay.get(ctx.day);
    if (row) today = progressToDTO(row);
    else if (user.challenge_status === 'DAY_COMPLETED' || user.challenge_status === 'WINNER') today = syntheticProgress(ctx.day, ctx.target, 'COMPLETED');
    else today = syntheticProgress(ctx.day, ctx.target, 'PENDING');
  }

  const calendar: ProfileData['calendar'] = [];
  const eliminatedOn = user.challenge_status === 'ELIMINATED' ? (user.eliminated_day ?? 1) : null;
  for (let day = 1; day <= ctx.daysInYear; day++) {
    const row = progressByDay.get(day);
    const completed = row ? Math.min(row.completed_repetitions, row.target) : 0;
    const target = day;
    let status: CalendarDayStatus;
    if (completed >= target) {
      status = 'completed';
    } else if (day === ctx.day && user.challenge_status === 'ACTIVE') {
      status = 'current';
    } else if (eliminatedOn !== null && day >= eliminatedOn) {
      status = 'eliminated';
    } else if (day < ctx.day) {
      status = 'missed';
    } else {
      status = 'upcoming';
    }
    calendar.push({ day, status, completed, target });
  }

  const plan: number[] = [];
  const actual: Array<number | null> = [];
  let plannedCumulative = 0;
  let actualCumulative = 0;
  for (let day = 1; day <= ctx.daysInYear; day++) {
    plannedCumulative += day;
    plan.push(plannedCumulative);
    const row = progressByDay.get(day);
    actualCumulative += row ? Math.min(row.completed_repetitions, row.target) : 0;
    actual.push(day <= ctx.day ? actualCumulative : null);
  }

  const pastRows = await all<ChallengeResultRow>(
    db,
    'SELECT * FROM challenge_results WHERE user_id = ? ORDER BY year DESC',
    [user.id],
  );

  const relationship: ProfileData['relationship'] =
    viewerId === user.id ? 'self' : await relationBetween(db, viewerId, user.id);
  let friendshipId: string | null = null;
  if (viewerId !== user.id) {
    const friendship = await one<FriendshipRow>(
      db,
      `SELECT * FROM friendships
       WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)
       ORDER BY created_at DESC LIMIT 1`,
      [viewerId, user.id, user.id, viewerId],
    );
    if (friendship && friendship.status !== 'DECLINED') friendshipId = friendship.id;
  }

  return {
    serverNow: now,
    challenge: challengeToDTO(ctx),
    user: toUserDTO(user),
    isSelf: viewerId === user.id,
    relationship,
    friendshipId,
    stats: {
      completedDays,
      missedDays,
      totalPushups,
      avgPerDay,
      currentStreak,
      bestStreak,
      successRate,
      closedDays,
    },
    today,
    calendar,
    chart: { plan, actual, lastActiveDay: eliminatedOn !== null ? eliminatedOn : ctx.day },
    pastResults: pastRows.map((row) => ({
      year: row.year,
      status: row.status as ParticipantStatus,
      lastSuccessfulDay: row.last_successful_day,
      totalPushups: row.total_pushups,
      bestStreak: row.best_streak,
      completedDays: row.completed_days,
      eliminatedDay: row.eliminated_day,
    })),
  };
}

