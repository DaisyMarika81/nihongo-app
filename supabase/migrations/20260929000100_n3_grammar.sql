-- N3 grammar collection (tổng hợp ngữ pháp thi N3).
-- Shared collection in the same style as session_data / flashcard_sessions:
-- this app uses local auth (localStorage) and a the public anon policy is
-- intentionally writable so the admin device can import/edit without a server.

CREATE TABLE IF NOT EXISTS public.n3_grammar (
  id TEXT PRIMARY KEY,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.n3_grammar ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read n3 grammar" ON public.n3_grammar;
CREATE POLICY "Public can read n3 grammar"
  ON public.n3_grammar FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public can insert n3 grammar" ON public.n3_grammar;
CREATE POLICY "Public can insert n3 grammar"
  ON public.n3_grammar FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Public can update n3 grammar" ON public.n3_grammar;
CREATE POLICY "Public can update n3 grammar"
  ON public.n3_grammar FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public can delete n3 grammar" ON public.n3_grammar;
CREATE POLICY "Public can delete n3 grammar"
  ON public.n3_grammar FOR DELETE TO anon, authenticated USING (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.n3_grammar TO anon, authenticated;

-- Ensure the single collection row exists.
INSERT INTO public.n3_grammar (id, items)
VALUES ('n3-grammar', '[]'::jsonb)
ON CONFLICT (id) DO NOTHING;
