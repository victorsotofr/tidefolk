function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
/** Tolerates small typos ("gruissant", "leucatte") against any word of a name or place. */
export function typo(text: string, needle: string) {
  if (needle.length < 4) return false;
  const limit = needle.length >= 7 ? 2 : 1;
  return text.split(/[\s,'’-]+/).some((word) => word.length >= 4 &&
    distance(word, needle) <= limit);
}
