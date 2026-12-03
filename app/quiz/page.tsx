'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import QuizCard from '../components/QuizCard';
import { getQuizSets, saveQuizSet, updateQuizSet, deleteQuizSet, reorderQuizSets, getQuizOrder, type QuizSet } from '../../lib/quiz-sets';
import { useAuth } from '@/lib/auth';
import { getQuizPrefs, saveQuizPrefs } from '@/lib/quiz-prefs';
import { hiragana } from '../../data/hiragana';
import { katakana } from '../../data/katakana';
import { vocabLessons1to10 } from '../../data/vocabulary/lessons-1-10';
import { vocabLessons11to25 } from '../../data/vocabulary/lessons-11-25';
import { grammar } from '../../data/grammar';
import { kanjiN5 } from '../../data/kanji';
import { kanjiN4, kanjiN4Part2 } from '../../data/kanji-n4';

type QuizMode = 'Kana' | 'Kanji' | 'Vocabulary' | 'Grammar' | 'Import';
type QuizStyle = 'instant' | 'test';
type Question = { question: string; options: string[]; correctIndex: number };
type ImportItem = { kanji: string; meaning: string };

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function generateQuestions(mode: QuizMode, count = 10): Question[] {
  if (mode === 'Kana') {
    const pool = shuffle([...hiragana, ...katakana]);
    return pool.slice(0, count).map((item) => {
      const wrong = shuffle(pool.filter((k) => k.romaji !== item.romaji))
        .slice(0, 3)
        .map((k) => k.romaji);
      const options = shuffle([item.romaji, ...wrong]);
      return { question: item.character, options, correctIndex: options.indexOf(item.romaji) };
    });
  }
  if (mode === 'Kanji') {
    const pool = shuffle([...kanjiN5, ...kanjiN4, ...kanjiN4Part2]);
    return pool.slice(0, count).map((item) => {
      const wrong = shuffle(pool.filter((k) => k.meaning !== item.meaning))
        .slice(0, 3)
        .map((k) => k.meaning);
      const options = shuffle([item.meaning, ...wrong]);
      return { question: item.character, options, correctIndex: options.indexOf(item.meaning) };
    });
  }

  if (mode === 'Vocabulary') {
    const pool = shuffle([...vocabLessons1to10, ...vocabLessons11to25]);
    return pool.slice(0, count).map((item) => {
      const wrong = shuffle(pool.filter((v) => v.meaning !== item.meaning))
        .slice(0, 3)
        .map((v) => v.meaning);
      const options = shuffle([item.meaning, ...wrong]);
      return { question: item.japanese, options, correctIndex: options.indexOf(item.meaning) };
    });
  }
  const pool = shuffle([...grammar]);
  return pool.slice(0, count).map((item) => {
    const wrong = shuffle(pool.filter((g) => g.meaning !== item.meaning))
      .slice(0, 3)
      .map((g) => g.meaning);
    const options = shuffle([item.meaning, ...wrong]);
    return { question: item.pattern, options, correctIndex: options.indexOf(item.meaning) };
  });
}

function generateImportQuestions(items: ImportItem[], count: number): Question[] {
  const pool = shuffle(items.filter((i) => i.kanji?.trim() && i.meaning?.trim()));
  if (pool.length === 0) return [];
  const take = Math.min(count, pool.length);
  return pool.slice(0, take).map((item) => {
    const wrongSet = new Set<string>();
    for (const other of shuffle(pool)) {
      if (other.meaning === item.meaning || other.kanji === item.kanji) continue;
      wrongSet.add(other.meaning);
      if (wrongSet.size >= 3) break;
    }
    const wrong = [...wrongSet];
    const options = shuffle([item.meaning, ...wrong]);
    return { question: item.kanji, options, correctIndex: options.indexOf(item.meaning) };
  });
}

/**
 * Bỏ phần nghĩa tiếng Việt, giữ cách đọc tiếng Nhật ở đầu:
 * "はる (Căng ra)" -> "はる", "うごく chuyển động (tự đt)" -> "うごく"
 */
function stripMeaning(text: string): string {
  const jp = text.match(/^[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}ー〜～・々\s]+/u)?.[0].trim();
  if (jp && jp.length < text.trim().length) return jp;
  const stripped = text.replace(/\s*[（(][^()（）]*[)）]\s*$/, '').trim();
  return stripped || text;
}

const SHOW_VI_KEY = 'quiz-show-vi-meaning';
const HIDDEN_LEVELS_KEY = 'quiz-hidden-levels';

function MeaningToggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      onClick={() => onChange(!value)}
      className="flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 transition-colors"
    >
      <span>Nghĩa TV</span>
      <span className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${value ? 'bg-emerald-600' : 'bg-gray-300'}`}>
        <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${value ? 'translate-x-4' : 'translate-x-0.5'}`} />
      </span>
    </button>
  );
}

/** Merge selected sets, dedupe by kanji (first wins) */
function mergeQuizItems(sets: QuizSet[], selectedIds: string[]): ImportItem[] {
  const merged: ImportItem[] = [];
  const seen = new Set<string>();
  for (const s of sets) {
    if (!selectedIds.includes(s.id)) continue;
    for (const item of s.items || []) {
      const key = (item.kanji || '').trim();
      if (!key || seen.has(key)) continue;
      if (!item.meaning?.trim()) continue;
      seen.add(key);
      merged.push({ kanji: key, meaning: item.meaning.trim() });
    }
  }
  return merged;
}

export default function QuizPageWrapper() {
  return <Suspense><QuizPage /></Suspense>;
}

