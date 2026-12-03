-- Shared N3 flashcard sets. The public anon policy is intentionally writable:
-- anyone who can access the app can add, edit, or delete shared cards.
CREATE TABLE IF NOT EXISTS public.flashcard_sessions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  cards JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.flashcard_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read shared flashcard sessions" ON public.flashcard_sessions;
CREATE POLICY "Public can read shared flashcard sessions"
  ON public.flashcard_sessions FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public can insert shared flashcard sessions" ON public.flashcard_sessions;
CREATE POLICY "Public can insert shared flashcard sessions"
  ON public.flashcard_sessions FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Public can update shared flashcard sessions" ON public.flashcard_sessions;
CREATE POLICY "Public can update shared flashcard sessions"
  ON public.flashcard_sessions FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public can delete shared flashcard sessions" ON public.flashcard_sessions;
CREATE POLICY "Public can delete shared flashcard sessions"
  ON public.flashcard_sessions FOR DELETE TO anon, authenticated USING (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.flashcard_sessions TO anon, authenticated;
