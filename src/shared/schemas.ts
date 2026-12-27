import { z } from 'zod';

/** A person from the people list. Full Name and User ID are required. */
export const PersonInputSchema = z.object({
  fullName: z.string().trim().min(1, 'Full Name is required'),
  userId: z.string().trim().min(1, 'User ID is required'),
  issueUrl: z.string().trim().optional(),
  country: z.string().trim().optional(),
  age: z.number().int('Age must be a whole number').min(0).max(130).optional(),
});

/** A job description imported from AfterQuery. */
export const JobInputSchema = z.object({
  id: z.string().trim().min(1),
  title: z.string().trim().min(1),
  description: z.string().trim().min(1, 'Job description is required'),
  issueUrl: z.string().trim().optional(),
});

/** Shape of an analyzer response from an AI provider. */
export const AnalyzerResponseSchema = z.object({
  requirements: z.array(z.string()).default([]),
  matched: z.array(z.string()).default([]),
  missing: z.array(z.string()).default([]),
  score: z.number().min(0).max(1),
});

export const AnalyzerKindSchema = z.enum(['rule', 'ollama', 'claude', 'openai']);

export const SettingsSchema = z.object({
  analyzerKind: AnalyzerKindSchema.default('rule'),
  threshold: z.number().min(0).max(1).default(0.5),
  ollamaUrl: z.string().default('http://localhost:11434'),
  ollamaModel: z.string().default('llama3.1'),
  claudeApiKey: z.string().default(''),
  claudeModel: z.string().default('claude-haiku-5-5'),
  openaiApiKey: z.string().default(''),
  openaiModel: z.string().default('gpt-4o-mini'),
  spreadsheetId: z.string().default(''),
  sheetName: z.string().default('Sheet1'),
});

export type Settings = z.infer<typeof SettingsSchema>;
export type AnalyzerKind = z.infer<typeof AnalyzerKindSchema>;
