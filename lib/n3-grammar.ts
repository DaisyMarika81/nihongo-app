'use client';

import { supabase } from './supabase';

/**
 * Ngữ pháp N3 — bộ tổng hợp dùng chung, import/sửa bằng JSON.
 * Lưu trong bảng Supabase `n3_grammar` (1 bản ghi duy nhất, items là mảng JSONB)
 * kèm cache localStorage để mở app là thấy ngay.
 */

export type N3Connection = { type: string; note?: string };

export type N3Example = {
  japanese: string;
  romaji?: string;
  hiragana?: string;
  vietnamese?: string;
};

export type N3Details = {
  nature?: string;
  nuance?: string;
  exception?: string;
  syntax_note?: string;
  cases?: string[];
  tense_distinction?: string[];
  distinction?: string;
  variant_distinction?: string;
};

export type N3Usage = {
  label: string;
  meaning: string;
  pattern?: string;
  example?: string | N3Example;
  exampleMeaning?: string;
  exampleRomaji?: string;
  exampleHiragana?: string;
  note?: string;
};

export type N3GrammarItem = {
  id: string;
  pattern: string;
  connections?: N3Connection[];
  meaning: string;
  details?: N3Details;
  example?: string | N3Example;
  exampleRomaji?: string;
  exampleHiragana?: string;
  exampleMeaning?: string;
  note?: string;
  jlpt?: string;
  usages?: N3Usage[];
};

const TABLE = 'n3_grammar';
const ROW_ID = 'n3-grammar';
const CACHE_KEY = 'nihongo_n3_grammar_v1';
const CHANNEL = 'shared-n3-grammar';

/* ------------------------------------------------------------------ */
/* Example helpers (hỗ trợ cả dạng string và dạng object)              */
/* ------------------------------------------------------------------ */

export function getExampleText(ex: string | N3Example | null | undefined): string {
  if (ex == null) return '';
  return typeof ex === 'string' ? ex : ex.japanese || '';
}

export function getExampleRomaji(ex: string | N3Example | null | undefined): string {
  return ex == null || typeof ex === 'string' ? '' : ex.romaji || '';
}

export function getExampleHiragana(ex: string | N3Example | null | undefined): string {
  return ex == null || typeof ex === 'string' ? '' : ex.hiragana || '';
}

export function getExampleMeaning(ex: string | N3Example | null | undefined): string {
  return ex == null || typeof ex === 'string' ? '' : ex.vietnamese || '';
}

/* ------------------------------------------------------------------ */
/* Chuẩn hoá + validate                                                */
/* ------------------------------------------------------------------ */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function strArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((v) => (typeof v === 'string' ? v.trim() : '')).filter(Boolean);
}

/** "～ことにしている" → "ことにしている" (dùng để so trùng) */
export function patternKey(pattern: string): string {
  return (pattern || '')
    .replace(/[～~〜\s　＋+]/g, '')
    .toLocaleLowerCase();
}

function slugify(pattern: string, index: number): string {
  const slug = (pattern || '')
    .replace(/[～~〜\s　＋+]/g, '')
    .replace(/[^\p{L}\p{N}ー]/gu, '')
    .slice(0, 60);
  return slug || `n3-${index}`;
}

function normalizeConnections(value: unknown): N3Connection[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(isRecord)
    .map((c) => ({ type: str(c.type), note: str(c.note) || undefined }))
    .filter((c) => c.type);
}

function normalizeDetails(value: unknown): N3Details | undefined {
  if (!isRecord(value)) return undefined;
  const details: N3Details = {
    nature: str(value.nature) || undefined,
    nuance: str(value.nuance) || undefined,
    exception: str(value.exception) || undefined,
    syntax_note: str(value.syntax_note) || undefined,
    distinction: str(value.distinction) || undefined,
    variant_distinction: str(value.variant_distinction) || undefined,
  };
  const cases = strArray(value.cases);
  if (cases.length) details.cases = cases;
  const tense = strArray(value.tense_distinction);
  if (tense.length) details.tense_distinction = tense;
  const hasAny = Object.values(details).some((v) => (Array.isArray(v) ? v.length : Boolean(v)));
  return hasAny ? details : undefined;
}

function normalizeExample(value: unknown): string | N3Example | undefined {
  if (typeof value === 'string') return value.trim() || undefined;
  if (isRecord(value)) {
    const japanese = str(value.japanese);
    if (!japanese) return undefined;
    const example: N3Example = { japanese };
    const romaji = str(value.romaji);
    const hiragana = str(value.hiragana);
    const vietnamese = str(value.vietnamese);
    if (romaji) example.romaji = romaji;
    if (hiragana) example.hiragana = hiragana;
    if (vietnamese) example.vietnamese = vietnamese;
    return example;
  }
  return undefined;
}

