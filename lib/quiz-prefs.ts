import { supabase } from './supabase';

// Quiz preferences synced across browsers, per account.
// Stored like the other app settings: a reserved session_data row (9997 / flashcard)
// whose items is { [username]: QuizPrefs }.
const PREFS_ROW = { session_num: 9997, type: 'flashcard' } as const;

export type QuizPrefs = {
  hiddenLevels?: string[];
  showViMeaning?: boolean;
};

async function readAll(): Promise<Record<string, QuizPrefs>> {
  const { data } = await supabase
    .from('session_data')
    .select('items')
    .eq('session_num', PREFS_ROW.session_num)
    .eq('type', PREFS_ROW.type)
    .maybeSingle();
  const items = data?.items;
  return items && typeof items === 'object' && !Array.isArray(items) ? (items as Record<string, QuizPrefs>) : {};
}

export async function getQuizPrefs(username: string): Promise<QuizPrefs> {
  return (await readAll())[username] ?? {};
}

export async function saveQuizPrefs(username: string, patch: QuizPrefs): Promise<void> {
  const all = await readAll();
  all[username] = { ...all[username], ...patch };
  const { error } = await supabase
    .from('session_data')
    .upsert({ ...PREFS_ROW, items: all, updated_at: new Date().toISOString() }, { onConflict: 'session_num,type' });
  if (error) throw error;
}
