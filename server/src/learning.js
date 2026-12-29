export const lessonCatalog = Object.freeze({
  focus: {
    xp: 25,
    answers: ['Одна приоритетная задача', 'Короткий временной блок']
  },
  body: {
    xp: 30,
    answers: ['Регулярность и восстановление']
  }
});

export function getLevel(xp) {
  return Math.floor(xp / 100) + 1;
}

export function normalizeAnswer(value) {
  return value.trim().toLocaleLowerCase('ru').replace(/[.!?]/g, '');
}
