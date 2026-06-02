/**
 * Exports the question-regeneration-prompt as a JSON string for updating
 * the SystemPrompts collection in the DB (same workflow as creation prompt).
 *
 * Usage (from project root):
 *   npx tsx scripts/export-question-regeneration-prompt-for-db.ts
 *
 * Output: docs/question-regeneration-prompt-update.json
 *
 * To update the DB via API:
 *   PUT /admin/system-prompts/question-regeneration-prompt
 *   Body: { "prompt": "<paste the 'prompt' string from the JSON file>" }
 */

import { writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { getQuestionRegenerationPromptForDb } from '../seed/prompt.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = join(__dirname, '..', 'docs');
const outPath = join(outDir, 'question-regeneration-prompt-update.json');

const payload = getQuestionRegenerationPromptForDb();

try {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(outPath, payload, 'utf-8');
  console.log(`Wrote stringified prompt to ${outPath}`);
  console.log(
    'Use the "prompt" value from this JSON in PUT /admin/system-prompts/question-regeneration-prompt'
  );
} catch (err) {
  console.error(err);
  process.exit(1);
}
