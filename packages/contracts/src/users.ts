import { z } from 'zod';
import { ROLES } from './auth';

export const consoleUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  role: z.enum(ROLES),
  disabled: z.boolean(),
});
export type ConsoleUser = z.infer<typeof consoleUserSchema>;

export const updateConsoleUserSchema = z
  .object({
    role: z.enum(ROLES).optional(),
    disabled: z.boolean().optional(),
  })
  .refine((value) => value.role !== undefined || value.disabled !== undefined, {
    message: 'role or disabled is required',
  });
export type UpdateConsoleUser = z.infer<typeof updateConsoleUserSchema>;

export const createConsoleUserSchema = z.object({
  email: z.string().email().max(320),
  password: z.string().min(8).max(256),
  role: z.enum(ROLES),
});
export type CreateConsoleUser = z.infer<typeof createConsoleUserSchema>;
