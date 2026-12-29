export const lessonCatalog = Object.freeze({
  focus: { xp: 25 },
  body: { xp: 30 }
});

export function getLevel(xp) {
  return Math.floor(xp / 100) + 1;
}
