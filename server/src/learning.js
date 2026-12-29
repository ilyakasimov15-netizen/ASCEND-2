export const lessonCatalog = Object.freeze({
  focus: { xp:25, answers:['Одна приоритетная задача','Короткий временной блок'] },
  body: { xp:30, answers:['Регулярность и восстановление','Верно'] },
  memory: { xp:25, answers:['Повторять с интервалами','Могу ли объяснить её своими словами'] },
  habits: { xp:25, answers:['С маленького повторяемого действия','Вернуться к привычке при первой возможности',JSON.stringify(['Понятный сигнал','Маленький шаг','Стабильный контекст'])] },
  career: { xp:30, answers:['Практика на реальной задаче','Выбрать одно улучшение и проверить его',JSON.stringify(['План','Практика','Обратная связь','Корректировка'])] },
  recovery: { xp:25, answers:['Чередовать нагрузку и отдых','Снизить нагрузку и восстановиться','активное воспроизведение'] }
});

export function getLevel(xp) {
  return Math.floor(xp / 100) + 1;
}

export function normalizeAnswer(value) {
  return value.trim().toLocaleLowerCase('ru').replace(/[.!?]/g, '').replace(/\s+/g, ' ');
}
