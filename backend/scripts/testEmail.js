import 'dotenv/config';
import { sendEmail } from '../utils/sendEmail.js';

const to = process.argv[2] || process.env.TEST_EMAIL;
if (!to) {
  console.log('Usage: node scripts/testEmail.js you@company.com');
  process.exit(1);
}

try {
  const result = await sendEmail({
    to,
    subject: 'VYNEX Resend test email',
    text: 'If you can read this, your VYNEX Resend API configuration works.',
    html: '<p>If you can read this, your <strong>VYNEX</strong> Resend API configuration works.</p>'
  });
  console.log('Result:', result);
} catch (err) {
  console.error('Test email failed:', err.message);
  process.exit(1);
}
