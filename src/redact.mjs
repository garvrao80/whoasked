// Hide things that look like secrets before they reach a screen, a screenshot or a model.
const PATTERNS = [
  /\b(?:sk|pk|rk)[-_](?:live|test|proj|ant|or)?[-_]?[A-Za-z0-9_-]{16,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
];
export function redact(text) {
  let out = String(text ?? '');
  for (const p of PATTERNS) out = out.replace(p, '[hidden]');
  return out
    .replace(/(:\/\/[^\s:/@]+:)[^\s@/]+@/g, '$1[hidden]@')
    .replace(/((?:api[_-]?key|secret|token|passw(?:or)?d)["']?\s*[:=]\s*["'])[A-Za-z0-9+/_=.-]{16,}(["'])/gi, '$1[hidden]$2');
}
