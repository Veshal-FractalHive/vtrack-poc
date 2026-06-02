export enum MessageTemplateTypeCategory {
  WELCOME_MESSAGE = 'welcome-message',
  MOTIVATION_MESSAGE = 'motivation-message',
  STREAK_ACHIEVEMENT_MESSAGE = 'streak-achievement-message',
  HIGH_PERFORMERS = 'high-performers',
  MEDIUM_PERFORMERS = 'medium-performers',
  NEEDS_SUPPORT = 'needs-support',
  NEW_QUIZ_AVAILABLE = 'new-quiz-available',
  QUIZ_DEADLINE_REMINDER = 'quiz-deadline-reminder',
  RESULTS_AVAILABLE = 'results-available',
}

export enum MessageTemplateType {
  DASHBOARD_MESSAGES = 'dashboard-messages',
  REPORT_MESSAGES = 'report-messages',
  NOTIFICATIONS = 'notifications',
}

export enum SystemPromptsType {
  QUESTION_CREATION_PROMPT = 'question-creation-prompt',
  QUESTION_REGENERATION_PROMPT = 'question-regeneration-prompt',
  SAMPLE_QUESTIONS_SECTION = 'sample-questions-section',
}
