'use client';

import { ImportedFlashcard, ImportedFlashcardType, loadImportedFlashcards, parseImportedFlashcards } from './imported-flashcards';
import { supabase } from './supabase';

export type FlashcardSession = {
  id: string;
  name: string;
  createdAt: number;
  cards: ImportedFlashcard[];
};

const SESSIONS_KEY = 'nihongo_flashcard_sessions_v1';
const ACTIVE_SESSION_KEY = 'nihongo_active_flashcard_session_v1';
const TABLE = 'flashcard_sessions';
type SessionRow = { id: string; name: string; created_at: number; cards: ImportedFlashcard[] };

function fromRow(row: SessionRow): FlashcardSession {
  return { id: row.id, name: row.name, createdAt: row.created_at, cards: Array.isArray(row.cards) ? row.cards : [] };
}

function toRow(session: FlashcardSession): SessionRow {
  return { id: session.id, name: session.name, created_at: session.createdAt, cards: session.cards };
}

function reportCloudError(error: { message: string }) {
  console.error('[flashcard-sessions] Supabase error:', error.message);
}

export function subscribeToSessions(onChange: () => void) {
  const channel = supabase.channel('shared-n3-flashcard-sessions')
    .on('postgres_changes', { event: '*', schema: 'public', table: TABLE }, onChange)
    .subscribe();
  return () => { void supabase.removeChannel(channel); };
}

export function refreshSessions(): Promise<FlashcardSession[]> {
  return loadSessions(true);
}

function defaultSession(): FlashcardSession {
  return { id: `session-${Date.now()}`, name: 'Session 1', createdAt: Date.now(), cards: [] };
}

export function loadSessions(forceRemote = false): Promise<FlashcardSession[]> {
  if (typeof window === 'undefined') return Promise.resolve([]);
  if (!forceRemote) {
    try {
      const cached = localStorage.getItem(SESSIONS_KEY);
      if (cached) {
        const sessions = JSON.parse(cached) as FlashcardSession[];
        if (Array.isArray(sessions) && sessions.length > 0) {
          void loadSessions(true);
          return Promise.resolve(sessions);
        }
      }
    } catch { /* recover from an invalid local cache by loading the shared collection */ }
  }
  return Promise.resolve(supabase.from(TABLE).select('id,name,created_at,cards').order('created_at', { ascending: true }))
    .then(({ data, error }) => {
      if (error) { reportCloudError(error); throw new Error(`Không tải được flashcard từ Supabase: ${error.message}`); }
      const sessions = (data as SessionRow[]).map(fromRow);
      if (sessions.length === 0) {
        const legacy = loadImportedFlashcards();
        const first = { ...defaultSession(), cards: legacy };
        return supabase.from(TABLE).insert(toRow(first)).select('id,name,created_at,cards').single()
          .then(({ data: inserted, error: insertError }) => {
            if (insertError) { reportCloudError(insertError); throw new Error(`Không tạo được session dùng chung: ${insertError.message}`); }
            const migrated = [fromRow(inserted as SessionRow)];
            saveSessions(migrated);
            return migrated;
          });
      }
      saveSessions(sessions);
      return sessions;
    });
}

export function saveSessions(sessions: FlashcardSession[]): void {
  if (typeof window !== 'undefined') localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
}

export function getActiveSessionId(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(ACTIVE_SESSION_KEY);
}

export function setActiveSessionId(id: string): void {
  if (typeof window !== 'undefined') localStorage.setItem(ACTIVE_SESSION_KEY, id);
}

export async function createSession(name?: string): Promise<FlashcardSession> {
  const sessions = await loadSessions(true);
  const session: FlashcardSession = {
    id: `session-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: name?.trim() || `Session ${sessions.length + 1}`,
    createdAt: Date.now(),
    cards: [],
  };
  const { data, error } = await supabase.from(TABLE).insert(toRow(session)).select('id,name,created_at,cards').single();
  if (error) { reportCloudError(error); throw new Error(`Không tạo được session: ${error.message}`); }
  const created = fromRow(data as SessionRow);
  setActiveSessionId(created.id);
  await loadSessions(true);
  return created;
}

export async function getActiveSession(sessions?: FlashcardSession[]): Promise<FlashcardSession | undefined> {
  const loaded = sessions ?? await loadSessions();
  const activeId = getActiveSessionId();
  return loaded.find((session) => session.id === activeId) || loaded[0];
}

export async function importCardsIntoSession(json: string, type: ImportedFlashcardType, sessionId: string) {
  const incoming = parseImportedFlashcards(json, type);
  const sessions = await loadSessions(true);
  const target = sessions.find((session) => session.id === sessionId);
  if (!target) throw new Error('Không tìm thấy session đang chọn.');
  const keys = new Set(target.cards.map((card) => `${card.type}:${card.kanji}:${card.hiragana}`));
  const fresh = incoming.filter((card) => !keys.has(`${card.type}:${card.kanji}:${card.hiragana}`));
  if (fresh.length) {
    const updated = { ...target, cards: [...target.cards, ...fresh] };
    const { data, error } = await supabase.from(TABLE).update({ cards: updated.cards, updated_at: new Date().toISOString() }).eq('id', sessionId).select('id');
    if (error) { reportCloudError(error); throw new Error(`Không lưu được flashcard: ${error.message}`); }
    if (!data?.length) throw new Error('Không lưu được flashcard: Supabase không cập nhật bản ghi (kiểm tra quyền RLS).');
  }
  await loadSessions(true);
  return { incoming, fresh };
}

export async function removeCardsFromSession(sessionId: string, type?: ImportedFlashcardType): Promise<void> {
  const sessions = await loadSessions(true);
  const target = sessions.find((session) => session.id === sessionId);
  if (!target) return;
  const cards = type ? target.cards.filter((card) => card.type !== type) : [];
  const { data, error } = await supabase.from(TABLE).update({ cards, updated_at: new Date().toISOString() }).eq('id', sessionId).select('id');
  if (error) { reportCloudError(error); throw new Error(`Không xoá được flashcard: ${error.message}`); }
  if (!data?.length) throw new Error('Không xoá được flashcard: Supabase không cập nhật bản ghi (kiểm tra quyền RLS).');
  await loadSessions(true);
}

export async function updateSession(sessionId: string, cards: ImportedFlashcard[]): Promise<void> {
  const { data, error } = await supabase.from(TABLE).update({ cards, updated_at: new Date().toISOString() }).eq('id', sessionId).select('id');
  if (error) { reportCloudError(error); throw new Error(`Không cập nhật được session: ${error.message}`); }
  if (!data?.length) throw new Error('Không cập nhật được session: Supabase không cập nhật bản ghi (kiểm tra quyền RLS).');
  await loadSessions(true);
}

export async function deleteSession(sessionId: string): Promise<void> {
  const { data, error } = await supabase.from(TABLE).delete().eq('id', sessionId).select('id');
  if (error) { reportCloudError(error); throw new Error(`Không xoá được session: ${error.message}`); }
  if (!data?.length) throw new Error('Không xoá được session: Supabase không xoá bản ghi (kiểm tra quyền RLS).');
  setActiveSessionId('');
  await loadSessions(true);
}
