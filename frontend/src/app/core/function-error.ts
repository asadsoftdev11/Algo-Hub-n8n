import { FunctionsHttpError } from '@supabase/supabase-js';

export async function functionMessage(error: unknown, fallback: string): Promise<string> {
  if (!(error instanceof FunctionsHttpError)) return fallback;
  try {
    const body = await error.context.json();
    return typeof body?.error === 'string' ? body.error : fallback;
  } catch {
    return fallback;
  }
}
