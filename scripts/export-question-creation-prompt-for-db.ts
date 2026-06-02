/**
 * Exports the question-creation-prompt (with match_the_following) as a JSON string
 * for updating the SystemPrompts collection in the DB.
 *
 * Usage (from project root):
 *   npx tsx scripts/export-question-creation-prompt-for-db.ts
 *
 * Output: docs/question-creation-prompt-update.json
 *
 * To update the DB via API, send a PUT request with the "prompt" value from the JSON:
 *   PUT /admin/system-prompts/question-creation-prompt
 *   Body: { "prompt": "<paste the stringified prompt from the JSON file>" }
 *
 * Or use only the "prompt" key from the generated file for the request body.
 */

import { writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { getQuestionCreationPromptForDb } from '../seed/prompt.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = join(__dirname, '..', 'docs');
const outPath = join(outDir, 'question-creation-prompt-update.json');

const payload = getQuestionCreationPromptForDb();

try {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(outPath, payload, 'utf-8');
  console.log(`Wrote stringified prompt to ${outPath}`);
  console.log('Use the "prompt" value from this JSON in PUT /admin/system-prompts/question-creation-prompt');
} catch (err) {
  console.error(err);
  process.exit(1);
}
