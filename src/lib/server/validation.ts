import { z } from 'zod';
import { isValidAvatar } from '@/lib/avatars';
import { AppError } from './errors';

export function normalizeTag(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function normalizeDisplayName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

export const tagSchema = z
  .string()
  .transform(normalizeTag)
  .pipe(
    z
      .string()
      .regex(/^[a-z][a-z0-9_]{2,19}$/, 'Tags need 3–20 characters: start with a letter, then letters, numbers or underscores.'),
  );

export const displayNameSchema = z
  .string()
  .transform(normalizeDisplayName)
  .pipe(
    z
      .string()
      .min(2, 'Display name needs at least 2 characters.')
      .max(32, 'Display name can have at most 32 characters.')
      .regex(/^[\p{L}\p{N}][\p{L}\p{N} ._'’-]*$/u, 'Use letters, numbers, spaces, dots, apostrophes, hyphens or underscores.'),
  );

export const avatarSchema = z
  .string()
  .refine(isValidAvatar, 'Pick a valid avatar colour and pattern.');

export const registerSchema = z.object({
  displayName: displayNameSchema,
  tag: tagSchema,
  avatar: avatarSchema,
});

export const updateProfileSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    tag: tagSchema.optional(),
    avatar: avatarSchema.optional(),
  })
  .refine((v) => v.displayName !== undefined || v.tag !== undefined || v.avatar !== undefined, {
    message: 'Nothing to update.',
  });

export const restoreSchema = z.object({
  code: z.string().min(1, 'Enter your recovery code.').max(80, 'That code is too long.'),
});

export const startTrainingSchema = z.object({
  // Reserved for future client hints; the server decides session parameters.
  clientVersion: z.string().max(40).optional(),
});

export const submitTrainingSchema = z.object({
  sessionId: z.string().min(8).max(80),
  repetitions: z.number().int().min(0).max(10_000),
  repDurationsMs: z.array(z.number().finite()).max(10_000),
});

export const friendRequestSchema = z.object({
  userId: z.string().min(8).max(80),
});

export const friendRespondSchema = z.object({
  friendshipId: z.string().min(8).max(80),
  action: z.enum(['accept', 'decline']),
});

export const friendRemoveSchema = z.object({
  friendshipId: z.string().min(8).max(80),
});

export const pushSubscribeSchema = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({
    p256dh: z.string().min(10).max(500),
    auth: z.string().min(4).max(200),
  }),
});

export const pushUnsubscribeSchema = z.object({
  endpoint: z.string().url().max(2000),
});

export function parseInput<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new AppError('VALIDATION', 400, issue?.message ?? 'Invalid input.', {
      field: issue?.path?.join('.') || undefined,
    });
  }
  return result.data;
}
