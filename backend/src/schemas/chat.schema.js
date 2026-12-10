import { z } from 'zod';

export const chatSessionSchema = z.object({
  turnstileToken: z.string().trim().max(2048).optional().or(z.literal('')),
  pageUrl: z.string().trim().max(500).optional(),
  utm: z.record(z.string(), z.string().max(200)).optional(),
});

export const chatMessageSchema = z.object({
  sessionId: z.string().uuid(),
  text: z.string().trim().min(1).max(1000),
});
