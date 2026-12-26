// The message to paste back to the agent.
function where(c) {
  const e = c.evidence[0], line = e?.lines.find((l) => l.sign === '+' || l.sign === '$') ?? e?.lines[0];
  if (!line || line.sign === '“') return e?.file ? ` (${e.file})` : '';
  const text = line.text.length > 90 ? `${line.text.slice(0, 89)}…` : line.text.replace(/[.;,]+$/, '');
  return ` (${e.file ? `${e.file}: ` : ''}${text})`;
}

export function reply(cards, verdicts) {
  const by = (v) => cards.filter((c) => verdicts[c.id] === v);
  const undo = by('undo'), why = by('why'), keep = by('keep');
  if (!undo.length && !why.length) return '';
  const out = ['I went through the decisions you made in this session without asking me.'];
  if (undo.length) out.push(`Undo ${undo.length === 1 ? 'this' : 'these'}:\n${undo.map((c, i) => `${i + 1}. ${c.title}${where(c)}. ${c.undo}`).join('\n')}`);
  if (why.length) out.push(`Explain ${why.length === 1 ? 'this' : 'these'} before you change anything. Tell me why you did it and what else would have worked:\n${why.map((c, i) => `${i + 1}. ${c.title}${where(c)}`).join('\n')}`);
  if (keep.length) out.push(`${keep.length === 1 ? 'This is' : 'These are'} fine, leave ${keep.length === 1 ? 'it' : 'them'} as ${keep.length === 1 ? 'it is' : 'they are'}:\n${keep.map((c) => `- ${c.title}`).join('\n')}`);
  out.push('From now on, ask me before you make a call like these.');
  return out.join('\n\n');
}
