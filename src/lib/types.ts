/** Data shapes shared between server queries and client components. */

import type { ParticipantStatus } from './challenge';

export interface UserDTO {
  id: string;
  tag: string;
  displayName: string;
  avatar: string;
  createdAt: number;
  challengeYear: number;
  status: ParticipantStatus;
  lastSuccessfulDay: number;
  totalPushups: number;
  streakBest: number;
  eliminatedDay: number | null;
  eliminatedAt: number | null;
  joinedDay: number;
  calibratedAt: number | null;
}

export interface ChallengeDTO {
  year: number;
  phase: 'ACTIVE' | 'UPCOMING' | 'ENDED';
  day: number;
  target: number;
  daysInYear: number;
  totalReps: number;
  startAt: number;
  endAt: number;
  dayStartAt: number;
  deadlineAt: number;
  nextTarget: number | null;
  timezone: string;
}

export interface TodayProgressDTO {
  day: number;
  target: number;
  completed: number;
  remaining: number;
  completedAt: number | null;
  status: 'PENDING' | 'COMPLETED' | 'MISSED';
}

export interface GlobalStatsDTO {
  totalPlayers: number;
  activePlayers: number;
  eliminatedPlayers: number;
  completedToday: number;
  stillTrainingToday: number;
  totalSuccessfulDays: number;
  longestActiveStreak: number;
  totalPushups: number;
}

export interface DashboardData {
  serverNow: number;
  challenge: ChallengeDTO;
  user: UserDTO;
  today: TodayProgressDTO | null;
  streak: { current: number; best: number };
  stats: GlobalStatsDTO;
  pendingFriendRequests: number;
  nextChallenge: { year: number; startAt: number };
}

export type FriendCategory = 'training' | 'done' | 'eliminated';

export interface FriendSummary {
  id: string;
  tag: string;
  displayName: string;
  avatar: string;
  status: ParticipantStatus;
  todayTarget: number;
  todayCompleted: number;
  currentStreak: number;
  lastSuccessfulDay: number;
  totalPushups: number;
  eliminatedDay: number | null;
  category: FriendCategory;
  isSelf?: boolean;
  isFriend?: boolean;
  friendshipId?: string | null;
}

export interface FriendRequestDTO {
  id: string;
  user: { id: string; tag: string; displayName: string; avatar: string };
  direction: 'incoming' | 'outgoing';
  createdAt: number;
}

export interface FriendsPageData {
  serverNow: number;
  challenge: ChallengeDTO;
  friends: FriendSummary[];
  incoming: FriendRequestDTO[];
  outgoing: FriendRequestDTO[];
  counts: { training: number; done: number; eliminated: number };
}

export interface UserSearchResult {
  id: string;
  tag: string;
  displayName: string;
  avatar: string;
  relation: 'friends' | 'incoming' | 'outgoing' | 'none';
  friendshipId?: string | null;
}

export interface ParticipantRow extends FriendSummary {
  isSelf: boolean;
  isFriend: boolean;
  completedDays: number;
}

export type ChallengeFilter = 'all' | 'active' | 'eliminated' | 'friends';
export type ChallengeSort = 'lastDay' | 'streak' | 'total';

export interface ChallengeOverviewData {
  serverNow: number;
  challenge: ChallengeDTO;
  stats: GlobalStatsDTO & { registeredPlayers: number };
  eliminatedDistribution: Array<{ day: number; count: number }>;
  participants: ParticipantRow[];
  viewerFriendIds: string[];
  filter: ChallengeFilter;
  sort: ChallengeSort;
}

export type CalendarDayStatus = 'completed' | 'missed' | 'eliminated' | 'upcoming' | 'current';

export interface ProfileData {
  serverNow: number;
  challenge: ChallengeDTO;
  user: UserDTO;
  isSelf: boolean;
  relationship: 'self' | 'friends' | 'incoming' | 'outgoing' | 'none';
  friendshipId: string | null;
  stats: {
    completedDays: number;
    missedDays: number;
    totalPushups: number;
    avgPerDay: number;
    currentStreak: number;
    bestStreak: number;
    successRate: number | null;
    closedDays: number;
  };
  today: TodayProgressDTO | null;
  calendar: Array<{ day: number; status: CalendarDayStatus; completed: number; target: number }>;
  chart: {
    plan: number[];
    actual: Array<number | null>;
    lastActiveDay: number;
  };
  pastResults: Array<{
    year: number;
    status: ParticipantStatus;
    lastSuccessfulDay: number;
    totalPushups: number;
    bestStreak: number;
    completedDays: number;
    eliminatedDay: number | null;
  }>;
}

export interface TrainingSessionDTO {
  sessionId: string;
  startedAt: number;
  deadlineAt: number;
  serverNow: number;
  target: number;
  completed: number;
  remaining: number;
  challengeDay: number;
  challengeYear: number;
}

export interface TrainingResultDTO {
  outcome: 'ACCEPTED' | 'DUPLICATE' | 'REJECTED' | 'EXPIRED' | 'CANCELLED' | 'ALREADY_COMPLETED';
  accepted: boolean;
  message: string;
  repetitions: number;
  serverNow: number;
  progress: TodayProgressDTO;
  user: {
    status: ParticipantStatus;
    lastSuccessfulDay: number;
    totalPushups: number;
    streakBest: number;
  } | null;
}
