'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import FlashCard from '@/app/components/FlashCard';
import { FlashcardSession, createSession, getActiveSession, loadSessions, setActiveSessionId, subscribeToSessions } from '@/lib/flashcard-sessions';

export default function N3FlashcardPage() {
  const [sessions, setSessions] = useState<FlashcardSession[]>([]);
  const [activeId, setActiveId] = useState('');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState('');

  async function refresh() {
    try {
      setLoadError('');
      const loaded = await loadSessions(true);
      const active = await getActiveSession(loaded);
      setSessions(loaded);
      if (active) { setActiveId(active.id); setActiveSessionId(active.id); }
      setCurrentIndex(0);
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'Không tải được dữ liệu flashcard.');
    } finally { setReady(true); }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    const unsubscribe = subscribeToSessions(() => { void refresh(); });
    return () => { window.clearTimeout(timer); unsubscribe(); };
  }, []);

  const session = useMemo(() => sessions.find((item) => item.id === activeId) || sessions[0], [sessions, activeId]);

  function selectSession(id: string) {
    setActiveId(id); setActiveSessionId(id); setCurrentIndex(0);
  }

  function goToPreviousCard() {
    setCurrentIndex((index) => Math.max(0, index - 1));
  }

  function goToNextCard(cardCount: number) {
    setCurrentIndex((index) => Math.min(cardCount - 1, index + 1));
  }

  useEffect(() => {
    const handleArrowNavigation = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(event.target.tagName)) return;
      const cardCount = sessions.find((item) => item.id === activeId)?.cards.length ?? 0;
      if (cardCount === 0) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setCurrentIndex((index) => Math.max(0, index - 1));
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        setCurrentIndex((index) => Math.min(cardCount - 1, index + 1));
      }
    };
    window.addEventListener('keydown', handleArrowNavigation);
    return () => window.removeEventListener('keydown', handleArrowNavigation);
  }, [activeId, sessions]);

  async function addSession() {
    try {
      const created = await createSession();
      const loaded = await loadSessions(true);
      setSessions(loaded); setActiveId(created.id); setCurrentIndex(0); setLoadError('');
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'Không tạo được session.');
    }
  }

  if (!ready) return <div className="flex items-center justify-center min-h-[70vh] text-gray-400">Đang tải session...</div>;
  if (loadError && !session) return <div className="flex flex-col items-center justify-center min-h-[70vh] gap-3 text-center"><p className="text-red-600">{loadError}</p><button type="button" onClick={() => void refresh()} className="rounded-xl bg-indigo-500 px-4 py-2 text-white">Thử tải lại</button></div>;
  if (!session) return <div className="flex items-center justify-center min-h-[70vh] text-gray-400">Chưa có session.</div>;
  const cards = session.cards;
  const normalizedSearch = searchTerm.trim().toLocaleLowerCase();
  const filteredCards = normalizedSearch
    ? cards.filter((card) => [card.kanji, card.hiragana, card.meaning, card.type].some((value) => value.toLocaleLowerCase().includes(normalizedSearch)))
    : cards;

  function openCard(index: number) {
    const targetIndex = cards.findIndex((card) => card.id === filteredCards[index]?.id);
    if (targetIndex >= 0) {
      setCurrentIndex(targetIndex);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  return (
    <div className="min-h-screen p-4 pb-24 max-w-2xl mx-auto flex flex-col items-center justify-center">
      <div className="w-full flex items-center justify-between mb-5">
        <Link href="/" className="text-sm text-gray-400 hover:text-gray-600">← Trang chủ</Link>
        <span className="text-sm font-semibold text-indigo-500">Luyện N3 flashcard</span>
        <div className="flex items-center gap-3">
          <Link href="/n3-quiz" className="rounded-full bg-indigo-50 px-3 py-1.5 text-sm font-semibold text-indigo-600 hover:bg-indigo-100">Quiz 4 đáp án</Link>
          <Link href="/n3-grammar" className="rounded-full bg-amber-50 px-3 py-1.5 text-sm font-semibold text-amber-600 hover:bg-amber-100">Ngữ pháp N3</Link>
          <Link href="/import-flashcards" className="text-sm text-gray-400 hover:text-gray-600">Import</Link>
        </div>
      </div>

{loadError && <p className="text-center text-sm text-red-600 mb-4" role="alert">{loadError}</p>}
      <div className="w-full flex items-center gap-2 mb-6 overflow-x-auto pb-1" aria-label="Các session">
        {sessions.map((item) => (
          <button key={item.id} type="button" onClick={() => selectSession(item.id)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${item.id === session.id ? 'bg-indigo-500 text-white shadow' : 'bg-white text-gray-500 border border-gray-200 hover:border-indigo-300'}`}>
            {item.name} <span className="opacity-70">({item.cards.length})</span>
          </button>
        ))}
        <button type="button" onClick={addSession} className="shrink-0 h-9 w-9 rounded-full bg-indigo-100 text-indigo-600 text-xl font-semibold hover:bg-indigo-200" aria-label="Tạo session mới">+</button>
      </div>

      {cards.length === 0 ? (
        <div className="w-full rounded-3xl bg-white/80 border border-indigo-100 p-10 text-center shadow-sm">
          <p className="text-4xl mb-3">🈁</p>
          <h1 className="text-xl font-bold text-gray-800">{session.name} chưa có thẻ</h1>
          <p className="text-sm text-gray-500 mt-2">Import Kanji JSON để thêm thẻ vào đúng session đang chọn.</p>
          <Link href="/import-flashcards" className="inline-block mt-5 px-5 py-3 rounded-xl bg-indigo-500 text-white font-semibold shadow hover:bg-indigo-600">📥 Import vào session</Link>
        </div>
      ) : (
        <>
          <p className="text-sm text-gray-500 mb-6 font-medium">{currentIndex + 1} / {cards.length} thẻ</p>
          <FlashCard key={cards[currentIndex].id} front={cards[currentIndex].kanji} reading={cards[currentIndex].hiragana} meaning={cards[currentIndex].meaning} />
          <div className="flex items-center gap-3 mt-7">
            <button type="button" onClick={goToPreviousCard} disabled={currentIndex === 0} className="h-11 w-11 rounded-xl border border-gray-200 bg-white text-gray-700 text-xl font-semibold shadow-sm hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed" aria-label="Thẻ trước">←</button>
            <button type="button" onClick={() => goToNextCard(cards.length)} disabled={currentIndex === cards.length - 1} className="h-11 w-11 rounded-xl bg-indigo-500 text-white text-xl font-semibold shadow-sm hover:bg-indigo-600 disabled:opacity-40 disabled:cursor-not-allowed" aria-label="Thẻ tiếp theo">→</button>
          </div>
          <p className="text-xs text-gray-400 mt-4">Bấm vào thẻ để lật xem hiragana và nghĩa</p>
        </>
      )}

      {cards.length > 0 && (
        <section className="w-full mt-12" aria-labelledby="imported-words-heading">
          <div className="flex items-end justify-between gap-3 mb-4">
            <div>
              <h2 id="imported-words-heading" className="text-lg font-bold text-gray-800">Tất cả từ đã import</h2>
              <p className="text-sm text-gray-400 mt-1">Bấm vào một từ để mở thẻ đó</p>
            </div>
            <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-600">{cards.length} từ</span>
            </div>
            <div className="relative mb-4">
            <input
            type="search"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Tìm kanji, hiragana hoặc nghĩa..."
            aria-label="Tìm từ đã import"
            className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 pr-20 text-sm text-gray-700 shadow-sm outline-none transition placeholder:text-gray-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
            />
            {searchTerm && (
            <button type="button" onClick={() => setSearchTerm('')} aria-label="Xoá tìm kiếm" className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-xs font-semibold text-gray-400 hover:bg-gray-100 hover:text-gray-600">Xoá</button>
            )}
            </div>
            <p className="mb-3 text-xs text-gray-400" aria-live="polite">{normalizedSearch ? `Tìm thấy ${filteredCards.length} / ${cards.length} từ` : `Hiển thị ${cards.length} từ`}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="list">
            {filteredCards.map((card, index) => {
            const cardIndex = cards.findIndex((item) => item.id === card.id);
            const isCurrent = cardIndex === currentIndex;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => openCard(index)}
                  className={`group text-left rounded-2xl border p-4 transition hover:-translate-y-0.5 hover:shadow-md ${isCurrent ? 'border-indigo-400 bg-indigo-50/70 ring-2 ring-indigo-100' : 'border-gray-200 bg-white hover:border-indigo-200'}`}
                  role="listitem"
                  aria-current={isCurrent ? 'true' : undefined}
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-xs font-semibold text-gray-400">#{index + 1}</span>
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-gray-500">{card.type}</span>
                  </div>
                  <p className="mt-2 text-2xl font-bold text-gray-800">{card.kanji}</p>
                  <p className="mt-1 text-sm font-medium text-indigo-500">{card.hiragana}</p>
                  <p className="mt-2 text-sm leading-5 text-gray-600">{card.meaning}</p>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
