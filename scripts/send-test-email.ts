/**
 * Sample script to send a test Quiz Approval Request email.
 * Requires: SMTP_* env vars, MongoDB, and the QUIZ_APPROVAL_REQUEST template in DB (run seed if needed).
 *
 * Usage: npm run send-test-email
 */
import '../src/config/env.js';
import connectDB from '../src/config/db.js';
import {
  getNotificationService,
  EmailTemplateKey,
} from '../src/services/notification/index.js';
import logger from '../src/config/logger.js';

async function main() {
  try {
    await connectDB();

    const notificationService = getNotificationService();

    await notificationService.sendNotification({
      templateKey: EmailTemplateKey.QUIZ_APPROVAL_REQUEST,
      to: ['ajith@fractalhive.com'],
      variables: {
        recipient_name: 'Admin',
        quiz_name: 'Algebra Fundamentals - Chapter 5',
        teacher_name: 'Shruthi Pathak',
        subject: 'Mathematics',
        class_name: '4-A',
        publish_date: 'December 17, 2024',
        approval_link: 'https://your-app.example.com/admin/quizzes/123',
        button_text: 'Review Quiz',
        platform_name: 'Ether Elevate',
        team_signature: 'The Ether Elevate Team',
      },
    });

    logger.info('Test notification sent successfully');
    process.exit(0);
  } catch (err) {
    logger.error('Failed to send test notification', err);
    process.exit(1);
  }
}

main();
