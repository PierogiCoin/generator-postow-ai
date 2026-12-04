import { z } from 'zod';
import { CREDIT_COSTS } from './config/creditCosts';

export const STORYBOARD_CREDITS = CREDIT_COSTS.generatePost;
export const storyboardRequestSchema = z.object({
  acceptedCost: z.literal(STORYBOARD_CREDITS),
  scenes: z.array(z.object({ id: z.string().min(1).max(100), text: z.string().trim().min(1).max(220) })).min(1).max(20),
}).refine((input) => new Set(input.scenes.map((scene) => scene.id)).size === input.scenes.length);

export const storyboardPlanSchema = z.array(z.object({
  sourceId: z.string().min(1).max(100),
  headline: z.string().trim().min(1).max(70),
  visual: z.string().trim().min(1).max(300),
  layout: z.enum(['classic', 'background', 'split']),
  icon: z.enum(['none', 'sparkles', 'check', 'target', 'heart', 'arrow']),
}).strict()).min(1).max(20);

export function parseStoryboardPlan(text: string, sourceIds: string[], finishReason?: string) {
  if (finishReason !== 'STOP') throw new Error('Vertex nie ukończył odpowiedzi. Nie pobrano kredytów.');
  const plan = storyboardPlanSchema.parse(JSON.parse(text));
  if (plan.length !== sourceIds.length || new Set(plan.map((scene) => scene.sourceId)).size !== sourceIds.length || plan.some((scene) => !sourceIds.includes(scene.sourceId))) throw new Error('Plan nie odpowiada scenom. Nie pobrano kredytów.');
  if (plan.some((scene) => /\[\s*(?:visual|scene|image|instruction)\s*:/i.test(scene.headline))) throw new Error('Nagłówek zawiera instrukcję techniczną. Nie pobrano kredytów.');
  return sourceIds.map((id) => plan.find((scene) => scene.sourceId === id)!);
}