function normalizeUsages(value: unknown): N3Usage[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((u, i) => {
    const usage: N3Usage = {
      label: str(u.label) || `Cách dùng ${i + 1}`,
      meaning: str(u.meaning),
    };
    const pattern = str(u.pattern);
    if (pattern) usage.pattern = pattern;
    const example = normalizeExample(u.example);
    if (example) usage.example = example;
    const exampleMeaning = str(u.exampleMeaning);
    const exampleRomaji = str(u.exampleRomaji);
    const exampleHiragana = str(u.exampleHiragana);
    if (exampleMeaning) usage.exampleMeaning = exampleMeaning;
    if (exampleRomaji) usage.exampleRomaji = exampleRomaji;
    if (exampleHiragana) usage.exampleHiragana = exampleHiragana;
    const note = str(u.note);
    if (note) usage.note = note;
    return usage;
  });
}

/** Chuẩn hoá 1 item thô thành N3GrammarItem (không sinh id). */
function normalizeItem(raw: Record<string, unknown>): N3GrammarItem {
  const item: N3GrammarItem = {
    id: '',
    pattern: str(raw.pattern),
    meaning: str(raw.meaning),
  };
  const jlpt = str(raw.jlpt);
  item.jlpt = jlpt || 'N3';
  const connections = normalizeConnections(raw.connections);
  if (connections.length) item.connections = connections;
  const details = normalizeDetails(raw.details);
  if (details) item.details = details;
  const example = normalizeExample(raw.example);
  if (example) item.example = example;
  const exampleRomaji = str(raw.exampleRomaji);
  const exampleHiragana = str(raw.exampleHiragana);
  const exampleMeaning = str(raw.exampleMeaning);
  if (exampleRomaji) item.exampleRomaji = exampleRomaji;
  if (exampleHiragana) item.exampleHiragana = exampleHiragana;
  if (exampleMeaning) item.exampleMeaning = exampleMeaning;
  const note = str(raw.note);
  if (note) item.note = note;
  const usages = normalizeUsages(raw.usages);
  if (usages.length) item.usages = usages;
  return item;
}

/** Validate + gán id ổn định cho mảng item. */
export function withIds(items: N3GrammarItem[], ignoreIds = false): N3GrammarItem[] {
  const used = new Set<string>();
  return items.map((item, i) => {
    let id = ignoreIds ? '' : item.id;
    if (!id || used.has(id)) id = slugify(item.pattern, i + 1);
    let candidate = id;
    let n = 2;
    while (used.has(candidate)) {
      candidate = `${id}-${n}`;
      n += 1;
    }
    used.add(candidate);
    return { ...item, id: candidate };
  });
}

export type ParseResult = {
  items: N3GrammarItem[];
  errors: string[];
};

/**
 * Parse JSON do người dùng dán/upload.
 * Chấp nhận: mảng item, hoặc object { items: [...] }.
 * Trả về danh sách lỗi có số thứ tự để người dùng sửa được.
 */
export function parseN3Grammar(json: string): ParseResult {
  const errors: string[] = [];
  const text = (json || '').trim();
  if (!text) return { items: [], errors: ['Chưa có nội dung JSON.'] };

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (cause) {
    return { items: [], errors: [`JSON không hợp lệ: ${cause instanceof Error ? cause.message : 'lỗi cú pháp'}`] };
  }

  let list: unknown[];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (isRecord(parsed) && Array.isArray(parsed.items)) {
    list = parsed.items;
  } else {
    return { items: [], errors: ['JSON phải là một mảng các mẫu ngữ pháp (hoặc { "items": [...] }).'] };
  }

  if (list.length === 0) return { items: [], errors: ['Mảng JSON đang trống.'] };

  const items: N3GrammarItem[] = [];
  list.forEach((raw, i) => {
    const at = `Mục #${i + 1}`;
    if (!isRecord(raw)) {
      errors.push(`${at}: phải là một object { pattern, meaning, ... }.`);
      return;
    }
    const item = normalizeItem(raw);
    if (!item.pattern) {
      errors.push(`${at}: thiếu "pattern".`);
      return;
    }
    if (!item.meaning) {
      errors.push(`${at}: thiếu "meaning".`);
      return;
    }
    items.push(item);
  });

  return { items: withIds(items), errors };
}

/* ------------------------------------------------------------------ */
/* Repository (Supabase + cache localStorage + realtime)               */
/* ------------------------------------------------------------------ */

