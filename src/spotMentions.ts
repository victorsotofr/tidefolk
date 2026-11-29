import { spots } from './catalogue.ts';

const names = new Map<string, { id: string; name: string }[]>();
const key = (text: string) => text.toLowerCase().replace(/’/g, "'");
for (const spot of spots) {
  if (spot.facility || /^(?:wind)?surf(?:ing)? spot$/i.test(spot.name)) continue;
  const aliases = new Set([spot.name, spot.name.replace(/\s+\([^)]*\)$/, '')]);
  for (const name of aliases) {
    if (name.length < 3) continue;
    const list = names.get(key(name)) ?? [];
    list.push({ id: spot.id, name });
    names.set(key(name), list);
  }
}
const alternatives = [...names.keys()].sort((a, b) => b.length - a.length)
  .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/'/g, "['’]"));
const mentionPattern = new RegExp('(?<![\\p{L}\\p{N}])(?:' + alternatives.join('|') + ')(?![\\p{L}\\p{N}])', 'giu');

export function spotMentions(text: string, preferred: string[] = []) {
  const parts: { text: string; id?: string }[] = [];
  let start = 0;
  for (const match of text.matchAll(mentionPattern)) {
    const candidates = names.get(key(match[0])) ?? [];
    const context = candidates.filter((candidate) => preferred.includes(candidate.id));
    const spot = context.length === 1 ? context[0]
      : candidates.length === 1 && candidates[0].name === match[0] ? candidates[0] : undefined;
    if (!spot) continue;
    if (match.index > start) parts.push({ text: text.slice(start, match.index) });
    parts.push({ text: match[0], id: spot.id });
    start = match.index + match[0].length;
  }
  if (start < text.length) parts.push({ text: text.slice(start) });
  return parts;
}
