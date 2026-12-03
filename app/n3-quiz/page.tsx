'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  FlashcardSession,
  getActiveSession,
  loadSessions,
  setActiveSessionId,
  subscribeToSessions,
} from '@/lib/flashcard-sessions';
import { ImportedFlashcard } from '@/lib/imported-flashcards';

type Answer = {
  id: string;
  hiragana: string;
  meaning: string;
};

type Question = {
  card: ImportedFlashcard;
  answers: Answer[];
};

function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

function buildQuestion(card: ImportedFlashcard, pool: ImportedFlashcard[]): Question {
  const distractors = shuffle(
    pool.filter((item) => item.id !== card.id && item.meaning !== card.meaning),
  ).slice(0, 3);
  const answers = [card, ...distractors].map((item) => ({
    id: item.id,
    hiragana: item.hiragana,
    meaning: item.meaning,
  }));
  return { card, answers: shuffle(answers) };
}

export default function N3QuizPage() {
  const [sessions, setSessions] = useState<FlashcardSession[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  async function refresh() {
    try {
      setError('');
      const loaded = await loadSessions(true);
      const active = await getActiveSession(loaded);
      setSessions(loaded);
      setSelectedIds((current) => current.length ? current.filter((id) => loaded.some((session) => session.id === id)) : active ? [active.id] : loaded.slice(0, 1).map((session) => session.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được session.');
    } finally {
      setReady(true);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    const unsubscribe = subscribeToSessions(() => void refresh());
    return () => { window.clearTimeout(timer); unsubscribe(); };
  }, []);

  const selectedSessions = useMemo(() => sessions.filter((session) => selectedIds.includes(session.id)), [sessions, selectedIds]);
  const cards = useMemo(() => {
    const unique = new Map<string, ImportedFlashcard>();
    selectedSessions.flatMap((session) => session.cards).forEach((card) => {
      const key = `${card.kanji}|${card.hiragana}|${card.meaning}`;
      if (!unique.has(key)) unique.set(key, card);
    });
    return [...unique.values()];
  }, [selectedSessions]);
  const question = questions[questionIndex];
  const answered = selectedAnswer !== null;
  const isCorrect = answered && selectedAnswer === question?.card.id;

  function toggleSession(id: string) {
    setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  function startQuiz() {
    if (cards.length < 4) {
      setError('Cần ít nhất 4 từ khác nghĩa để tạo đủ 4 đáp án.');
      return;
    }
    const shuffledCards = shuffle(cards);
    setQuestions(shuffledCards.map((card) => buildQuestion(card, cards)));
    setQuestionIndex(0);
    setSelectedAnswer(null);
    setScore(0);
    setStarted(true);
    setError('');
    if (selectedIds[0]) setActiveSessionId(selectedIds[0]);
  }

  function chooseAnswer(answerId: string) {
    if (answered || !question) return;
    setSelectedAnswer(answerId);
    if (answerId === question.card.id) setScore((current) => current + 1);
  }

  function nextQuestion() {
    if (questionIndex >= questions.length - 1) return;
    setQuestionIndex((current) => current + 1);
    setSelectedAnswer(null);
  }

  function restart() {
    setStarted(false);
    setQuestions([]);
    setSelectedAnswer(null);
    setQuestionIndex(0);
    setScore(0);
  }

  if (!ready) return <div className="flex min-h-[70vh] items-center justify-center text-gray-400">Đang tải session...</div>;

  return (
    <div className="mx-auto min-h-screen max-w-2xl p-4 pb-24">
      <header className="mb-7 flex items-center justify-between">
        <Link href="/n3-flashcard" className="text-sm text-gray-400 hover:text-indigo-500">← Flashcard</Link>
        <h1 className="text-lg font-bold text-indigo-500">Trắc nghiệm mix session</h1>
        <Link href="/" className="text-sm text-gray-400 hover:text-gray-600">Trang chủ</Link>
      </header>

      {!started ? (
        <section className="rounded-3xl bg-white/90 p-6 shadow-sm ring-1 ring-indigo-100">
          <div className="mb-6">
            <p className="mb-1 text-sm font-semibold uppercase tracking-wide text-indigo-400">Quiz 4 đáp án</p>
            <h2 className="text-2xl font-bold text-gray-800">Chọn session để trộn câu hỏi</h2>
            <p className="mt-2 text-sm text-gray-500">Mỗi câu hiển thị kanji, bạn chọn nghĩa đúng trong 4 đáp án.</p>
          </div>
          <div className="space-y-3">
            {sessions.map((session) => (
              <label key={session.id} className={`flex cursor-pointer items-center justify-between rounded-2xl border p-4 transition ${selectedIds.includes(session.id) ? 'border-indigo-400 bg-indigo-50' : 'border-gray-200 bg-white hover:border-indigo-200'}`}>
                <span>
                  <span className="block font-semibold text-gray-800">{session.name}</span>
                  <span className="text-sm text-gray-400">{session.cards.length} từ</span>
                </span>
                <input type="checkbox" checked={selectedIds.includes(session.id)} onChange={() => toggleSession(session.id)} className="h-5 w-5 accent-indigo-500" />
              </label>
            ))}
          </div>
          <div className="mt-5 flex items-center justify-between rounded-xl bg-indigo-50 px-4 py-3 text-sm text-indigo-700">
            <span>Tổng từ sau khi gộp</span><strong>{cards.length} từ</strong>
          </div>
          {error && <p className="mt-4 text-sm text-red-600" role="alert">{error}</p>}
          <button type="button" onClick={startQuiz} disabled={!selectedIds.length || !sessions.length} className="mt-6 w-full rounded-2xl bg-indigo-500 px-5 py-3 font-semibold text-white shadow-sm transition hover:bg-indigo-600 disabled:cursor-not-allowed disabled:opacity-40">Bắt đầu trắc nghiệm →</button>
        </section>
      ) : question ? (
        <section>
          <div className="mb-5 flex items-center justify-between text-sm text-gray-500"><span>Câu {questionIndex + 1} / {questions.length}</span><span>Đúng {score}</span></div>
          <div className="rounded-3xl bg-gradient-to-r from-indigo-400 to-violet-600 px-6 py-12 text-center text-white shadow-lg shadow-indigo-200">
            <p className="text-6xl font-bold tracking-widest">{question.card.kanji}</p>
            <p className="mt-4 text-lg text-indigo-100">Chọn nghĩa đúng</p>
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {question.answers.map((answer, index) => {
              const correct = answered && answer.id === question.card.id;
              const wrong = answered && answer.id === selectedAnswer && !correct;
              return <button key={`${answer.id}-${index}`} type="button" onClick={() => chooseAnswer(answer.id)} className={`rounded-2xl border bg-white p-4 text-left text-base font-medium shadow-sm transition ${correct ? 'border-emerald-400 bg-emerald-50 text-emerald-700' : wrong ? 'border-red-400 bg-red-50 text-red-700' : 'border-gray-200 text-gray-700 hover:border-indigo-400 hover:bg-indigo-50'}`}><span className="mr-3 inline-flex h-7 w-7 items-center justify-center rounded-full bg-gray-100 text-sm text-gray-500">{String.fromCharCode(65 + index)}</span><span className="block text-lg font-semibold">{answer.hiragana}</span><span className="mt-1 block text-sm font-normal text-gray-500">{answer.meaning}</span></button>;
            })}
          </div>
          {answered && <div className={`mt-5 rounded-2xl px-4 py-3 text-sm ${isCorrect ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{isCorrect ? '✓ Chính xác!' : `Đáp án đúng: ${question.card.meaning}`} · {question.card.hiragana}</div>}
          <div className="mt-6 flex gap-3"><button type="button" onClick={restart} className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-600">Đổi session</button>{questionIndex < questions.length - 1 ? <button type="button" disabled={!answered} onClick={nextQuestion} className="flex-1 rounded-xl bg-indigo-500 px-4 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">Câu tiếp theo →</button> : answered && <button type="button" onClick={restart} className="flex-1 rounded-xl bg-indigo-500 px-4 py-3 font-semibold text-white">Làm lại</button>}</div>
          {questionIndex === questions.length - 1 && answered && <p className="mt-6 text-center text-lg font-bold text-gray-800">Kết quả: {score} / {questions.length}</p>}
        </section>
      ) : null}
    </div>
  );
}