function readCache(): N3GrammarItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const cached = localStorage.getItem(CACHE_KEY);
    if (!cached) return [];
    const parsed = JSON.parse(cached) as unknown;
    if (Array.isArray(parsed)) return parsed as N3GrammarItem[];
  } catch {
    /* cache hỏng → bỏ qua, tải từ remote */
  }
  return [];
}

function writeCache(items: N3GrammarItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(items));
  } catch {
    /* hết dung lượng localStorage → bỏ qua */
  }
}

export async function loadN3Grammar(forceRemote = false): Promise<N3GrammarItem[]> {
  if (typeof window === 'undefined') return [];

  if (!forceRemote) {
    const cached = readCache();
    if (cached.length > 0) {
      void loadN3Grammar(true);
      return cached;
    }
  }

  const { data, error } = await supabase.from(TABLE).select('items').eq('id', ROW_ID).maybeSingle();
  if (error) {
    throw new Error(`Không tải được ngữ pháp N3 từ Supabase: ${error.message}`);
  }
  const raw = (data as { items?: unknown } | null)?.items;
  const items = Array.isArray(raw) ? withIds(raw as N3GrammarItem[]) : [];
  writeCache(items);
  return items;
}

export async function saveN3Grammar(items: N3GrammarItem[]): Promise<void> {
  const payload = withIds(items);
  const { data, error } = await supabase
    .from(TABLE)
    .upsert({ id: ROW_ID, items: payload, updated_at: new Date().toISOString() }, { onConflict: 'id' })
    .select('id');
  if (error) {
    throw new Error(`Không lưu được ngữ pháp N3: ${error.message}`);
  }
  if (!data?.length) {
    throw new Error('Không lưu được ngữ pháp N3: Supabase không cập nhật bản ghi (kiểm tra quyền RLS).');
  }
  writeCache(payload);
}

export function subscribeN3Grammar(onChange: () => void): () => void {
  const channel = supabase
    .channel(CHANNEL)
    .on('postgres_changes', { event: '*', schema: 'public', table: TABLE }, onChange)
    .subscribe();
  return () => {
    void supabase.removeChannel(channel);
  };
}

export type ImportMode = 'append' | 'replace';

/** Gộp JSON import vào bộ hiện tại, bỏ trùng theo pattern. */
export function mergeN3Grammar(
  existing: N3GrammarItem[],
  incoming: N3GrammarItem[],
  mode: ImportMode
): { items: N3GrammarItem[]; added: number; skipped: number } {
  if (mode === 'replace') {
    return { items: withIds(incoming), added: incoming.length, skipped: 0 };
  }
  const keys = new Set(existing.map((item) => patternKey(item.pattern)));
  const fresh = incoming.filter((item) => {
    const key = patternKey(item.pattern);
    if (!key || keys.has(key)) return false;
    keys.add(key);
    return true;
  });
  return { items: withIds([...existing, ...fresh]), added: fresh.length, skipped: incoming.length - fresh.length };
}

/** Mẫu JSON hiển thị trong UI (đúng định dạng import). */
export const N3_IMPORT_EXAMPLE = `[
  {
    "pattern": "～ことにしている",
    "connections": [
      { "type": "V-る", "note": "" },
      { "type": "V-ない", "note": "" }
    ],
    "meaning": "Cố gắng/Quyết tâm (thói quen chủ quan)",
    "details": {
      "nature": "Diễn tả thói quen mang tính CHỦ QUAN do ý chí bản thân tự đặt ra",
      "exception": "Không dùng cho thói quen hiển nhiên/tự nhiên",
      "tense_distinction": [
        "「～ことにする」: Quyết định ngay tại thời điểm nói",
        "「～ことにした」: Nhấn mạnh thời điểm đã quyết định",
        "「～ことにしている」: Hành động đã thành thói quen"
      ]
    },
    "example": {
      "japanese": "毎日、寝る前に、リキアプリでのビデオを見ることにしている。",
      "romaji": "Mainichi, neru mae ni, riki apuri de no bideo wo miru koto ni shite iru.",
      "hiragana": "まいにち、ねるまえに、りきあぷりでのびでおをみることことにしている。",
      "vietnamese": "Mỗi ngày, trước khi ngủ, tôi đều xem video trên Riki."
    },
    "usages": [
      {
        "label": "Cách dùng 1",
        "meaning": "Hành động có chủ ý trở thành thói quen",
        "pattern": "V-る + ことにしている",
        "example": "毎日、ジョギングをすることにしている。",
        "exampleMeaning": "Tôi đặt quyết tâm chạy bộ mỗi ngày.",
        "note": "Thường dùng với động từ chỉ hành động có chủ đích"
      }
    ]
  }
]`;
