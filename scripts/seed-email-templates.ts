/**
 * Seed only email templates to the database.
 * Usage: npm run seed:email-templates
 */
import '../src/config/env.js';
import { seedEmailTemplates } from '../seed/email-templates.js';

seedEmailTemplates()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
