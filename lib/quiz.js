// Pure functions: no database access, so they are easy to test.
import { localDateKey, localDayStart } from './dashboard.js';

const DAY = 86400000;
const FALLBACK_RELATIONS = ['Son', 'Daughter', 'Wife', 'Husband', 'Friend', 'Sister', 'Brother', 'Grandson', 'Granddaughter', 'Neighbour'];

const norm = (s) => String(s || '').trim().toLowerCase();
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// 10 questions if there are 10+ photos, otherwise up to 5. Needs at least 2 people.
export function quizLength(photoCount) {
  if (photoCount < 2) return 0;
  return photoCount >= 10 ? 10 : Math.min(photoCount, 5);
}

function pickOptions(correct, pool, size = 3) {
  const seen = new Set([norm(correct)]);
  const others = [];
  for (const item of shuffle(pool)) {
    if (seen.has(norm(item))) continue;
    seen.add(norm(item));
    others.push(item);
    if (others.length === size - 1) break;
  }
  return shuffle([correct, ...others]);
}

export function isCorrect(memory, kind, chosen) {
  if (chosen === null || chosen === undefined) return false; // "I'm not sure"
  return norm(chosen) === norm(kind === 'name' ? memory.name : memory.relationship);
}

// history = recent answers [{ memory, correct }] so people the patient finds harder come up more often
export function buildQuiz(memories, history = []) {
  const withPhoto = memories.filter((m) => m.photoUrl);
  const count = quizLength(withPhoto.length);
  if (!count) return [];

  const tally = new Map();
  for (const h of history) {
    const t = tally.get(String(h.memory)) || { right: 0, total: 0 };
    t.total += 1;
    if (h.correct) t.right += 1;
    tally.set(String(h.memory), t);
  }

  const chosen = withPhoto
    .map((m) => {
      const t = tally.get(String(m._id));
      return { m, score: (t ? t.right / t.total : 0.5) + Math.random() * 0.5 };
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, count)
    .map((x) => x.m);

  const names = memories.map((m) => m.name);
  const relations = [...memories.map((m) => m.relationship), ...FALLBACK_RELATIONS];

  return shuffle(chosen).map((m) => {
    let kind = Math.random() < 0.5 ? 'name' : 'relationship';
    let options = kind === 'name' ? pickOptions(m.name, names) : pickOptions(m.relationship, relations);
    if (options.length < 2) {
      kind = 'relationship';
      options = pickOptions(m.relationship, relations);
    }
    return {
      memoryId: String(m._id),
      kind,
      prompt: kind === 'name' ? 'Who is this?' : 'How is this person related to you?',
      photoUrl: m.photoUrl,
      options,
      answer: kind === 'name' ? m.name : m.relationship,
      name: m.name,
      relationship: m.relationship,
      story: m.story || '',
    };
  });
}

const bucket = () => ({ answered: 0, correct: 0 });
const sum = (list) => list.reduce((t, b) => ({ answered: t.answered + b.answered, correct: t.correct + b.correct }), bucket());
const rate = (b) => (b.answered ? Math.round((b.correct / b.answered) * 100) : null);
const trendOf = (before, recent, min) => {
  if (before.answered < min || recent.answered < min) return 'unknown';
  const diff = rate(recent) - rate(before);
  return diff >= 8 ? 'up' : diff <= -8 ? 'down' : 'steady';
};

export function buildQuizStats({ answers = [], memories = [], now = new Date(), tzOffsetMinutes = 0, days = 30 }) {
  const today = localDayStart(now, tzOffsetMinutes).getTime();
  const keys = Array.from({ length: days }, (_, i) =>
    localDateKey(new Date(today - (days - 1 - i) * DAY + 12 * 3600000), tzOffsetMinutes)
  );
  const index = new Map(keys.map((k, i) => [k, i]));
  const daily = keys.map(bucket);
  const people = new Map();

  for (const a of answers) {
    const i = index.get(a.dateKey);
    if (i === undefined) continue;
    const hit = a.correct ? 1 : 0;
    daily[i].answered += 1;
    daily[i].correct += hit;

    const id = String(a.memory);
    const p = people.get(id) || { all: bucket(), early: bucket(), late: bucket(), last: null };
    const half = i >= days / 2 ? p.late : p.early;
    for (const b of [p.all, half]) { b.answered += 1; b.correct += hit; }
    if (!p.last || a.at > p.last) p.last = a.at;
    people.set(id, p);
  }

  const list = memories.filter((m) => m.photoUrl).map((m) => {
    const p = people.get(String(m._id));
    const all = p?.all ?? bucket();
    const percent = rate(all);
    const status = all.answered < 2 ? 'new' : percent >= 80 ? 'strong' : percent >= 50 ? 'learning' : 'needs_help';
    return {
      memoryId: String(m._id), name: m.name, relationship: m.relationship, photoUrl: m.photoUrl,
      answered: all.answered, correct: all.correct, percent,
      trend: p ? trendOf(p.early, p.late, 2) : 'unknown',
      status, lastAskedAt: p?.last ?? null,
    };
  });
  const order = { needs_help: 0, learning: 1, new: 2, strong: 3 };
  list.sort((a, b) => order[a.status] - order[b.status] || (a.percent ?? 101) - (b.percent ?? 101) || a.name.localeCompare(b.name));

  const total = sum(daily);
  const recent = sum(daily.slice(-10));
  const previous = sum(daily.slice(-20, -10));
  return {
    daysPlayed: daily.filter((d) => d.answered > 0).length,
    totalAnswered: total.answered,
    overall: { percent: rate(total), recentPercent: rate(recent), previousPercent: rate(previous), trend: trendOf(previous, recent, 3) },
    daily: keys.map((date, i) => ({ date, answered: daily[i].answered, percent: rate(daily[i]) })),
    people: list,
    missingPhotoCount: memories.filter((m) => !m.photoUrl).length,
  };
}