import connectDB from '../src/config/db.js';
import {
  EmailTemplate,
  EmailTemplateStatus,
} from '../src/models/db/email-template-model.js';
import { EmailTemplateKey } from '../src/services/notification/constants.js';

const QUIZ_APPROVAL_HTML = `
<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>Quiz Approval Request</title>
  <!--[if mso]>
  <noscript>
    <xml>
      <o:OfficeDocumentSettings>
        <o:PixelsPerInch>96</o:PixelsPerInch>
      </o:OfficeDocumentSettings>
    </xml>
  </noscript>
  <![endif]-->
  <style>
    :root {
      color-scheme: light;
      supported-color-schemes: light;
    }
    
    /* Anti-Dark Mode Hack for Text Colors (Overrides Gmail auto-inversion) */
    .text-main, .text-main * { color: #374151 !important; -webkit-text-fill-color: #374151 !important; }
    .text-dark, .text-dark * { color: #1F2937 !important; -webkit-text-fill-color: #1F2937 !important; }
    .text-green, .text-green * { color: #05B464 !important; -webkit-text-fill-color: #05B464 !important; }
    .text-muted, .text-muted * { color: #A3A3A3 !important; -webkit-text-fill-color: #A3A3A3 !important; }
    .text-blue, .text-blue * { color: #60A5FA !important; -webkit-text-fill-color: #60A5FA !important; }
    .btn-text, .btn-text * { color: #ffffff !important; -webkit-text-fill-color: #ffffff !important; }
    .email-wrapper {
      border-radius: 16px;
      border: none !important;
      overflow: hidden;
    }
  </style>
</head>
<body class="body" style="margin: 0; padding: 0; font-family: 'Outfit', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #374151;">
  <div>
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="padding: 24px 0;">
      <tr>
        <td align="center">
          <table width="600" cellpadding="0" cellspacing="0" border="0" class="email-wrapper" style="margin: 0 auto; border-radius: 16px; border: none; overflow: hidden;">
            <tr>
              <td style="padding: 32px 32px 0 32px; text-align: left;">
                <img src="https://ether-elevate-internal-storage.s3.ap-south-1.amazonaws.com/static/elevateLogo.png" alt="Elevate Logo" style="display: block; height: 28px; width: auto; border: 0;" />
              </td>
            </tr>
            <tr>
              <td style="padding: 24px 0 0 0; text-align: center;">
                <img src="https://ether-elevate-internal-storage.s3.ap-south-1.amazonaws.com/static/quiz_approval_request.png" alt="Quiz Approval Request" style="display: block; max-width: 100%; width: 600px; height: auto; border: 0; border-radius: 16px;" />
              </td>
            </tr>
            <tr>
              <td style="padding: 32px 32px 20px 32px;">
                <p class="text-dark" style="margin: 0 0 20px 0; font-size: 15px; color: #1F2937;">Dear {{recipient_name}},</p>
                <p class="text-main" style="margin: 0 0 20px 0; font-size: 15px; line-height: 1.6; color: #374151;">
                  A new quiz has been submitted for your review and approval on the {{platform_name}} platform.
                </p>
                <p class="text-main" style="margin: 0 0 24px 0; font-size: 15px; line-height: 1.6; color: #374151;">
                  Please find the details below:
                </p>
                
                <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom: 32px;">
                  <tr>
                    <td class="text-muted" style="padding: 0 16px 12px 0; font-size: 15px; color: #A3A3A3; text-align: right; width: 140px; vertical-align: top;">Quiz Name:</td>
                    <td class="text-green" style="padding: 0 0 12px 0; font-size: 15px; color: #05B464; font-weight: 500; text-align: left; vertical-align: top;">{{quiz_name}}</td>
                  </tr>
                  <tr>
                    <td class="text-muted" style="padding: 0 16px 12px 0; font-size: 15px; color: #A3A3A3; text-align: right; vertical-align: top;">Teacher Name:</td>
                    <td class="text-green" style="padding: 0 0 12px 0; font-size: 15px; color: #05B464; font-weight: 500; text-align: left; vertical-align: top;">{{teacher_name}}</td>
                  </tr>
                  <tr>
                    <td class="text-muted" style="padding: 0 16px 12px 0; font-size: 15px; color: #A3A3A3; text-align: right; vertical-align: top;">Subject:</td>
                    <td class="text-green" style="padding: 0 0 12px 0; font-size: 15px; color: #05B464; font-weight: 500; text-align: left; vertical-align: top;">{{subject}}</td>
                  </tr>
                  <tr>
                    <td class="text-muted" style="padding: 0 16px 12px 0; font-size: 15px; color: #A3A3A3; text-align: right; vertical-align: top;">Class:</td>
                    <td class="text-green" style="padding: 0 0 12px 0; font-size: 15px; color: #05B464; font-weight: 500; text-align: left; vertical-align: top;">{{class_name}}</td>
                  </tr>
                  <tr>
                    <td class="text-muted" style="padding: 0 16px 0 0; font-size: 15px; color: #A3A3A3; text-align: right; vertical-align: top;">Publish Date:</td>
                    <td class="text-green" style="padding: 0 0 0 0; font-size: 15px; color: #05B464; font-weight: 500; text-align: left; vertical-align: top;">{{publish_date}}</td>
                  </tr>
                </table>

                <p class="text-main" style="margin: 0 0 32px 0; font-size: 15px; line-height: 1.6; color: #374151;">
                  Please review the quiz and complete the approval process at your earliest convenience.
                </p>
                <p class="text-main" style="margin: 0 0 8px 0; font-size: 15px; color: #374151;">Best regards,</p>
                <p class="text-main" style="margin: 0 0 28px 0; font-size: 15px; color: #374151;">{{team_signature}}</p>
                <p class="text-muted" style="margin: 0 0 36px 0; font-size: 14px; color: #A3A3A3;">NOTE: This is a system-generated email. Please do not reply.</p>
                
                <p style="margin: 0; text-align: center;">
                  <a href="{{approval_link}}" style="display: inline-block; padding: 12px 32px; background-color: #7a5bf9; color: #ffffff; text-decoration: none; font-size: 16px; font-weight: 500; border-radius: 6px;"><span class="btn-text" style="color: #ffffff;">{{button_text}}</span></a>
                </p>
              </td>
            </tr>
            <tr>
              <td class="text-main" style="padding: 24px 32px 12px 32px; font-size: 13px; color: #374151; text-align: center;">
                © Ether | All Rights Reserved | <a href="https://www.joinether.in" class="text-blue" style="color: #60A5FA; text-decoration: none;">www.joinether.in</a>
              </td>
            </tr>
            <tr>
              <td class="text-muted" style="padding: 0 32px 24px 32px; font-size: 13px; color: #A3A3A3; text-align: center;">
                © joinether.in
              </td>
            </tr>
            <tr>
              <td style="padding: 0 32px 40px 32px; text-align: center;">
                <img src="https://ether-elevate-internal-storage.s3.ap-south-1.amazonaws.com/static/EtherLogo.png" alt="Ether Logo" style="display: inline-block; height: 20px; width: auto; border: 0;" />
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </div>
</body>
</html>
`.trim();

