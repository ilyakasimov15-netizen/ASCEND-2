const LESSONS = [
  { id: 'focus', title: 'Фокус и внимание', area: 'Интеллект', reason: 'Начни с управления вниманием — это база для остальных навыков.' },
  { id: 'body', title: 'База физической формы', area: 'Физическая форма', reason: 'Закрепи основу нагрузки и восстановления.' },
  { id: 'memory', title: 'Память и обучение', area: 'Интеллект', reason: 'Потренируй запоминание и активное воспроизведение.' },
  { id: 'habits', title: 'Сила привычек', area: 'Самодисциплина', reason: 'Преврати намерение в небольшое повторяемое действие.' },
  { id: 'career', title: 'Навыки и карьера', area: 'Карьера', reason: 'Переведи знания в практический навык.' },
  { id: 'recovery', title: 'Энергия и восстановление', area: 'Физическая форма', reason: 'Научись управлять нагрузкой и ресурсом.' }
];

export function buildAiraRecommendation({ completedLessons = [], dueReviews = [], hearts = 5 } = {}) {
  const completed = new Set(completedLessons);
  if (hearts <= 0) {
    return { kind: 'rest', title: 'Восстанови ресурс', description: 'Жизни закончатся не навсегда — дождись восстановления и возвращайся к практике.', action: null, reason: 'Сейчас уроки временно недоступны.' };
  }
  const review = dueReviews.find(item => item && LESSONS.some(lesson => lesson.id === item.lessonId));
  if (review) {
    const lesson = LESSONS.find(item => item.id === review.lessonId);
    return { kind: 'review', title: 'Закрепи знания', description: lesson.title, action: lesson.id, reason: 'Пора повторить материал, чтобы он сохранился надолго.' };
  }
  const next = LESSONS.find(lesson => !completed.has(lesson.id));
  if (next) return { kind: 'lesson', title: next.title, description: next.area, action: next.id, reason: next.reason };
  return { kind: 'mastery', title: 'Путь пройден', description: 'Все текущие уроки завершены.', action: null, reason: 'Продолжай закреплять знания — новые этапы появятся в маршруте.' };
}
