import type { ParticipantStatus } from '@/lib/challenge';
import type { UserDTO } from '@/lib/types';

export interface UserRow {
  id: string;
  tag: string;
  tag_lower: string;
  display_name: string;
  avatar: string;
  recovery_hash: string;
  recovery_created_at: number;
  created_at: number;
  updated_at: number;
  challenge_year: number;
  challenge_status: ParticipantStatus;
  last_successful_day: number;
  total_pushups: number;
  streak_best: number;
  eliminated_day: number | null;
  eliminated_at: number | null;
  joined_day: number;
  calibrated_at: number | null;
}

export interface SessionRow {
  id: string;
  user_id: string;
  token_hash: string;
  created_at: number;
  expires_at: number;
  last_seen_at: number;
  user_agent: string | null;
  ip_hash: string | null;
}

export interface TrainingSessionRow {
  id: string;
  user_id: string;
  challenge_year: number;
  challenge_day: number;
  target_at_start: number;
  repetitions: number;
  started_at: number;
  completed_at: number | null;
  deadline: number;
  status: 'IN_PROGRESS' | 'COMPLETED' | 'EXPIRED' | 'REJECTED' | 'CANCELLED';
  verification_status: 'PENDING' | 'VERIFIED' | 'REJECTED';
  metadata: string | null;
}

export interface ProgressRow {
  id: number;
  user_id: string;
  challenge_year: number;
  challenge_day: number;
  target: number;
  completed_repetitions: number;
  status: 'PENDING' | 'COMPLETED' | 'MISSED';
  deadline: number;
  completed_at: number | null;
  updated_at: number;
}

export interface FriendshipRow {
  id: string;
  user_id: string;
  friend_id: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  created_at: number;
  responded_at: number | null;
}

export interface ChallengeResultRow {
  user_id: string;
  year: number;
  status: 'WINNER' | 'ELIMINATED';
  last_successful_day: number;
  total_pushups: number;
  best_streak: number;
  completed_days: number;
  eliminated_day: number | null;
  archived_at: number;
}

export function toUserDTO(row: UserRow): UserDTO {
  return {
    id: row.id,
    tag: row.tag,
    displayName: row.display_name,
    avatar: row.avatar,
    createdAt: row.created_at,
    challengeYear: row.challenge_year,
    status: row.challenge_status,
    lastSuccessfulDay: row.last_successful_day,
    totalPushups: row.total_pushups,
    streakBest: row.streak_best,
    eliminatedDay: row.eliminated_day,
    eliminatedAt: row.eliminated_at,
    joinedDay: row.joined_day,
    calibratedAt: row.calibrated_at,
  };
}
