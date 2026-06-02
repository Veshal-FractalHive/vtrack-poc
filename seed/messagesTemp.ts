import { MessageTemplateType, TemplateType } from "../src/utils/index.js";
import { MessageTemplate } from "../src/models/db/message-template-model.js";
import connectDB from "../src/config/db.js";

const templates = [
  {
    content: "Welcome to {{studentName}}! We're excited to have you here 🎉",
    type: MessageTemplateType.WELCOME_MESSAGE,
    templateType: TemplateType.DASHBOARD_MESSAGES
  },
  {
    content: "Keep pushing forward {{studentName}} — every step counts! 💪",
    type: MessageTemplateType.MOTIVATION_MESSAGE,
    templateType: TemplateType.DASHBOARD_MESSAGES
  },
  {
    content: "Congratulations! You've maintained your streak for {{streakDays}} days! 🔥",
    type: MessageTemplateType.STREAK_ACHIEVEMENT_MESSAGE,
    templateType: TemplateType.DASHBOARD_MESSAGES
  },
  {
    content: "Amazing work {{studentName}}! You’re among the top performers this week! 🌟 Keep shining!",
    type: MessageTemplateType.HIGH_PERFORMERS,
    templateType: TemplateType.DASHBOARD_MESSAGES
  },
  {
    content: "Good job {{studentName}}! You're making steady progress. Keep up the great work! 👍",
    type: MessageTemplateType.MEDIUM_PERFORMERS,
    templateType: TemplateType.DASHBOARD_MESSAGES
  },
  {
    content: "Hey {{studentName}}, don’t give up! We’re here to support you — let’s get back on track together 💪",
    type: MessageTemplateType.NEEDS_SUPPORT,
    templateType: TemplateType.DASHBOARD_MESSAGES
  },
  {
    content: "A new quiz is now available: {{quizTitle}} 📝. Give it a try before the deadline!",
    type: MessageTemplateType.NEW_QUIZ_AVAILABLE,
    templateType: TemplateType.DASHBOARD_MESSAGES
  },
  {
    content: "Reminder: The quiz {{quizTitle}} deadline is approaching on {{deadlineDate}} ⏰. Don’t miss it!",
    type: MessageTemplateType.QUIZ_DEADLINE_REMINDER,
    templateType: TemplateType.DASHBOARD_MESSAGES
  },
  {
    content: "Your quiz results for {{quizTitle}} are now available! Check out your performance 📊",
    type: MessageTemplateType.RESULTS_AVAILABLE,
    templateType: TemplateType.DASHBOARD_MESSAGES
  }
];


export async function seedMessagesTemplates() {
    console.log("Seeding messages templates...");
    await connectDB();
    for (const template of templates) {
        await MessageTemplate.findOneAndUpdate({ type: template.type }, template, { upsert: true });
    }
    console.log("Messages templates seeded successfully!");
}