function QuizPage() {
  const { isAdmin, user } = useAuth();
  const username = user?.username;
  const [mode, setMode] = useState<QuizMode | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [current, setCurrent] = useState(0);
  const [score, setScore] = useState(0);
  const [timer, setTimer] = useState(10);
  const [finished, setFinished] = useState(false);
  const [showImportConfig, setShowImportConfig] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [questionCount, setQuestionCount] = useState(35);
  const [quizStyle, setQuizStyle] = useState<QuizStyle>('test');
  const [selectedAnswers, setSelectedAnswers] = useState<number[]>([]);
  const [submitted, setSubmitted] = useState(false);
  // Quiz sets (Supabase)
  const [savedSets, setSavedSets] = useState<QuizSet[]>([]);
  const [importTab, setImportTab] = useState<'paste' | 'saved'>('saved');
  const [quizName, setQuizName] = useState('');
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [selectedSetIds, setSelectedSetIds] = useState<string[]>([]);
  const [filterLevel, setFilterLevel] = useState<string | null>(null);
  const [editSetId, setEditSetId] = useState<string | null>(null);
  const [editJson, setEditJson] = useState('');
  const [editSetName, setEditSetName] = useState('');
  const [editSaveStatus, setEditSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [setSearch, setSetSearch] = useState('');
  const [showViMeaning, setShowViMeaningState] = useState(() =>
    typeof window === 'undefined' ? true : localStorage.getItem(SHOW_VI_KEY) !== '0'
  );
  function setShowViMeaning(v: boolean) {
    setShowViMeaningState(v);
    try { localStorage.setItem(SHOW_VI_KEY, v ? '1' : '0'); } catch {}
    if (username) saveQuizPrefs(username, { showViMeaning: v }).catch(() => {});
  }

  const [hiddenLevels, setHiddenLevelsState] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try { return JSON.parse(localStorage.getItem(HIDDEN_LEVELS_KEY) || '[]'); } catch { return []; }
  });
  function toggleHiddenLevel(level: string) {
    const hiding = !hiddenLevels.includes(level);
    const next = hiding ? [...hiddenLevels, level] : hiddenLevels.filter((l) => l !== level);
    setHiddenLevelsState(next);
    try { localStorage.setItem(HIDDEN_LEVELS_KEY, JSON.stringify(next)); } catch {}
    if (username) saveQuizPrefs(username, { hiddenLevels: next }).catch(() => {});
    if (hiding) {
      if (filterLevel === level) setFilterLevel(null);
      // Bỏ chọn các set thuộc level vừa ẩn
      setSelectedSetIds((prev) => prev.filter((id) => {
        const set = savedSets.find((x) => x.id === id);
        return !set || extractLevel(set.name) !== level;
      }));
    }
  }

  // Cloud prefs (shared across browsers) override the local cache once loaded
  useEffect(() => {
    if (!username) return;
    let cancelled = false;
    getQuizPrefs(username)
      .then((prefs) => {
        if (cancelled) return;
        if (Array.isArray(prefs.hiddenLevels)) {
          setHiddenLevelsState(prefs.hiddenLevels);
          try { localStorage.setItem(HIDDEN_LEVELS_KEY, JSON.stringify(prefs.hiddenLevels)); } catch {}
        }
        if (typeof prefs.showViMeaning === 'boolean') {
          setShowViMeaningState(prefs.showViMeaning);
          try { localStorage.setItem(SHOW_VI_KEY, prefs.showViMeaning ? '1' : '0'); } catch {}
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [username]);

  function extractLevel(name: string): string | null {
    const match = name.match(/-+\s*(N[1-5])\s*$/i);
    return match ? match[1].toUpperCase() : null;
  }

  const levels = (() => {
    const map = new Map<string, number>();
    for (const s of savedSets) {
      const l = extractLevel(s.name);
      if (l) map.set(l, (map.get(l) || 0) + 1);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  })();

  const filteredSets = savedSets.filter((s) => {
    const lvl = extractLevel(s.name);
    if (lvl && hiddenLevels.includes(lvl)) return false;
    if (filterLevel && lvl !== filterLevel) return false;
    if (setSearch.trim()) {
      const q = setSearch.trim().toLowerCase();
      if (!s.name.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const filteredIds = filteredSets.map((s) => s.id);
  const allFilteredSelected =
    filteredIds.length > 0 && filteredIds.every((id) => selectedSetIds.includes(id));
  const someFilteredSelected = filteredIds.some((id) => selectedSetIds.includes(id));

  const parsedImport = (() => {
    if (!importJson.trim()) return null;
    try {
      const parsed = JSON.parse(importJson);
      if (!Array.isArray(parsed)) return { error: 'JSON phải là một mảng' };
      if (parsed.length === 0) return { error: 'Mảng rỗng' };
      const items: ImportItem[] = [];
      for (let i = 0; i < parsed.length; i++) {
        const item = parsed[i] as { kanji?: unknown; meaning?: unknown };
        const kanji = typeof item?.kanji === 'string' ? item.kanji.trim() : '';
        const meaning = typeof item?.meaning === 'string' ? item.meaning.trim() : '';
        if (!kanji || !meaning) {
          return { error: `Mục #${i + 1} phải có "kanji" và "meaning" (chuỗi không rỗng)` };
        }
        items.push({ kanji, meaning });
      }
      return { items };
    } catch (e) {
      const detail = e instanceof Error ? e.message : '';
      return { error: detail ? `JSON không hợp lệ: ${detail}` : 'JSON không hợp lệ' };
    }
  })();

  // Load saved quiz sets when import config opens
  useEffect(() => {
    if (!showImportConfig) return;
    Promise.all([getQuizSets(), getQuizOrder()]).then(([sets, order]) => {
      if (order.length) {
        const sorted = [...sets].sort((a, b) => {
          const ai = order.indexOf(a.id);
          const bi = order.indexOf(b.id);
          return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
        });
        setSavedSets(sorted);
      } else {
        setSavedSets(sets);
      }
      setFilterLevel(null);
    }).catch(() => {});
  }, [showImportConfig]);

  // Auto-open a quiz mode from URL
  const searchParams = useSearchParams();
  useEffect(() => {
    const requestedMode = searchParams.get('mode');
    if (requestedMode === 'import') {
      // URL mode is an external navigation input; sync it into the quiz state.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMode('Import');
      setShowImportConfig(true);
    } else if (requestedMode === 'kanji' || requestedMode === 'vocabulary') {
      startQuiz(requestedMode === 'kanji' ? 'Kanji' : 'Vocabulary');
    }
  }, [searchParams]);

  async function handleSaveQuizSet() {
    const importItems = parsedImport && 'items' in parsedImport ? parsedImport.items : null;
    if (!importItems || !quizName.trim()) return;
    setSaveStatus('saving');
    try {
      const saved = await saveQuizSet(quizName.trim(), importItems);
      setSavedSets((prev) => [saved, ...prev]);
      setSaveStatus('saved');
      setTimeout(() => setSaveStatus('idle'), 2000);
    } catch {
      setSaveStatus('error');
      setTimeout(() => setSaveStatus('idle'), 3000);
    }
  }

  async function handleDeleteSet(id: string) {
    const name = savedSets.find((s) => s.id === id)?.name ?? 'bộ quiz này';
    if (!confirm(`Xóa "${name}"? Không khôi phục được.`)) return;
    await deleteQuizSet(id).catch(() => {});
    setSavedSets((prev) => prev.filter((s) => s.id !== id));
    setSelectedSetIds((prev) => prev.filter((sid) => sid !== id));
  }

  function toggleSelectAllFiltered() {
    if (filteredIds.length === 0) return;
    if (allFilteredSelected) {
      // Bỏ chọn các set đang hiện (filter/search)
      setSelectedSetIds((prev) => prev.filter((id) => !filteredIds.includes(id)));
    } else {
      // Chọn tất cả set đang hiện (giữ selection ngoài filter)
      setSelectedSetIds((prev) => [...new Set([...prev, ...filteredIds])]);
    }
  }

  function startFromSavedSets() {
    const merged = mergeQuizItems(savedSets, selectedSetIds);
    if (merged.length === 0) return;
    const qs = generateImportQuestions(merged, Math.min(questionCount, merged.length));
    if (qs.length === 0) return;
    setQuestions(qs);
    setCurrent(0);
    setScore(0);
    setTimer(10);
    setFinished(false);
    setSubmitted(false);
    setShowImportConfig(false);
    setSelectedAnswers(new Array(qs.length).fill(-1));
  }

  function advance(correct: boolean) {
    if (correct) setScore((s) => s + 1);
    if (current + 1 >= questions.length) {
      setFinished(true);
    } else {
      setCurrent((c) => c + 1);
      setTimer(10);
    }
  }

  useEffect(() => {
    if (!mode || finished || questions.length === 0 || showImportConfig || quizStyle === 'test' || mode === 'Import') return;
    const id = setInterval(() => {
      setTimer((t) => {
        if (t <= 1) {
          advance(false);
          return 10;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [mode, finished, questions.length, showImportConfig, quizStyle, current]);

  function startQuiz(m: QuizMode) {
    setMode(m);
    setQuestions(generateQuestions(m));
    setCurrent(0);
    setScore(0);
    setTimer(10);
    setFinished(false);
  }

  function startImportQuiz() {
    if (!parsedImport || 'error' in parsedImport) return;
    const qs = generateImportQuestions(parsedImport.items, Math.min(questionCount, parsedImport.items.length));
    setQuestions(qs);
    setCurrent(0);
    setScore(0);
    setTimer(10);
    setFinished(false);
    setSubmitted(false);
    setShowImportConfig(false);
    setSelectedAnswers(new Array(qs.length).fill(-1));
  }

  function handleTestSubmit() {
    let correct = 0;
    for (let i = 0; i < questions.length; i++) {
      if (selectedAnswers[i] === questions[i].correctIndex) correct++;
    }
    setScore(correct);
    setSubmitted(true);
  }

  function handleRetryWrong() {
    const wrongQs: Question[] = [];
    for (let i = 0; i < questions.length; i++) {
      if (selectedAnswers[i] !== questions[i].correctIndex) {
        wrongQs.push(questions[i]);
      }
    }
    if (wrongQs.length === 0) return;
    setQuestions(wrongQs);
    setSelectedAnswers(new Array(wrongQs.length).fill(-1));
    setCurrent(0);
    setSubmitted(false);
    setFinished(false);
    setScore(0);
  }

  // === Mode selector ===
  if (!mode) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-8 p-4">
        <h1 className="text-4xl font-bold text-gray-800">⚡ Quiz</h1>
        <p className="text-gray-500">Chọn chế độ kiểm tra</p>
        <div className="flex gap-4 flex-wrap justify-center">
          {([['Kana', 'from-pink-400 to-rose-500'], ['Kanji', 'from-indigo-400 to-purple-500'], ['Vocabulary', 'from-sky-400 to-blue-500'], ['Grammar', 'from-violet-400 to-purple-500'], ['Import', 'from-emerald-600 to-teal-600']] as [QuizMode, string][]).map(([m, color]) => (
            <button
              key={m}
              onClick={() => {
                if (m === 'Import') {
                  setMode('Import');
                  setShowImportConfig(true);
                } else {
                  startQuiz(m);
                }
              }}
              className={`bg-gradient-to-r ${color} text-white font-bold py-4 px-8 rounded-2xl text-xl shadow-lg transition-transform hover:scale-105`}
            >
              {m === 'Import' ? '📥 Import' : m}
            </button>
          ))}
        </div>
      </div>
    );
  }

  // === Import config ===
  if (showImportConfig) {
    const importItems = parsedImport && 'items' in parsedImport ? parsedImport.items : null;
    const importError = parsedImport && 'error' in parsedImport ? parsedImport.error : null;
    const mergedItems = mergeQuizItems(savedSets, selectedSetIds);
    const uniqueCount = mergedItems.length;
    const isReadyPaste = importItems !== null;
    const isReadySaved = selectedSetIds.length > 0 && uniqueCount > 0;
    const poolSize =
      importTab === 'paste' && importItems
        ? importItems.length
        : uniqueCount || 1;

    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-6 p-4 pb-24">
        <h1 className="text-3xl font-bold text-gray-800">✍️ Trắc nghiệm Kanji</h1>

        {/* Tabs */}
        <div className="flex gap-2 bg-gray-100 p-1 rounded-xl">
          {isAdmin && <button
            onClick={() => setImportTab('paste')}
            className={`px-5 py-2 rounded-lg text-sm font-medium transition-all ${importTab === 'paste' ? 'bg-white shadow text-gray-800' : 'text-gray-500'}`}
          >
            📋 Dán JSON
          </button>}
          <button
            onClick={() => setImportTab('saved')}
            className={`px-5 py-2 rounded-lg text-sm font-medium transition-all ${importTab === 'saved' ? 'bg-white shadow text-gray-800' : 'text-gray-500'}`}
          >
            💾 Đã lưu {savedSets.length > 0 && `(${savedSets.length})`}
          </button>
        </div>

        {importTab === 'paste' && (
          <div className="w-full max-w-lg flex flex-col gap-4">
            <p className="text-gray-500 text-sm text-center">Dán JSON danh sách kanji/vocab để tạo quiz</p>
            <textarea
              value={importJson}
              onChange={(e) => setImportJson(e.target.value)}
              placeholder='[{ "kanji": "責任", "meaning": "せきにん (trách nhiệm)" }, ...]'
              className="w-full h-36 p-3 font-mono text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-300 resize-y"
              spellCheck={false}
            />
            {importError && <p className="text-red-500 text-sm">⚠ {importError}</p>}
            {importItems && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-emerald-600 text-sm flex-1">✓ {importItems.length} mục hợp lệ</p>
                  {/* Save to Supabase */}
                  <input
                    value={quizName}
                    onChange={(e) => setQuizName(e.target.value)}
                    placeholder="Tên quiz..."
                    className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm w-40 focus:outline-none focus:ring-2 focus:ring-emerald-300"
                  />
                  <button
                    onClick={handleSaveQuizSet}
                    disabled={!quizName.trim() || saveStatus === 'saving'}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                      saveStatus === 'saved' ? 'bg-emerald-100 text-emerald-700' :
                      saveStatus === 'error' ? 'bg-red-100 text-red-600' :
                      !quizName.trim() ? 'bg-gray-100 text-gray-400 cursor-not-allowed' :
                      'bg-emerald-600 text-white hover:bg-emerald-700'
                    }`}
                  >
                    {saveStatus === 'saving' ? '...' : saveStatus === 'saved' ? '✓ Đã lưu' : saveStatus === 'error' ? '✗ Lỗi' : '💾 Lưu'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {importTab === 'saved' && (
          <div className="w-full max-w-lg flex flex-col gap-3">
            {savedSets.length === 0 ? (
              <p className="text-gray-400 text-sm text-center py-8">Chưa có quiz nào được lưu</p>
            ) : (
              <>
                <p className="text-gray-500 text-sm text-center">Chọn một hoặc nhiều quiz để gộp lại</p>
                {levels.length > 0 && (
                  <div className="flex gap-2 justify-center flex-wrap">
                    <button
                      onClick={() => setFilterLevel(null)}
                      className={`px-3 py-1 rounded-lg text-xs font-medium transition-all ${
                        filterLevel === null ? 'bg-indigo-500 text-white shadow' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >
                      Tất cả
                    </button>
                    {levels.filter(([l]) => !hiddenLevels.includes(l)).map(([l, count]) => (
                      <button
                        key={l}
                        onClick={() => setFilterLevel(l)}
                        className={`px-3 py-1 rounded-lg text-xs font-medium transition-all ${
                          filterLevel === l ? 'bg-indigo-500 text-white shadow' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                        }`}
                      >
                        {l} ({count})
                      </button>
                    ))}
                    <span className="w-px bg-gray-200 mx-1" aria-hidden />
                    {levels.map(([l]) => {
                      const hidden = hiddenLevels.includes(l);
                      return (
                        <button
                          key={`hide-${l}`}
                          type="button"
                          onClick={() => toggleHiddenLevel(l)}
                          aria-pressed={hidden}
                          className={`px-3 py-1 rounded-lg text-xs font-medium transition-all ${
                            hidden ? 'bg-amber-100 text-amber-800 border border-amber-200' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                          }`}
                        >
                          {hidden ? `👁 Hiện ${l}` : `🙈 Ẩn ${l}`}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Search + Chọn tất cả */}
                <div className="flex items-center gap-2">
                  <input
                    value={setSearch}
                    onChange={(e) => setSetSearch(e.target.value)}
                    placeholder="Tìm theo tên…"
                    className="flex-1 border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-300"
                  />
                  <button
                    type="button"
                    onClick={toggleSelectAllFiltered}
                    disabled={filteredIds.length === 0}
                    className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all disabled:opacity-40 ${
                      allFilteredSelected
                        ? 'bg-amber-100 text-amber-800 border border-amber-200 hover:bg-amber-200'
                        : 'bg-indigo-500 text-white shadow-sm hover:bg-indigo-600'
                    }`}
                  >
                    {allFilteredSelected
                      ? `Bỏ chọn${filterLevel ? ` ${filterLevel}` : ''}`
                      : `Chọn tất cả${filterLevel ? ` ${filterLevel}` : ''}${filteredIds.length ? ` (${filteredIds.length})` : ''}`}
                  </button>
                </div>

                <div className="flex flex-col gap-2 max-h-60 overflow-y-auto">
                  {filteredSets.length === 0 ? (
                    <p className="text-gray-400 text-sm text-center py-6">Không có quiz khớp bộ lọc</p>
                  ) : (
                    filteredSets.map((s) => {
                    const isSelected = selectedSetIds.includes(s.id);
                    return (
                      <div
                        key={s.id}
                        draggable={isAdmin && !filterLevel && !setSearch}
                        onDragStart={(e) => { const realIdx = savedSets.findIndex((x) => x.id === s.id); e.dataTransfer.setData('text/plain', String(realIdx)); }}
                        onDragOver={(e) => { e.preventDefault(); }}
                        onDrop={(e) => { e.preventDefault(); const from = parseInt(e.dataTransfer.getData('text/plain')); const to = savedSets.findIndex((x) => x.id === s.id); if (from === to || Number.isNaN(from)) return; const arr = [...savedSets]; const [item] = arr.splice(from, 1); const toIdx = arr.findIndex((x) => x.id === s.id); arr.splice(toIdx === -1 ? arr.length : toIdx, 0, item); setSavedSets(arr); reorderQuizSets(arr.map(x => x.id)); }}
                        className={`flex items-center gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all ${isSelected ? 'border-emerald-400 bg-emerald-50' : 'border-gray-200 bg-white hover:border-gray-300'}`}
                        onClick={() => setSelectedSetIds((prev) => isSelected ? prev.filter((id) => id !== s.id) : [...prev, s.id])}
                      >
                        {isAdmin && !filterLevel && !setSearch && <span className="text-gray-400 cursor-grab active:cursor-grabbing text-lg">⠿</span>}
                        <div className={`w-5 h-5 rounded flex items-center justify-center flex-shrink-0 ${isSelected ? 'bg-emerald-600' : 'border-2 border-gray-300'}`}>
                          {isSelected && <span className="text-white text-xs">✓</span>}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="font-medium text-gray-800 text-sm truncate">{s.name}</div>
                          <div className="text-gray-400 text-xs">{s.items.length} từ</div>
                        </div>
                        {isAdmin && <>
                          <button
                            onClick={(e) => { e.stopPropagation(); setEditSetId(s.id); setEditJson(JSON.stringify(s.items, null, 2)); setEditSetName(s.name); }}
                            className="text-gray-300 hover:text-emerald-400 transition-colors text-sm leading-none"
                            aria-label={`Sửa bộ quiz ${s.name}`}
                          >
                            ✏️
                          </button>
                          <button
                            onClick={(e) => { e.stopPropagation(); handleDeleteSet(s.id); }}
                            className="text-gray-400 hover:text-red-500 transition-colors text-lg leading-none px-1"
                            aria-label={`Xóa bộ quiz ${s.name}`}
                          >
                            ×
                          </button>
                        </>}
                      </div>
                    );
                  })
                  )}
                </div>
                {selectedSetIds.length > 0 && (
                  <p className="text-emerald-600 text-sm text-center">
                    {selectedSetIds.length} set đã chọn — <strong>{uniqueCount}</strong> từ
                    {someFilteredSelected && !allFilteredSelected && filterLevel
                      ? ` · đang xem ${filterLevel}`
                      : ''}
                    {' '}(đã loại trùng kanji)
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {/* Edit JSON */}
        {editSetId && (
          <div className="w-full max-w-lg flex flex-col gap-4 p-4 border-2 border-emerald-200 rounded-xl bg-emerald-50/50">
            <h3 className="font-bold text-gray-800 text-sm">✏️ Chỉnh sửa bộ quiz</h3>
            <input
              value={editSetName}
              onChange={(e) => setEditSetName(e.target.value)}
              placeholder="Tên quiz..."
              className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-300"
            />
            <textarea
              value={editJson}
              onChange={(e) => setEditJson(e.target.value)}
              className="w-full h-48 p-3 font-mono text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-300 resize-y"
              spellCheck={false}
            />
            <div className="flex gap-2 justify-end">
              <button onClick={() => { setEditSetId(null); setEditSaveStatus('idle'); }}
                className="px-4 py-2 rounded-xl text-sm font-medium bg-white border border-gray-200 text-gray-600 hover:bg-gray-50 transition-all"
              >
                Hủy
              </button>
              <button onClick={async () => {
                let parsed: unknown;
                try {
                  parsed = JSON.parse(editJson);
                } catch (e) {
                  const detail = e instanceof Error ? e.message : '';
                  alert(detail ? `JSON không hợp lệ: ${detail}` : 'JSON không hợp lệ');
                  return;
                }
                if (!Array.isArray(parsed)) return alert('JSON phải là một mảng');
                if (parsed.length === 0) return alert('Mảng rỗng');
                const items: ImportItem[] = [];
                for (let i = 0; i < parsed.length; i++) {
                  const item = parsed[i] as { kanji?: unknown; meaning?: unknown };
                  const kanji = typeof item?.kanji === 'string' ? item.kanji.trim() : '';
                  const meaning = typeof item?.meaning === 'string' ? item.meaning.trim() : '';
                  if (!kanji || !meaning) {
                    return alert(`Mục #${i + 1} phải có "kanji" và "meaning" (chuỗi không rỗng)`);
                  }
                  items.push({ kanji, meaning });
                }
                if (!editSetName.trim()) return alert('Tên quiz không được để trống');
                setEditSaveStatus('saving');
                try {
                  const updated = await updateQuizSet(editSetId, editSetName.trim(), items);
                  setSavedSets((prev) => prev.map((s) => s.id === editSetId ? updated : s));
                  setEditSaveStatus('saved');
                  setTimeout(() => { setEditSetId(null); setEditSaveStatus('idle'); }, 1000);
                } catch (e) {
                  const msg = e instanceof Error ? e.message : 'Lỗi không xác định';
                  alert(`Không lưu được: ${msg}`);
                  setEditSaveStatus('idle');
                }
              }}
                disabled={editSaveStatus === 'saving'}
                className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${editSaveStatus === 'saved' ? 'bg-emerald-100 text-emerald-700' : 'bg-emerald-600 text-white hover:bg-emerald-700'}`}
              >
                {editSaveStatus === 'saving' ? '...' : editSaveStatus === 'saved' ? '✓ Đã lưu' : '💾 Lưu'}
              </button>
            </div>
          </div>
        )}

        {/* Số câu & kiểu quiz */}
        <div className="flex flex-wrap items-center gap-4 justify-center">
          <div className="flex items-center gap-2">
            <label className="text-gray-600 text-sm">Số câu:</label>
            <input
              type="number"
              value={Math.min(questionCount, poolSize)}
              onChange={(e) =>
                setQuestionCount(Math.max(1, Math.min(poolSize, parseInt(e.target.value) || 1)))
              }
              min={1}
              max={poolSize}
              className="w-20 text-center border border-gray-200 rounded-lg p-2 text-sm"
            />
            <span className="text-xs text-gray-400">/ {poolSize}</span>
            <button
              type="button"
              onClick={() => setQuestionCount(poolSize)}
              className="text-xs px-2.5 py-1.5 rounded-lg font-medium bg-emerald-600 text-white hover:bg-emerald-700 transition-all"
            >
              Tất cả
            </button>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setQuizStyle('test')} className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${quizStyle === 'test' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
              📝 Trắc nghiệm
            </button>
            <button onClick={() => setQuizStyle('instant')} className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${quizStyle === 'instant' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
              ⚡ Tức thì
            </button>
          </div>
        </div>

        <div className="flex gap-3">
          <button
            onClick={() => { setMode(null); setShowImportConfig(false); }}
            className="bg-white border border-gray-200 text-gray-700 font-bold py-3 px-6 rounded-xl shadow-sm"
          >
            ← Quay lại
          </button>
          {importTab === 'paste' ? (
            <button
              onClick={startImportQuiz}
              disabled={!isReadyPaste}
              className={`bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold py-3 px-8 rounded-xl shadow-lg transition-all ${!isReadyPaste ? 'opacity-50 cursor-not-allowed' : 'hover:scale-105'}`}
            >
              Bắt đầu →
            </button>
          ) : (
            <button
              onClick={startFromSavedSets}
              disabled={!isReadySaved}
              className={`bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold py-3 px-8 rounded-xl shadow-lg transition-all ${!isReadySaved ? 'opacity-50 cursor-not-allowed' : 'hover:scale-105'}`}
            >
              Bắt đầu →
            </button>
          )}
        </div>
      </div>
    );
  }

  // === Test quiz (chưa submit) ===
  const isTestMode = mode === 'Import' && quizStyle === 'test' && !submitted;

  if (isTestMode) {
    const q = questions[current];
    const answeredCount = selectedAnswers.filter((a) => a !== -1).length;
    const isLast = current + 1 >= questions.length;

    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-6 p-4 pb-24">
        <div className="w-full max-w-lg flex justify-between items-center">
          <button
            type="button"
            onClick={() => {
              setShowImportConfig(true);
              setSubmitted(false);
              setFinished(false);
            }}
            className="text-sm text-gray-500 hover:text-indigo-500 transition-colors"
          >
            ← Quay lại
          </button>
          <MeaningToggle value={showViMeaning} onChange={setShowViMeaning} />
        </div>
        {/* Progress bar */}
        <div className="w-full max-w-lg">
          <div className="flex justify-between text-gray-500 text-sm mb-1">
            <span>📥 Import</span>
            <span>Câu {current + 1}/{questions.length}</span>
            <span className="text-emerald-500">{answeredCount}/{questions.length} đã chọn</span>
          </div>
          <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
            <div className="h-full bg-gradient-to-r from-emerald-600 to-teal-600 transition-all duration-300 rounded-full" style={{ width: `${((answeredCount) / questions.length) * 100}%` }} />
          </div>
        </div>

        {/* Question */}
        <div className="flex flex-col items-center gap-6 w-full max-w-lg">
          <div className="text-4xl font-bold text-gray-800 min-h-[3rem] flex items-center">{q.question}</div>
          <div className={`grid gap-3 w-full ${q.options.some((o) => String(o).length > 12) ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2'}`}>
            {q.options.map((opt, i) => {
              const isSelected = selectedAnswers[current] === i;
              return (
                <button
                  key={i}
                  onClick={() => {
                    const next = [...selectedAnswers];
                    next[current] = i;
                    setSelectedAnswers(next);
                  }}
                  className={`font-semibold py-4 px-4 rounded-xl transition-all text-sm shadow-sm ${
                    isSelected
                      ? 'bg-emerald-600 text-white border-2 border-emerald-600'
                      : 'bg-white border-2 border-gray-200 text-gray-700 hover:border-emerald-300 hover:bg-emerald-50'
                  }`}
                >
                  {showViMeaning ? opt : stripMeaning(opt)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Navigation */}
        <div className="flex flex-col items-center gap-3 w-full max-w-lg">
          {/* Pagination dots */}
          <div className="flex flex-wrap gap-1 justify-center">
            {questions.map((_, i) => (
              <button
                key={i}
                onClick={() => setCurrent(i)}
                className={`w-7 h-7 md:w-6 md:h-6 rounded-full text-[10px] font-bold transition-all ${
                  i === current
                    ? 'bg-emerald-600 text-white scale-110'
                    : selectedAnswers[i] !== -1
                      ? 'bg-emerald-100 text-emerald-600'
                      : 'bg-gray-100 text-gray-400'
                }`}
              >
                {i + 1}
              </button>
            ))}
          </div>
          {/* Prev / Next buttons */}
          <div className="flex gap-3 w-full justify-between">
            <button
              onClick={() => setCurrent((c) => Math.max(0, c - 1))}
              disabled={current === 0}
              className={`px-6 py-3 rounded-xl font-bold transition-all ${current === 0 ? 'bg-gray-100 text-gray-300 cursor-not-allowed' : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'}`}
            >
              ← Câu trước
            </button>
            {isLast ? (
              <button
                onClick={handleTestSubmit}
                disabled={answeredCount < questions.length}
                className={`px-6 py-3 rounded-xl font-bold transition-all ${
                  answeredCount < questions.length
                    ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                    : 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-lg hover:scale-105'
                }`}
              >
                📝 Nộp bài
              </button>
            ) : (
              <button
                onClick={() => setCurrent((c) => Math.min(questions.length - 1, c + 1))}
                className="px-6 py-3 rounded-xl font-bold bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 transition-all"
              >
                Câu sau →
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // === Test results (đã submit) ===
  if (submitted && mode === 'Import' && quizStyle === 'test') {
    const total = questions.length;
    const correct = score;
    const wrong = total - correct;
    const pct = Math.round((correct / total) * 100);

    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-6 p-4 pb-24">
        <h1 className="text-3xl font-bold text-gray-800">🎉 Kết quả</h1>
        <div className="text-6xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-emerald-600 to-teal-600">{pct}%</div>
        <p className="text-gray-600 text-xl">
          ✅ {correct} / {total} đúng
          {wrong > 0 && <span className="text-red-400 ml-2">❌ {wrong} sai</span>}
        </p>

        {/* Danh sách câu hỏi */}
        <div className="w-full max-w-lg space-y-2 max-h-80 overflow-y-auto">
          {questions.map((q, i) => {
            const isCorrect = selectedAnswers[i] === q.correctIndex;
            return (
              <div key={i} className={`p-3 rounded-xl border-2 text-sm ${isCorrect ? 'border-emerald-200 bg-emerald-50' : 'border-red-200 bg-red-50'}`}>
                <div className="flex items-start gap-2">
                  <span className={`font-bold ${isCorrect ? 'text-emerald-600' : 'text-red-500'}`}>{isCorrect ? '✅' : '❌'}</span>
                  <div className="flex-1">
                    <div className="font-semibold text-gray-800">{q.question}</div>
                    <div className="text-gray-500 mt-1">
                      {isCorrect ? (
                        <span className="text-emerald-600">✓ {q.options[q.correctIndex]}</span>
                      ) : (
                        <span>
                          <span className="text-red-500 line-through mr-2">{q.options[selectedAnswers[i]]}</span>
                          <span className="text-emerald-600">✓ {q.options[q.correctIndex]}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex gap-3">
          <button
            onClick={() => { setShowImportConfig(true); setSubmitted(false); }}
            className="bg-white border border-gray-200 text-gray-700 font-bold py-3 px-6 rounded-xl shadow-sm"
          >
            Nhập lại
          </button>
          {wrong > 0 && (
            <button
              onClick={handleRetryWrong}
              className="bg-gradient-to-r from-amber-400 to-orange-500 text-white font-bold py-3 px-6 rounded-xl shadow-lg hover:scale-105 transition-all"
            >
              🔄 Làm lại {wrong} câu sai
            </button>
          )}
          <button
            onClick={() => { setMode(null); setSubmitted(false); }}
            className="bg-white border border-gray-200 text-gray-700 font-bold py-3 px-6 rounded-xl shadow-sm"
          >
            Đổi mode
          </button>
        </div>
      </div>
    );
  }

  // === Import instant mode in progress ===
  if (mode === 'Import' && quizStyle === 'instant' && !finished) {
    const q = questions[current];
    const hasAnswered = selectedAnswers[current] !== -1;
    const selectedIdx = selectedAnswers[current];
    const isCorrect = hasAnswered && selectedIdx === q.correctIndex;
    const isLast = current + 1 >= questions.length;

    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-6 p-4 pb-24">
        <div className="w-full max-w-lg flex justify-between items-center">
          <button
            type="button"
            onClick={() => {
              setShowImportConfig(true);
              setFinished(false);
              setSubmitted(false);
            }}
            className="text-sm text-gray-500 hover:text-indigo-500 transition-colors"
          >
            ← Quay lại
          </button>
          <MeaningToggle value={showViMeaning} onChange={setShowViMeaning} />
        </div>
        <div className="w-full max-w-lg flex justify-between text-gray-500 text-sm">
          <span className="font-medium">📥 Import</span>
          <span>Câu {current + 1}/{questions.length}</span>
          <span className="font-medium text-emerald-500">✓ {score}</span>
        </div>
        <div className="w-full max-w-lg h-2 bg-gray-200 rounded-full overflow-hidden">
          <div className="h-full bg-gradient-to-r from-emerald-600 to-teal-600 transition-all duration-300 rounded-full" style={{ width: `${((current + 1) / questions.length) * 100}%` }} />
        </div>
        <div className="flex flex-col items-center gap-6 w-full max-w-lg">
          <div className="text-4xl font-bold text-gray-800 min-h-[3rem] flex items-center">{q.question}</div>
          <div className={`grid gap-3 w-full ${q.options.some((o) => String(o).length > 12) ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2'}`}>
            {q.options.map((opt, i) => {
              let cls = 'bg-white border-2 border-gray-200 text-gray-700 hover:border-emerald-300 hover:bg-emerald-50';
              if (hasAnswered) {
                if (i === q.correctIndex) cls = 'bg-emerald-100 border-2 border-emerald-400 text-emerald-700';
                else if (i === selectedIdx) cls = 'bg-red-100 border-2 border-red-400 text-red-700';
              }
              return (
                <button key={i} disabled={hasAnswered} onClick={() => {
                  const next = [...selectedAnswers];
                  next[current] = i;
                  setSelectedAnswers(next);
                }}
                  className={`font-semibold py-4 px-4 rounded-xl transition-all text-sm shadow-sm disabled:cursor-default ${cls}`}>
                  {showViMeaning || hasAnswered ? opt : stripMeaning(opt)}
                </button>
              );
            })}
          </div>
          {hasAnswered && (
            <div className={`w-full p-4 rounded-xl text-sm ${isCorrect ? 'bg-emerald-50 border border-emerald-200' : 'bg-red-50 border border-red-200'}`}>
              <p className={`font-bold ${isCorrect ? 'text-emerald-600' : 'text-red-500'}`}>
                {isCorrect ? '✅ Chính xác!' : '❌ Sai rồi!'}
              </p>
              {!isCorrect && (
                <p className="text-gray-600 mt-1">
                  Đáp án đúng: <span className="font-semibold text-emerald-600">{q.options[q.correctIndex]}</span>
                </p>
              )}
            </div>
          )}
        </div>
        {hasAnswered && (
          <button onClick={() => {
            if (isCorrect) setScore((s) => s + 1);
            if (isLast) {
              setFinished(true);
            } else {
              setCurrent((c) => c + 1);
            }
          }}
            className="px-8 py-3 rounded-xl font-bold bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-lg hover:scale-105 transition-all"
          >
            {isLast ? '📊 Xem kết quả' : 'Tiếp →'}
          </button>
        )}
      </div>
    );
  }

  // === Finished (instant mode) ===
  if (finished) {
    if (mode === 'Import' && quizStyle === 'instant') {
      const total = questions.length;
      const correct = score;
      const wrong = total - correct;
      const pct = Math.round((correct / total) * 100);

      return (
        <div className="min-h-screen flex flex-col items-center justify-center gap-6 p-4 pb-24">
          <h1 className="text-3xl font-bold text-gray-800">🎉 Kết quả</h1>
          <div className="text-6xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-emerald-600 to-teal-600">{pct}%</div>
          <p className="text-gray-600 text-xl">
            ✅ {correct} / {total} đúng
            {wrong > 0 && <span className="text-red-400 ml-2">❌ {wrong} sai</span>}
          </p>
          <div className="w-full max-w-lg space-y-2 max-h-80 overflow-y-auto">
            {questions.map((q, i) => {
              const isCorrect = selectedAnswers[i] === q.correctIndex;
              return (
                <div key={i} className={`p-3 rounded-xl border-2 text-sm ${isCorrect ? 'border-emerald-200 bg-emerald-50' : 'border-red-200 bg-red-50'}`}>
                  <div className="flex items-start gap-2">
                    <span className={`font-bold ${isCorrect ? 'text-emerald-600' : 'text-red-500'}`}>{isCorrect ? '✅' : '❌'}</span>
                    <div className="flex-1">
                      <div className="font-semibold text-gray-800">{q.question}</div>
                      <div className="text-gray-500 mt-1">
                        {isCorrect ? (
                          <span className="text-emerald-600">✓ {q.options[q.correctIndex]}</span>
                        ) : (
                          <span>
                            <span className="text-red-500 line-through mr-2">{q.options[selectedAnswers[i]]}</span>
                            <span className="text-emerald-600">✓ {q.options[q.correctIndex]}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex gap-3">
            <button onClick={() => { setShowImportConfig(true); setFinished(false); }} className="bg-white border border-gray-200 text-gray-700 font-bold py-3 px-6 rounded-xl shadow-sm">
              Nhập lại
            </button>
            {wrong > 0 && (
              <button onClick={handleRetryWrong} className="bg-gradient-to-r from-amber-400 to-orange-500 text-white font-bold py-3 px-6 rounded-xl shadow-lg hover:scale-105 transition-all">
                🔄 Làm lại {wrong} câu sai
              </button>
            )}
            <button onClick={() => { setMode(null); setFinished(false); }} className="bg-white border border-gray-200 text-gray-700 font-bold py-3 px-6 rounded-xl shadow-sm">
              Đổi mode
            </button>
          </div>
        </div>
      );
    }
    const pct = Math.round((score / questions.length) * 100);
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-6 p-4">
        <h1 className="text-4xl font-bold text-gray-800">🎉 Kết quả</h1>
        <div className="text-6xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-emerald-600 to-teal-600">{pct}%</div>
        <p className="text-gray-600 text-xl">{score} / {questions.length} đúng</p>
        <div className="flex gap-4 mt-4">
          <button
            onClick={() => mode === 'Import' ? setShowImportConfig(true) : startQuiz(mode)}
            className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold py-3 px-6 rounded-xl shadow"
          >
            Thử lại
          </button>
          <button onClick={() => setMode(null)} className="bg-white border border-gray-200 text-gray-700 font-bold py-3 px-6 rounded-xl shadow-sm">
            Đổi mode
          </button>
        </div>
      </div>
    );
  }

  // === Instant quiz in progress (Kana/Vocabulary/Grammar) ===
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-6 p-4 pb-24">
      <div className="w-full max-w-lg flex justify-between text-gray-500 text-sm">
        <span className="font-medium">{mode}</span>
        <span>Câu {current + 1}/{questions.length}</span>
        <span className="font-medium text-emerald-500">✓ {score}</span>
      </div>
      <div className="w-full max-w-lg h-2 bg-gray-200 rounded-full overflow-hidden">
        <div className="h-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all duration-1000 rounded-full" style={{ width: `${(timer / 10) * 100}%` }} />
      </div>
      <div className="text-gray-400 text-sm">{timer}s</div>
      <QuizCard
        question={questions[current].question}
        options={questions[current].options}
        correctIndex={questions[current].correctIndex}
        onAnswer={advance}
      />
    </div>
  );
}
