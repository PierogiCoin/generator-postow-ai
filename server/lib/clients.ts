import { GoogleGenerativeAI } from '@google/generative-ai';
import LumaAI from 'lumaai';
import Replicate from 'replicate';
import { initCostTracker, costTracker } from '../costTracking';
import { loadEnv } from '../config/env';
import { supabase } from '../supabase';

const env = loadEnv();

export const apiKey = env.GOOGLE_API_KEY;
export const genAI = new GoogleGenerativeAI(env.GOOGLE_API_KEY);

export const luma = env.LUMA_API_KEY ? new LumaAI({ authToken: env.LUMA_API_KEY }) : null;
export const replicate = env.REPLICATE_API_TOKEN
  ? new Replicate({ auth: env.REPLICATE_API_TOKEN })
  : null;

export { supabase };

initCostTracker(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY);

export { costTracker };
