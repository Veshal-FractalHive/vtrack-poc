// import { seedMessagesTemplates } from "./seed/messagesTemp.js";
import { seedEmailTemplates } from "./seed/email-templates.js";
import { seedPrompts } from "./seed/prompt.js";
import "./src/config/env.js";

try {
  await seedPrompts();
  await seedEmailTemplates();
  // await seedMessagesTemplates();
  process.exit(0);
} catch (error) {
  console.error("Failed to seed database:", error);
  process.exit(1);
}