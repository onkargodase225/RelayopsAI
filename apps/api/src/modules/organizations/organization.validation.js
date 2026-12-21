import { z } from 'zod';

const assignableRoles = ['ADMIN', 'DEVELOPER', 'VIEWER'];

export const updateOrgSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  settings: z
    .object({
      defaultMaxAttempts: z.coerce.number().int().min(1).max(10).optional(),
      defaultInitialDelayMs: z.coerce.number().int().min(500).max(60000).optional(),
      defaultTimeoutMs: z.coerce.number().int().min(1000).max(30000).optional(),
      retentionDays: z.coerce.number().int().min(1).max(365).optional(),
    })
    .optional(),
});

export const inviteMemberSchema = z.object({
  email: z.string().trim().email('Valid email address required').toLowerCase(),
  name: z.string().trim().min(2).max(100).optional(),
  password: z.string().min(8).max(128).optional(),
  role: z.enum(assignableRoles).default('DEVELOPER'),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(assignableRoles),
});

export const memberIdParamsSchema = z.object({
  memberId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid member ID'),
});
