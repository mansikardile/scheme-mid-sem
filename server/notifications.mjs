import express from 'express';
import nodemailer from 'nodemailer';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import { config } from './config.mjs';
import { getUserRecord } from './db.mjs';

function getSmtpConfig() {
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const host = (process.env.SMTP_HOST || (user.endsWith('@gmail.com') ? 'smtp.gmail.com' : '')).trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const from = (process.env.SMTP_FROM || user).trim();
  return { host, port, user, pass, from, configured: Boolean(host && user && pass) };
}

function getSmsConfig() {
  const twilioSid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const twilioToken = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  const twilioFrom = (process.env.TWILIO_FROM_NUMBER || '').trim();
  const fast2smsKey = (process.env.FAST2SMS_API_KEY || '').trim();
  const useAwsSns = process.env.AWS_SNS_SMS_ENABLED === 'true';

  if (twilioSid && twilioToken && twilioFrom) {
    return { provider: 'twilio', twilioSid, twilioToken, twilioFrom, configured: true };
  }
  if (fast2smsKey) {
    return { provider: 'fast2sms', fast2smsKey, configured: true };
  }
  if (useAwsSns) {
    return { provider: 'sns', configured: true };
  }
  return { provider: 'none', configured: false };
}

function normalizeIndianPhone(rawPhone) {
  if (!rawPhone) return '';
  const digits = String(rawPhone).replace(/[^\d+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('+')) return digits;
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return digits;
}

function resolveReminderDate(deadline) {
  if (deadline && !/ongoing|open|rolling|n\/a/i.test(deadline)) {
    const parsed = new Date(deadline);
    if (!Number.isNaN(parsed.getTime()) && parsed.getTime() > Date.now() - 86400000) {
      const reminder = new Date(parsed);
      reminder.setDate(reminder.getDate() - 2);
      if (reminder.getTime() < Date.now()) {
        reminder.setTime(Date.now() + 86400000);
      }
      reminder.setUTCHours(4, 30, 0, 0); // 10:00 AM IST
      return reminder;
    }
  }
  const fallback = new Date();
  fallback.setDate(fallback.getDate() + 7);
  fallback.setUTCHours(4, 30, 0, 0); // 10:00 AM IST
  return fallback;
}

function formatIcsUtc(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

function escapeIcsText(text = '') {
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function buildCalendarInvite({ toEmail, toName, fromEmail, scheme }) {
  const start = resolveReminderDate(scheme.deadline);
  const end = new Date(start.getTime() + 30 * 60 * 1000);
  const docsText = (scheme.requiredDocuments || [])
    .slice(0, 5)
    .map((d) => `- ${d.name}${d.mandatory ? ' (Mandatory)' : ''}`)
    .join('\n');

  const description = [
    `Scheme: ${scheme.title}`,
    `Ministry/Org: ${scheme.ministryOrOrganization || 'Government / CSR'}`,
    `Benefit: ${scheme.financialBenefitText || 'See portal'}`,
    `Deadline: ${scheme.deadline || 'Ongoing'}`,
    docsText ? `Key Documents:\n${docsText}` : '',
    `Apply Official Portal: ${scheme.officialPortalUrl || 'https://www.myscheme.gov.in'}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const content = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Scheme Sathi//Welfare Reminder//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:REQUEST',
    'BEGIN:VEVENT',
    `UID:${scheme.id || 'scheme'}-${Date.now()}@schemesathi.in`,
    `DTSTAMP:${formatIcsUtc(new Date())}`,
    `DTSTART:${formatIcsUtc(start)}`,
    `DTEND:${formatIcsUtc(end)}`,
    `ORGANIZER;CN="Scheme Sathi":mailto:${fromEmail}`,
    `ATTENDEE;CN="${escapeIcsText(toName || toEmail)}";ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${toEmail}`,
    `SUMMARY:${escapeIcsText(`Apply Reminder: ${scheme.title}`)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    `LOCATION:${escapeIcsText(scheme.officialPortalUrl || 'Online Portal')}`,
    `URL:${scheme.officialPortalUrl || 'https://www.myscheme.gov.in'}`,
    'STATUS:CONFIRMED',
    'SEQUENCE:0',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`Reminder to apply for ${scheme.title}`)}`,
    'TRIGGER:-PT1H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  return { content, reminderDate: start };
}

async function sendRealEmail({ toEmail, toName, scheme }) {
  const smtp = getSmtpConfig();
  if (!smtp.configured) {
    return { sent: false, reason: 'Email SMTP not configured in .env (SMTP_USER / SMTP_PASS).' };
  }
  if (!toEmail) {
    return { sent: false, reason: 'No email address on user profile.' };
  }

  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    auth: {
      user: smtp.user,
      pass: smtp.pass,
    },
  });

  const docs = (scheme.requiredDocuments || [])
    .slice(0, 6)
    .map(d => `<li>${d.name}${d.mandatory ? ' <strong>(Mandatory)</strong>' : ''}</li>`)
    .join('');

  const textBody = [
    `Namaste ${toName || 'Citizen'},`,
    '',
    `You saved "${scheme.title}" on Scheme Sathi.`,
    `Ministry / Org: ${scheme.ministryOrOrganization || 'Government / CSR'}`,
    `Benefit: ${scheme.financialBenefitText || 'See portal'}`,
    `Deadline: ${scheme.deadline || 'Ongoing'}`,
    `Official Portal: ${scheme.officialPortalUrl || 'https://www.myscheme.gov.in'}`,
    '',
    'Track your shortlisted schemes anytime in your Scheme Sathi Dashboard.',
  ].join('\n');

  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
      <div style="background: #0f172a; color: #ffffff; padding: 18px 24px;">
        <h2 style="margin: 0; font-size: 18px;">Scheme Sathi — Saved Scheme Alert</h2>
      </div>
      <div style="padding: 20px 24px; color: #1e293b; line-height: 1.6;">
        <p>Namaste <strong>${toName || 'Citizen'}</strong>,</p>
        <p>Here are the details for the scheme you shortlisted:</p>
        <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px 16px; margin: 14px 0;">
          <h3 style="margin: 0 0 8px 0; color: #047857;">${scheme.title}</h3>
          <p style="margin: 4px 0;"><strong>Provider:</strong> ${scheme.ministryOrOrganization || 'N/A'}</p>
          <p style="margin: 4px 0;"><strong>Benefit:</strong> ${scheme.financialBenefitText || 'See portal'}</p>
          <p style="margin: 4px 0;"><strong>Deadline:</strong> ${scheme.deadline || 'Ongoing'}</p>
        </div>
        ${docs ? `<p><strong>Key Documents:</strong></p><ul>${docs}</ul>` : ''}
        <p style="margin-top: 18px;">
          <a href="${scheme.officialPortalUrl || '#'}" style="display: inline-block; background: #059669; color: #ffffff; padding: 10px 18px; border-radius: 8px; text-decoration: none; font-weight: bold;">
            Apply on Official Portal
          </a>
        </p>
      </div>
    </div>
  `;

  const { content: icsContent, reminderDate } = buildCalendarInvite({
    toEmail,
    toName,
    fromEmail: smtp.from,
    scheme,
  });

  await transporter.sendMail({
    from: `"Scheme Sathi" <${smtp.from}>`,
    to: toEmail,
    subject: `Scheme Sathi Reminder: ${scheme.title}`,
    text: textBody,
    html: htmlBody,
    icalEvent: {
      filename: 'scheme-reminder.ics',
      method: 'request',
      content: icsContent,
    },
  });

  return { sent: true, to: toEmail, reminderDate: reminderDate.toISOString() };
}

async function sendRealSms({ toPhone, scheme }) {
  const sms = getSmsConfig();
  if (!sms.configured) {
    return { sent: false, reason: 'SMS provider not configured in .env (Twilio or Fast2SMS).' };
  }

  const phone = normalizeIndianPhone(toPhone);
  if (!phone || phone.length < 10) {
    return { sent: false, reason: 'No valid phone number saved in profile.' };
  }

  const msg = `Scheme Sathi: "${scheme.title.slice(0, 55)}" saved. Benefit: ${(scheme.financialBenefitText || 'Check portal').slice(0, 40)}. Deadline: ${scheme.deadline || 'Ongoing'}. Portal: ${scheme.officialPortalUrl || ''}`.slice(0, 300);

  if (sms.provider === 'twilio') {
    const auth = Buffer.from(`${sms.twilioSid}:${sms.twilioToken}`).toString('base64');
    const body = new URLSearchParams({
      To: phone,
      From: sms.twilioFrom,
      Body: msg,
    });
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sms.twilioSid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { sent: false, reason: data.message || `Twilio error (${res.status})` };
    }
    return { sent: true, to: phone, provider: 'twilio' };
  }

  if (sms.provider === 'fast2sms') {
    const localDigits = phone.replace(/^\+91/, '').replace(/\D/g, '').slice(-10);
    const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: {
        authorization: sms.fast2smsKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        route: 'q',
        message: msg,
        language: 'english',
        numbers: localDigits,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.return === false) {
      return { sent: false, reason: data.message || `Fast2SMS error (${res.status})` };
    }
    return { sent: true, to: localDigits, provider: 'fast2sms' };
  }

  // AWS SNS fallback
  const sns = new SNSClient({ region: config.awsRegion });
  await sns.send(
    new PublishCommand({
      PhoneNumber: phone,
      Message: msg,
    })
  );
  return { sent: true, to: phone, provider: 'aws-sns' };
}

export function createNotificationsRouter(requireAuth) {
  const router = express.Router();

  router.get('/status', (_req, res) => {
    const smtp = getSmtpConfig();
    const sms = getSmsConfig();
    return res.json({
      emailConfigured: smtp.configured,
      smsConfigured: sms.configured,
      smsProvider: sms.provider,
    });
  });

  router.post('/send', requireAuth, async (req, res) => {
    try {
      const { channel = 'both', scheme, email: bodyEmail, phone: bodyPhone, name: bodyName } = req.body || {};
      if (!scheme || !scheme.title) {
        return res.status(400).json({ error: 'Scheme details are required.' });
      }

      const dbProfile = await getUserRecord(req.user.userId).catch(() => null);
      const toEmail = bodyEmail || dbProfile?.email || req.user.email;
      const toPhone = bodyPhone || dbProfile?.phone || dbProfile?.answers?.phone || '';
      const toName = bodyName || dbProfile?.fullName || '';

      const result = { email: null, sms: null };

      if (channel === 'email' || channel === 'both') {
        try {
          result.email = await sendRealEmail({ toEmail, toName, scheme });
        } catch (err) {
          result.email = { sent: false, reason: err?.message || 'SMTP send failed' };
        }
      }

      if (channel === 'sms' || channel === 'both') {
        try {
          result.sms = await sendRealSms({ toPhone, scheme });
        } catch (err) {
          result.sms = { sent: false, reason: err?.message || 'SMS send failed' };
        }
      }

      return res.json(result);
    } catch (err) {
      console.error('[Notifications] Error:', err);
      return res.status(500).json({ error: 'Failed to send notification.' });
    }
  });

  return router;
}