const emailTemplates = [
  {
    template_name: 'Quiz Approval Request',
    template_key: EmailTemplateKey.QUIZ_APPROVAL_REQUEST,
    subject: 'Quiz Approval Request - {{quiz_name}}',
    body_html: QUIZ_APPROVAL_HTML,
    placeholders: [
      'recipient_name',
      'quiz_name',
      'teacher_name',
      'subject',
      'class_name',
      'publish_date',
      'approval_link',
      'button_text',
      'platform_name',
      'team_signature',
    ],
    status: EmailTemplateStatus.ACTIVE,
    version: 1,
    created_by: 'system',
    updated_by: 'system',
  },
];

export async function seedEmailTemplates() {
  try {
    console.log('Seeding email templates...');
    await connectDB();

    for (const t of emailTemplates) {
      const existing = await EmailTemplate.findOne({
        template_key: t.template_key,
      });
      if (existing) {
        await EmailTemplate.updateOne(
          { template_key: t.template_key },
          {
            template_name: t.template_name,
            subject: t.subject,
            body_html: t.body_html,
            placeholders: t.placeholders,
            updated_by: t.updated_by,
          }
        );
        console.log(`  Updated: ${t.template_name} (${t.template_key})`);
      } else {
        await EmailTemplate.create(t);
        console.log(`  ✓ ${t.template_name} (${t.template_key}) created`);
      }
    }

    console.log('✅ Email templates seed completed.');
  } catch (error) {
    console.error('❌ Error seeding email templates:', error);
    throw error;
  }
}
