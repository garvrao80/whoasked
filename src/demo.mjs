// The made-up session: what --demo opens, and what the website shows.
import { fileURLToPath } from 'node:url';

export const demo = {
  agent: 'claude', id: 'demo', file: fileURLToPath(new URL('./demo/session.jsonl', import.meta.url)), at: Date.parse('2026-12-24T12:00:00Z'),
  cwd: '/home/asha/corner-shop', title: 'Add login to my shop, and a page where customers can see their past orders.', demo: true,
};
