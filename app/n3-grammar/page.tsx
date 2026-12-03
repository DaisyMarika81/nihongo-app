'use client';

import { ChangeEvent, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import GrammarConnection from '@/app/components/GrammarConnection';
import { speak } from '@/lib/speak';
import {
  N3_IMPORT_EXAMPLE,
  N3Details,
  N3GrammarItem,
  N3Usage,
  getExampleHiragana,
  getExampleMeaning,
  getExampleRomaji,
  getExampleText,
  loadN3Grammar,
  mergeN3Grammar,
  parseN3Grammar,
  saveN3Grammar,
  subscribeN3Grammar,
  withIds,
} from '@/lib/n3-grammar';

/* ------------------------------ helpers ------------------------------ */

function PatternText({ pattern, className = '' }: { pattern: string; className?: string }) {
  const parts = (pattern || '').split(/([～~〜])/g);
  return (
    <span className={className}>
      {parts.map((part, i) =>
        /^[～~〜]$/.test(part) ? (
          <span key={i} className="text-amber-500 font-bold">
            {part}
          </span>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </span>
  );
}

function DetailRow({ icon, label, children }: { icon: string; label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-r-xl px-4 py-3 bg-orange-50 border-l-4 border-amber-500">
      <div className="text-sm font-bold text-gray-800">
        {icon} {label}
      </div>
      <div className="text-sm break-words mt-1 text-gray-700">{children}</div>
    </div>
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1 mt-1">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2">
          <span className="text-amber-600 shrink-0 font-bold text-sm">{i + 1}.</span>
          <span className="text-sm break-words">{item}</span>
        </li>
      ))}
    </ul>
  );
}

function ExampleBlock({
  japanese,
  hiragana,
  romaji,
  meaning,
}: {
  japanese: string;
  hiragana?: string;
  romaji?: string;
  meaning?: string;
}) {
  if (!japanese.trim()) return null;
  const hira = (hiragana || '').trim();
  const roma = (romaji || '').trim();
  const mean = (meaning || '').trim();
  return (
    <div className="space-y-1.5">
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={() => speak(japanese)}
          className="text-sm mt-0.5 shrink-0 hover:opacity-70"
          aria-label="Phát âm"
        >
          🔊
        </button>
        <span className="text-base font-semibold leading-relaxed break-words text-gray-800">{japanese}</span>
      </div>
      {hira && hira !== japanese && <div className="text-sm text-gray-500 pl-7">{hira}</div>}
      {roma && roma !== hira && <div className="text-sm italic text-gray-500 pl-7">{roma}</div>}
      {mean && <div className="text-[15px] text-gray-600 pl-7">{mean}</div>}
    </div>
  );
}

const DETAIL_FIELDS: { key: keyof N3Details; icon: string; label: string }[] = [
  { key: 'nature', icon: '💡', label: 'Bản chất' },
  { key: 'nuance', icon: '🎭', label: 'Sắc thái' },
  { key: 'exception', icon: '⚠️', label: 'Ngoại lệ' },
  { key: 'syntax_note', icon: '🔧', label: 'Cấu trúc' },
  { key: 'distinction', icon: '🔍', label: 'Phân biệt' },
  { key: 'variant_distinction', icon: '🔀', label: 'Phân biệt' },
];

const inputCls =
  'w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300';
const smallInputCls =
  'w-full px-2 py-1 border border-gray-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-indigo-300';

function download(filename: string, content: string) {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/* ------------------------------- page -------------------------------- */

export default function N3GrammarPage() {
  const [items, setItems] = useState<N3GrammarItem[]>([]);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importErrors, setImportErrors] = useState<string[]>([]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<N3GrammarItem | null>(null);
  const [draftError, setDraftError] = useState('');
  const [rawEditing, setRawEditing] = useState(false);
  const [rawText, setRawText] = useState('');
  const [rawError, setRawError] = useState('');

  const refresh = useCallback(async () => {
    try {
      setLoadError('');
      const loaded = await loadN3Grammar(true);
      setItems(loaded);
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'Không tải được ngữ pháp N3.');
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refresh();
    }, 0);
    const unsubscribe = subscribeN3Grammar(() => {
      void refresh();
    });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [refresh]);

  const flash = useCallback((message: string) => {
    setHint(message);
    window.setTimeout(() => setHint(''), 3200);
  }, []);

  async function persist(next: N3GrammarItem[], message: string) {
    setBusy(true);
    try {
      await saveN3Grammar(next);
      setItems(next);
      flash(message);
      void refresh();
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'Không lưu được.');
    } finally {
      setBusy(false);
    }
  }

  const normalizedSearch = search.trim().toLocaleLowerCase();
  const filtered = useMemo(() => {
    if (!normalizedSearch) return items;
    return items.filter((item) => {
      const haystack = [
        item.pattern,
        item.meaning,
        item.details?.nature,
        item.details?.exception,
        ...(item.usages || []).map((u) => `${u.label} ${u.meaning} ${u.pattern || ''}`),
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [items, normalizedSearch]);

  /* ------------------------- import / export ------------------------- */

  function runImport(mode: 'append' | 'replace') {
    setImportErrors([]);
    const parsed = parseN3Grammar(importText);
    if (parsed.errors.length) {
      setImportErrors(parsed.errors.slice(0, 12));
      return;
    }
    const merged = mergeN3Grammar(items, parsed.items, mode);
    const base =
      mode === 'replace'
        ? `Đã thay thế toàn bộ bằng ${merged.added} mẫu`
        : `Đã thêm ${merged.added} mẫu mới`;
    const skipped = merged.skipped ? ` (bỏ qua ${merged.skipped} mẫu trùng pattern)` : '';
    void persist(merged.items, `${base}${skipped}.`);
  }

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setImportText(await file.text());
    setImportErrors([]);
    setImportOpen(true);
    flash(`Đã đọc ${file.name}. Bấm “Thêm vào bộ” để lưu.`);
    event.target.value = '';
  }

  /* ------------------------------ editing ---------------------------- */

  function startEdit(item: N3GrammarItem) {
    setEditingId(item.id);
    setDraft(JSON.parse(JSON.stringify(item)) as N3GrammarItem);
    setDraftError('');
    setRawEditing(false);
    setRawError('');
    setExpanded((prev) => ({ ...prev, [item.id]: true }));
  }

  function startCreate() {
    const blank: N3GrammarItem = { id: '', pattern: '', meaning: '', jlpt: 'N3', connections: [], usages: [] };
    setDraft(blank);
    setDraftError('');
    setRawEditing(false);
    setRawError('');
    setEditingId('');
  }

  async function saveDraft() {
    if (!draft) return;
    const pattern = draft.pattern.trim();
    if (!pattern) {
      setDraftError('Cần nhập "pattern" (cấu trúc ngữ pháp).');
      return;
    }
    if (!draft.meaning.trim()) {
      setDraftError('Cần nhập "meaning" (nghĩa).');
      return;
    }
    const cleaned: N3GrammarItem = {
      ...draft,
      pattern,
      meaning: draft.meaning.trim(),
      connections: (draft.connections || []).filter((c) => c.type.trim()),
      usages: (draft.usages || []).filter((u) => u.label.trim() || u.meaning.trim()),
    };
    let next: N3GrammarItem[];
    if (editingId) {
      next = items.map((item) => (item.id === editingId ? { ...cleaned, id: item.id } : item));
    } else {
      next = [...items, { ...cleaned, id: '' }];
    }
    next = withIds(next);
    setEditingId(null);
    setDraft(null);
    await persist(next, editingId ? 'Đã lưu thay đổi.' : 'Đã thêm mẫu ngữ pháp mới.');
  }

  function saveDraftRaw() {
    if (!draft) return;
    const text = rawText.trim();
    // Trong ô JSON thô của 1 mẫu, cho phép dán thẳng object (không cần bọc trong [])
    let payload = text;
    try {
      const parsed: unknown = JSON.parse(text);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && !Array.isArray((parsed as { items?: unknown }).items)) {
        payload = `[${text}]`;
      }
    } catch {
      /* để parseN3Grammar trả lỗi cú pháp chi tiết */
    }
    const parsed = parseN3Grammar(payload);
    if (parsed.errors.length) {
      setRawError(parsed.errors.join(' · '));
      return;
    }
    const first = parsed.items[0];
    setDraft({ ...first, id: draft.id });
    setRawError('');
    setRawEditing(false);
    setDraftError('');
    flash('Đã áp dụng JSON vào mẫu đang sửa. Bấm “Lưu” để ghi.');
  }

  async function handleDelete(item: N3GrammarItem) {
    if (!confirm(`Xoá mẫu "${item.pattern}"?`)) return;
    await persist(
      items.filter((i) => i.id !== item.id),
      'Đã xoá mẫu ngữ pháp.'
    );
  }

  async function handleDeleteAll() {
    if (!confirm(`Xoá TẤT CẢ ${items.length} mẫu ngữ pháp N3? Không khôi phục được.`)) return;
    await persist([], 'Đã xoá toàn bộ bộ ngữ pháp N3.');
  }

  /* ------------------------------- render ---------------------------- */

  const showImport = importOpen || items.length === 0;

  if (!ready) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh]">
        <div className="w-10 h-10 border-4 border-gray-200 border-t-indigo-500 rounded-full animate-spin mb-3" />
        <p className="text-sm text-gray-400">Đang tải ngữ pháp N3…</p>
      </div>
    );
  }

  return (
    <div className="py-4 space-y-4">
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <h1 className="text-xl font-bold text-gray-800">📐 Tổng hợp ngữ pháp N3</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {items.length} mẫu ngữ pháp · import &amp; sửa bằng JSON
            {normalizedSearch ? ` · ${filtered.length} kết quả` : ''}
          </p>
        </div>
        <Link href="/more" className="text-sm text-gray-400 hover:text-gray-600 shrink-0">
          ← Khác
        </Link>
      </div>

      {loadError && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2" role="alert">
          ⚠ {loadError}
        </p>
      )}
      {hint && (
        <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2" role="status">
          ✅ {hint}
        </p>
      )}

      {/* Toolbar */}
      <div className="space-y-2">
        <div className="flex gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setImportOpen(!showImport);
              setImportErrors([]);
            }}
            className="px-3 py-2 rounded-xl text-sm font-medium text-white shadow bg-gradient-to-r from-indigo-500 to-violet-500 hover:opacity-90"
          >
            📥 Import JSON
          </button>
          <button
            type="button"
            onClick={startCreate}
            className="px-3 py-2 rounded-xl text-sm font-medium text-white shadow bg-gradient-to-r from-emerald-400 to-green-500 hover:opacity-90"
          >
            ＋ Thêm mẫu
          </button>
          <button
            type="button"
            onClick={() => download('ngu-phap-n3.json', JSON.stringify(items, null, 2))}
            disabled={items.length === 0}
            className="px-3 py-2 rounded-xl text-sm font-medium text-white shadow bg-gradient-to-r from-sky-400 to-blue-500 hover:opacity-90 disabled:opacity-40"
          >
            📤 Xuất JSON
          </button>
          <button
            type="button"
            onClick={handleDeleteAll}
            disabled={items.length === 0}
            className="px-3 py-2 rounded-xl text-sm font-medium text-red-600 border border-red-200 hover:bg-red-50 disabled:opacity-40"
          >
            🗑️ Xoá tất cả
          </button>
        </div>
        <div className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">🔍</span>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo cấu trúc, nghĩa, cách dùng…"
            className="w-full pl-9 pr-3 py-2 text-sm bg-gray-100 rounded-xl border-0 focus:ring-2 focus:ring-indigo-300 outline-none"
            aria-label="Tìm ngữ pháp N3"
          />
        </div>
      </div>

      {/* Import panel */}
      {showImport && (
        <section className="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h2 className="font-semibold text-gray-700 text-sm">📥 Import ngữ pháp N3 bằng JSON</h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setImportText(N3_IMPORT_EXAMPLE);
                  setImportErrors([]);
                }}
                className="text-xs px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-600 hover:bg-indigo-100"
              >
                Dùng mẫu
              </button>
              <label className="text-xs px-3 py-1.5 rounded-lg bg-gray-100 text-gray-600 hover:bg-gray-200 cursor-pointer">
                Chọn file .json
                <input type="file" accept="application/json,.json" onChange={readFile} className="hidden" />
              </label>
            </div>
          </div>
          <textarea
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            rows={12}
            spellCheck={false}
            placeholder="Dán mảng JSON các mẫu ngữ pháp vào đây…"
            className="w-full rounded-xl border border-gray-200 p-3 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-300 resize-y"
            aria-label="JSON ngữ pháp N3"
          />
          {importErrors.length > 0 && (
            <div className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2 space-y-1" role="alert">
              <p className="font-semibold">⚠ JSON chưa hợp lệ:</p>
              {importErrors.map((err, i) => (
                <p key={i}>• {err}</p>
              ))}
            </div>
          )}
          <div className="flex gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => runImport('append')}
              disabled={busy}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-500 text-white font-semibold shadow hover:opacity-90 disabled:opacity-50"
            >
              ➕ Thêm vào bộ hiện tại
            </button>
            <button
              type="button"
              onClick={() => runImport('replace')}
              disabled={busy}
              className="px-4 py-2.5 rounded-xl border border-indigo-200 text-indigo-600 font-semibold hover:bg-indigo-50 disabled:opacity-50"
            >
              ♻️ Thay thế toàn bộ
            </button>
          </div>
          <p className="text-[11px] text-gray-400">
            Cần tối thiểu <b>pattern</b> và <b>meaning</b> cho mỗi mẫu. Các field khác (connections, details, example, usages) là tùy chọn.
          </p>
        </section>
      )}

      {/* Empty state */}
      {items.length === 0 && (
        <div className="text-center py-10">
          <p className="text-4xl mb-3">📭</p>
          <p className="text-gray-500">Chưa có mẫu ngữ pháp N3 nào. Dán JSON ở trên rồi bấm “Thêm vào bộ hiện tại”.</p>
        </div>
      )}

      {items.length > 0 && filtered.length === 0 && (
        <div className="text-center py-10">
          <p className="text-4xl mb-3">🔍</p>
          <p className="text-gray-500">Không tìm thấy mẫu nào khớp “{search}”.</p>
        </div>
      )}

      {/* Grammar list */}
      <div className="space-y-4">
        {filtered.map((item, index) => {
          const isEditing = editingId === item.id;
          const isOpen = expanded[item.id] || isEditing;
          return (
            <article
              key={item.id || `item-${index}`}
              className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100"
            >
              {isEditing && draft ? (
                <EditorPanel
                  draft={draft}
                  setDraft={setDraft}
                  error={draftError}
                  rawEditing={rawEditing}
                  rawText={rawText}
                  rawError={rawError}
                  onToggleRaw={() => {
                    const next = !rawEditing;
                    setRawEditing(next);
                    if (next) {
                      setRawText(JSON.stringify(draft, null, 2));
                      setRawError('');
                    }
                  }}
                  setRawText={setRawText}
                  onApplyRaw={saveDraftRaw}
                  onCancel={() => {
                    setEditingId(null);
                    setDraft(null);
                  }}
                  onSave={saveDraft}
                  busy={busy}
                  isNew={!editingId}
                />
              ) : (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      {item.jlpt && (
                        <span className="inline-block text-[11px] font-bold text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-md mb-2">
                          {item.jlpt}
                        </span>
                      )}
                      {item.connections && item.connections.length > 0 ? (
                        <GrammarConnection connections={item.connections} pattern={item.pattern} index={index + 1} />
                      ) : (
                        <div className="text-lg font-bold text-indigo-600 font-mono break-words">
                          <PatternText pattern={item.pattern} />
                        </div>
                      )}
                      <div className="text-sm text-gray-800 mt-2">{item.meaning}</div>
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        className="text-xs px-2.5 py-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 border border-indigo-100"
                        aria-label={`Sửa ${item.pattern}`}
                      >
                        ✏️ Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(item)}
                        className="text-xs px-2.5 py-1.5 rounded-lg text-red-500 hover:bg-red-50 border border-red-100"
                        aria-label={`Xoá ${item.pattern}`}
                      >
                        🗑️ Xoá
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpanded((prev) => ({ ...prev, [item.id]: !isOpen }))}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-indigo-500 hover:text-indigo-700 hover:bg-indigo-50 border border-indigo-100"
                  >
                    <span className={`transition-transform ${isOpen ? 'rotate-90' : ''}`}>▸</span>
                    {isOpen ? 'Thu gọn' : 'Chi tiết'}
                  </button>

                  {isOpen && (
                    <div className="space-y-3 pt-1">
                      {item.details && (
                        <div className="space-y-3">
                          {DETAIL_FIELDS.map(({ key, icon, label }) => {
                            const value = item.details?.[key];
                            if (typeof value !== 'string' || !value.trim()) return null;
                            return (
                              <DetailRow key={key} icon={icon} label={label}>
                                {value}
                              </DetailRow>
                            );
                          })}
                          {item.details.cases && item.details.cases.length > 0 && (
                            <DetailRow icon="📋" label="Phân loại">
                              <Bullets items={item.details.cases} />
                            </DetailRow>
                          )}
                          {item.details.tense_distinction && item.details.tense_distinction.length > 0 && (
                            <DetailRow icon="⏳" label="Phân biệt thì">
                              <Bullets items={item.details.tense_distinction} />
                            </DetailRow>
                          )}
                        </div>
                      )}

                      {item.note && (
                        <div className="rounded-r-xl px-4 py-3 bg-orange-50 border-l-4 border-amber-500 text-sm text-gray-700">
                          💡 {item.note}
                        </div>
                      )}

                      {(item.usages || []).map((usage, ui) => {
                        const ex = usage.example;
                        const exText = getExampleText(ex);
                        return (
                          <div key={ui} className="bg-gray-50 rounded-xl p-4 border border-gray-100 space-y-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[11px] font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded shrink-0">
                                {usage.label}
                              </span>
                              {usage.pattern && (
                                <span className="text-xs font-mono text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded">
                                  {usage.pattern}
                                </span>
                              )}
                            </div>
                            {usage.meaning && <div className="text-sm text-gray-600">{usage.meaning}</div>}
                            {exText && (
                              <ExampleBlock
                                japanese={exText}
                                hiragana={usage.exampleHiragana || getExampleHiragana(ex)}
                                romaji={usage.exampleRomaji || getExampleRomaji(ex)}
                                meaning={usage.exampleMeaning || getExampleMeaning(ex)}
                              />
                            )}
                            {usage.note && <div className="text-sm text-gray-500">💡 {usage.note}</div>}
                          </div>
                        );
                      })}

                      {getExampleText(item.example) ? (
                        <div className="bg-gray-50 rounded-xl p-4 border border-gray-100">
                          <ExampleBlock
                            japanese={getExampleText(item.example)}
                            hiragana={item.exampleHiragana || getExampleHiragana(item.example)}
                            romaji={item.exampleRomaji || getExampleRomaji(item.example)}
                            meaning={item.exampleMeaning || getExampleMeaning(item.example)}
                          />
                        </div>
                      ) : (
                        !item.usages?.length && <div className="text-sm text-gray-400 italic">Chưa có ví dụ</div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>

      <div className="h-8" />
    </div>
  );
}

/* ----------------------------- editor panel ---------------------------- */

function EditorPanel({
  draft,
  setDraft,
  error,
  rawEditing,
  rawText,
  rawError,
  onToggleRaw,
  setRawText,
  onApplyRaw,
  onCancel,
  onSave,
  busy,
  isNew,
}: {
  draft: N3GrammarItem;
  setDraft: (value: N3GrammarItem) => void;
  error: string;
  rawEditing: boolean;
  rawText: string;
  rawError: string;
  onToggleRaw: () => void;
  setRawText: (value: string) => void;
  onApplyRaw: () => void;
  onCancel: () => void;
  onSave: () => void;
  busy: boolean;
  isNew: boolean;
}) {
  const details: N3Details = draft.details || {};
  const connections = draft.connections || [];
  const usages = draft.usages || [];
  const example = draft.example;
  const exampleIsObject = example != null && typeof example !== 'string';

  function patch(next: Partial<N3GrammarItem>) {
    setDraft({ ...draft, ...next });
  }

  function patchDetails(next: Partial<N3Details>) {
    const merged = { ...details, ...next };
    (Object.keys(merged) as (keyof N3Details)[]).forEach((key) => {
      const value = merged[key];
      if (Array.isArray(value) ? value.length === 0 : !value) delete merged[key];
    });
    patch({ details: Object.keys(merged).length ? merged : undefined });
  }

  const detailTextFields: { key: keyof N3Details; label: string; placeholder: string }[] = [
    { key: 'nature', label: 'Bản chất', placeholder: 'Diễn tả…' },
    { key: 'nuance', label: 'Sắc thái', placeholder: '' },
    { key: 'exception', label: 'Ngoại lệ', placeholder: 'Không dùng cho…' },
    { key: 'syntax_note', label: 'Cấu trúc', placeholder: '' },
    { key: 'distinction', label: 'Phân biệt', placeholder: '' },
    { key: 'variant_distinction', label: 'Phân biệt (biến thể)', placeholder: '' },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-gray-700">{isNew ? '➕ Thêm mẫu ngữ pháp' : '✏️ Sửa mẫu ngữ pháp'}</h3>
        <button
          type="button"
          onClick={onToggleRaw}
          className={`text-xs px-2.5 py-1.5 rounded-lg border ${
            rawEditing ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
          }`}
        >
          {rawEditing ? '← Về dạng form' : '{ } Sửa JSON thô'}
        </button>
      </div>

      {rawEditing ? (
        <div className="space-y-2">
          <textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            rows={14}
            spellCheck={false}
            className="w-full rounded-xl border border-gray-200 p-3 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-300"
            aria-label="JSON thô của mẫu"
          />
          {rawError && <p className="text-xs text-red-600">⚠ {rawError}</p>}
          <button
            type="button"
            onClick={onApplyRaw}
            className="text-xs px-3 py-2 rounded-lg bg-indigo-500 text-white font-medium hover:bg-indigo-600"
          >
            Áp dụng JSON
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr,6rem] gap-2">
            <input
              value={draft.pattern}
              onChange={(e) => patch({ pattern: e.target.value })}
              className={`${inputCls} font-mono`}
              placeholder="Pattern, ví dụ: ～ことにしている"
              aria-label="Pattern"
            />
            <input
              value={draft.jlpt || ''}
              onChange={(e) => patch({ jlpt: e.target.value })}
              className={inputCls}
              placeholder="N3"
              aria-label="JLPT"
            />
          </div>
          <input
            value={draft.meaning}
            onChange={(e) => patch({ meaning: e.target.value })}
            className={inputCls}
            placeholder="Meaning — nghĩa tiếng Việt"
            aria-label="Meaning"
          />

          {/* Connections */}
          <div className="rounded-xl border border-gray-200 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-600">Cấu trúc (connections)</span>
              <button
                type="button"
                onClick={() => patch({ connections: [...connections, { type: '', note: '' }] })}
                className="text-xs px-2 py-1 rounded bg-indigo-50 text-indigo-600 hover:bg-indigo-100"
              >
                + Thêm
              </button>
            </div>
            {connections.length === 0 && <p className="text-[11px] text-gray-400">Chưa có. Ví dụ: V-る / V-ない</p>}
            {connections.map((conn, ci) => (
              <div key={ci} className="flex gap-2 items-center">
                <input
                  value={conn.type}
                  onChange={(e) => {
                    const next = [...connections];
                    next[ci] = { ...next[ci], type: e.target.value };
                    patch({ connections: next });
                  }}
                  className={`${smallInputCls} font-mono`}
                  placeholder="V-る"
                  aria-label="Connection type"
                />
                <input
                  value={conn.note || ''}
                  onChange={(e) => {
                    const next = [...connections];
                    next[ci] = { ...next[ci], note: e.target.value };
                    patch({ connections: next });
                  }}
                  className={smallInputCls}
                  placeholder="note (tùy chọn)"
                  aria-label="Connection note"
                />
                <button
                  type="button"
                  onClick={() => patch({ connections: connections.filter((_, i) => i !== ci) })}
                  className="text-xs text-red-400 hover:text-red-600 shrink-0"
                  aria-label="Xoá connection"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>

          {/* Details */}
          <details className="rounded-xl border border-gray-200" open>
            <summary className="px-3 py-2 text-xs font-semibold text-gray-600 cursor-pointer hover:bg-gray-50 rounded-xl">
              Chi tiết (details)
            </summary>
            <div className="p-3 pt-0 space-y-2 border-t border-gray-100 mt-2">
              {detailTextFields.map(({ key, label, placeholder }) => (
                <label key={key} className="block">
                  <span className="text-[11px] text-gray-500">{label}</span>
                  <textarea
                    value={typeof details[key] === 'string' ? (details[key] as string) : ''}
                    onChange={(e) => patchDetails({ [key]: e.target.value } as Partial<N3Details>)}
                    rows={1}
                    className={`${smallInputCls} resize-y`}
                    placeholder={placeholder}
                    aria-label={label}
                  />
                </label>
              ))}
              <label className="block">
                <span className="text-[11px] text-gray-500">Phân biệt thì (mỗi dòng 1 ý)</span>
                <textarea
                  value={(details.tense_distinction || []).join('\n')}
                  onChange={(e) => patchDetails({ tense_distinction: e.target.value.split('\n').filter((s) => s.trim()) })}
                  rows={3}
                  className={`${smallInputCls} resize-y`}
                  aria-label="Phân biệt thì"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-gray-500">Phân loại / cases (mỗi dòng 1 ý)</span>
                <textarea
                  value={(details.cases || []).join('\n')}
                  onChange={(e) => patchDetails({ cases: e.target.value.split('\n').filter((s) => s.trim()) })}
                  rows={2}
                  className={`${smallInputCls} resize-y`}
                  aria-label="Phân loại"
                />
              </label>
            </div>
          </details>

          {/* Example */}
          <div className="rounded-xl border border-gray-200 p-3 space-y-2">
            <span className="text-xs font-semibold text-gray-600">Ví dụ chính (example)</span>
            <textarea
              value={typeof example === 'string' ? example : example?.japanese || ''}
              onChange={(e) => patch({ example: e.target.value })}
              rows={2}
              className={`${smallInputCls} resize-y`}
              placeholder="毎日、寝る前に…"
              aria-label="Example Japanese"
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                value={draft.exampleHiragana || (exampleIsObject ? getExampleHiragana(example) : '')}
                onChange={(e) => patch({ exampleHiragana: e.target.value })}
                className={smallInputCls}
                placeholder="Hiragana"
                aria-label="Example hiragana"
              />
              <input
                value={draft.exampleRomaji || (exampleIsObject ? getExampleRomaji(example) : '')}
                onChange={(e) => patch({ exampleRomaji: e.target.value })}
                className={smallInputCls}
                placeholder="Romaji"
                aria-label="Example romaji"
              />
              <input
                value={draft.exampleMeaning || (exampleIsObject ? getExampleMeaning(example) : '')}
                onChange={(e) => patch({ exampleMeaning: e.target.value })}
                className={smallInputCls}
                placeholder="Nghĩa tiếng Việt"
                aria-label="Example meaning"
              />
            </div>
          </div>

          <input
            value={draft.note || ''}
            onChange={(e) => patch({ note: e.target.value })}
            className={inputCls}
            placeholder="Ghi chú (tùy chọn)"
            aria-label="Note"
          />

          {/* Usages */}
          <details className="rounded-xl border border-gray-200">
            <summary className="px-3 py-2 text-xs font-semibold text-gray-600 cursor-pointer hover:bg-gray-50 rounded-xl">
              Cách dùng (usages) — {usages.length}
            </summary>
            <div className="p-3 pt-0 space-y-3 border-t border-gray-100 mt-2">
              {usages.map((usage, ui) => (
                <div key={ui} className="space-y-1.5 p-2 bg-gray-50 rounded-lg relative">
                  <button
                    type="button"
                    onClick={() => patch({ usages: usages.filter((_, i) => i !== ui) })}
                    className="absolute top-1 right-1 text-[10px] text-red-400 hover:text-red-600"
                    aria-label="Xoá cách dùng"
                  >
                    ✕
                  </button>
                  <input
                    value={usage.label}
                    onChange={(e) => {
                      const next = [...usages];
                      next[ui] = { ...next[ui], label: e.target.value };
                      patch({ usages: next });
                    }}
                    className={`${smallInputCls} font-medium`}
                    placeholder="Cách dùng 1"
                    aria-label="Usage label"
                  />
                  <input
                    value={usage.meaning}
                    onChange={(e) => {
                      const next = [...usages];
                      next[ui] = { ...next[ui], meaning: e.target.value };
                      patch({ usages: next });
                    }}
                    className={smallInputCls}
                    placeholder="Nghĩa của cách dùng"
                    aria-label="Usage meaning"
                  />
                  <input
                    value={usage.pattern || ''}
                    onChange={(e) => {
                      const next = [...usages];
                      next[ui] = { ...next[ui], pattern: e.target.value };
                      patch({ usages: next });
                    }}
                    className={`${smallInputCls} font-mono`}
                    placeholder="Pattern riêng (V-る + ことにしている)"
                    aria-label="Usage pattern"
                  />
                  <textarea
                    value={getExampleText(usage.example)}
                    onChange={(e) => {
                      const next = [...usages];
                      next[ui] = { ...next[ui], example: e.target.value };
                      patch({ usages: next });
                    }}
                    rows={2}
                    className={`${smallInputCls} resize-y`}
                    placeholder="Ví dụ tiếng Nhật"
                    aria-label="Usage example"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                    <input
                      value={usage.exampleHiragana || getExampleHiragana(usage.example)}
                      onChange={(e) => {
                        const next = [...usages];
                        next[ui] = { ...next[ui], exampleHiragana: e.target.value };
                        patch({ usages: next });
                      }}
                      className={smallInputCls}
                      placeholder="Hiragana"
                      aria-label="Usage hiragana"
                    />
                    <input
                      value={usage.exampleRomaji || getExampleRomaji(usage.example)}
                      onChange={(e) => {
                        const next = [...usages];
                        next[ui] = { ...next[ui], exampleRomaji: e.target.value };
                        patch({ usages: next });
                      }}
                      className={smallInputCls}
                      placeholder="Romaji"
                      aria-label="Usage romaji"
                    />
                    <input
                      value={usage.exampleMeaning || getExampleMeaning(usage.example)}
                      onChange={(e) => {
                        const next = [...usages];
                        next[ui] = { ...next[ui], exampleMeaning: e.target.value };
                        patch({ usages: next });
                      }}
                      className={smallInputCls}
                      placeholder="Nghĩa"
                      aria-label="Usage meaning example"
                    />
                  </div>
                  <input
                    value={usage.note || ''}
                    onChange={(e) => {
                      const next = [...usages];
                      next[ui] = { ...next[ui], note: e.target.value };
                      patch({ usages: next });
                    }}
                    className={smallInputCls}
                    placeholder="Ghi chú"
                    aria-label="Usage note"
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() => patch({ usages: [...usages, { label: `Cách dùng ${usages.length + 1}`, meaning: '' } as N3Usage] })}
                className="text-xs px-3 py-1.5 bg-indigo-100 text-indigo-600 rounded-lg hover:bg-indigo-200"
              >
                + Thêm cách dùng
              </button>
            </div>
          </details>
        </>
      )}

      {error && <p className="text-xs text-red-600" role="alert">⚠ {error}</p>}

      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={onSave}
          disabled={busy}
          className="px-4 py-2 rounded-xl bg-emerald-500 text-white text-sm font-semibold hover:bg-emerald-600 disabled:opacity-50"
        >
          💾 Lưu
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-xl bg-gray-200 text-gray-600 text-sm font-medium hover:bg-gray-300"
        >
          Hủy
        </button>
      </div>
    </div>
  );
}
