import type { Scheme } from '../types';

export interface EmailAlertResult {
  status: 'sent_backend' | 'sent_emailjs' | 'opened_mailto' | 'error';
  message: string;
}

export interface SmsAlertResult {
  sent: boolean;
  message: string;
}

export interface MultiChannelAlertResult {
  emailSent: boolean;
  smsSent: boolean;
  summary: string;
}

const NOTIFY_PREFS_KEY = 'scheme_sathi_notify_prefs';

export interface NotificationPrefs {
  browserAlertsOnSave: boolean;
}

export function getNotificationPrefs(): NotificationPrefs {
  try {
    const raw = localStorage.getItem(NOTIFY_PREFS_KEY);
    if (raw) {
      return { browserAlertsOnSave: true, ...JSON.parse(raw) };
    }
  } catch {
    // ignore storage parse errors
  }
  return { browserAlertsOnSave: true };
}

export function setNotificationPrefs(prefs: NotificationPrefs): void {
  try {
    localStorage.setItem(NOTIFY_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

/**
 * Request browser notification permission if supported.
 */
export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted' || Notification.permission === 'denied') {
    return Notification.permission;
  }
  return Notification.requestPermission();
}

/**
 * Show a native browser / mobile notification for a saved or reminded scheme.
 */
export async function sendBrowserNotification(title: string, body: string): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }

  if (permission !== 'granted') {
    return false;
  }

  new Notification(title, {
    body,
    icon: '/favicon.svg',
    tag: `scheme-sathi-${title.slice(0, 24)}`,
  });
  return true;
}

/**
 * Parse a human-readable deadline string into a Date, or default to 7 days from now at 10:00 AM.
 */
function resolveReminderDate(deadline?: string): { date: Date; isExactDeadline: boolean } {
  if (deadline && !/ongoing|open|rolling|n\/a/i.test(deadline)) {
    const parsed = new Date(deadline);
    if (!Number.isNaN(parsed.getTime()) && parsed.getTime() > Date.now() - 86400000) {
      // Remind 2 days before the deadline at 10:00 AM (or tomorrow if deadline is very close)
      const reminder = new Date(parsed);
      reminder.setDate(reminder.getDate() - 2);
      if (reminder.getTime() < Date.now()) {
        reminder.setTime(Date.now() + 86400000);
      }
      reminder.setHours(10, 0, 0, 0);
      return { date: reminder, isExactDeadline: true };
    }
  }

  const fallback = new Date();
  fallback.setDate(fallback.getDate() + 7);
  fallback.setHours(10, 0, 0, 0);
  return { date: fallback, isExactDeadline: false };
}

function formatIcsUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/**
 * Download an .ics calendar reminder file that triggers native phone/desktop notifications.
 */
export function downloadSchemeCalendarReminder(scheme: Scheme): { reminderDate: Date; isExactDeadline: boolean } {
  const { date: start, isExactDeadline } = resolveReminderDate(scheme.deadline);
  const end = new Date(start.getTime() + 30 * 60 * 1000);

  const docsList = (scheme.requiredDocuments || [])
    .slice(0, 5)
    .map(d => `- ${d.name}${d.mandatory ? ' (Mandatory)' : ''}`)
    .join('\n');

  const description = [
    `Scheme: ${scheme.title}`,
    `Ministry/Org: ${scheme.ministryOrOrganization}`,
    `Benefit: ${scheme.financialBenefitText}`,
    `Deadline: ${scheme.deadline || 'Ongoing'}`,
    docsList ? `Key Documents:\n${docsList}` : '',
    `Apply Official Portal: ${scheme.officialPortalUrl}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const icsContent = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Scheme Sathi//Welfare Reminder//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${scheme.id}-${Date.now()}@schemesathi.local`,
    `DTSTAMP:${formatIcsUtc(new Date())}`,
    `DTSTART:${formatIcsUtc(start)}`,
    `DTEND:${formatIcsUtc(end)}`,
    `SUMMARY:${escapeIcsText(`Apply Reminder: ${scheme.title}`)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    `URL:${scheme.officialPortalUrl}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`Reminder to apply for ${scheme.title}`)}`,
    'TRIGGER:-PT1H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const safeSlug = (scheme.slug || scheme.id || 'scheme').replace(/[^a-zA-Z0-9-_]/g, '-');
  link.download = `scheme-sathi-${safeSlug}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return { reminderDate: start, isExactDeadline };
}

/**
 * Open Google Calendar with a pre-filled reminder event for this scheme.
 */
export function openGoogleCalendarReminder(scheme: Scheme): {
  reminderDate: Date;
  isExactDeadline: boolean;
  url: string;
} {
  const { date: start, isExactDeadline } = resolveReminderDate(scheme.deadline);
  const end = new Date(start.getTime() + 30 * 60 * 1000);

  const docsList = (scheme.requiredDocuments || [])
    .slice(0, 5)
    .map(d => `- ${d.name}${d.mandatory ? ' (Mandatory)' : ''}`)
    .join('\n');

  const details = [
    `Scheme: ${scheme.title}`,
    `Ministry/Org: ${scheme.ministryOrOrganization}`,
    `Benefit: ${scheme.financialBenefitText}`,
    `Deadline: ${scheme.deadline || 'Ongoing'}`,
    docsList ? `Key Documents:\n${docsList}` : '',
    `Apply Official Portal: ${scheme.officialPortalUrl}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Apply Reminder: ${scheme.title}`,
    dates: `${formatIcsUtc(start)}/${formatIcsUtc(end)}`,
    details,
    location: scheme.officialPortalUrl || '',
  });

  const url = `https://calendar.google.com/calendar/render?${params.toString()}`;
  if (typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  return { reminderDate: start, isExactDeadline, url };
}

export async function sendSchemeBackendNotification(
  scheme: Scheme,
  channel: 'email' | 'sms' | 'both',
  recipientEmail?: string,
  recipientPhone?: string,
  recipientName?: string
): Promise<{
  ok: boolean;
  email?: { sent: boolean; to?: string; reason?: string };
  sms?: { sent: boolean; to?: string; provider?: string; reason?: string };
} | null> {
  try {
    const res = await fetch('/api/notifications/send', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel,
        scheme: {
          id: scheme.id,
          title: scheme.title,
          ministryOrOrganization: scheme.ministryOrOrganization,
          financialBenefitText: scheme.financialBenefitText,
          deadline: scheme.deadline,
          officialPortalUrl: scheme.officialPortalUrl,
          requiredDocuments: (scheme.requiredDocuments || []).slice(0, 6),
        },
        email: recipientEmail,
        phone: recipientPhone,
        name: recipientName,
      }),
    });

    if (!res.ok) return null;
    const data = await res.json();
    return { ok: true, ...data };
  } catch {
    return null;
  }
}

/**
 * Send a scheme summary & deadline alert via Backend SMTP, EmailJS, or mailto draft fallback.
 */
export async function sendSchemeEmailAlert(
  scheme: Scheme,
  recipientEmail?: string,
  recipientName?: string
): Promise<EmailAlertResult> {
  const email = (recipientEmail || '').trim();

  // 1. Try real backend SMTP email first
  const backendRes = await sendSchemeBackendNotification(scheme, 'email', email, undefined, recipientName);
  if (backendRes?.email?.sent) {
    return {
      status: 'sent_backend',
      message: `Email sent to ${backendRes.email.to || email}`,
    };
  }

  const docsList = (scheme.requiredDocuments || [])
    .slice(0, 6)
    .map(d => `• ${d.name}${d.mandatory ? ' (Mandatory)' : ''}`)
    .join('\n');

  const subject = `Scheme Sathi Reminder: ${scheme.title}`;
  const body = [
    `Hello ${recipientName || 'Citizen'},`,
    '',
    `Here are the saved details for "${scheme.title}":`,
    `• Ministry / Organization: ${scheme.ministryOrOrganization}`,
    `• Benefit: ${scheme.financialBenefitText}`,
    `• Deadline: ${scheme.deadline || 'Ongoing'}`,
    `• Official Portal: ${scheme.officialPortalUrl}`,
    '',
    docsList ? `Key Documents Required:\n${docsList}\n` : '',
    'Sent from Scheme Sathi',
  ]
    .filter(line => line !== undefined)
    .join('\n');

  const serviceId = import.meta.env.VITE_EMAILJS_SERVICE_ID;
  const templateId = import.meta.env.VITE_EMAILJS_TEMPLATE_ID;
  const publicKey = import.meta.env.VITE_EMAILJS_PUBLIC_KEY;

  if (serviceId && templateId && publicKey && email) {
    try {
      const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: serviceId,
          template_id: templateId,
          user_id: publicKey,
          template_params: {
            to_email: email,
            to_name: recipientName || 'Citizen',
            scheme_title: scheme.title,
            ministry: scheme.ministryOrOrganization,
            benefit: scheme.financialBenefitText,
            deadline: scheme.deadline || 'Ongoing',
            portal_url: scheme.officialPortalUrl,
            documents: docsList || 'Check official portal',
            message: body,
          },
        }),
      });

      if (res.ok) {
        return {
          status: 'sent_emailjs',
          message: `Email alert sent to ${email}`,
        };
      }
    } catch {
      // Fall through to mailto fallback
    }
  }

  const mailtoUrl = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  window.open(mailtoUrl, '_blank', 'noopener,noreferrer');

  return {
    status: 'opened_mailto',
    message: email
      ? `Opened email draft for ${email}`
      : 'Opened email draft in your mail app',
  };
}

/**
 * Send an SMS alert for a scheme via the backend (/api/notifications/send).
 */
export async function sendSchemeSmsAlert(
  scheme: Scheme,
  recipientPhone?: string,
  recipientName?: string
): Promise<SmsAlertResult> {
  const phone = (recipientPhone || '').trim();
  const backendRes = await sendSchemeBackendNotification(scheme, 'sms', undefined, phone, recipientName);
  if (!backendRes) {
    return {
      sent: false,
      message: 'Please sign in and ensure the backend server is running to send SMS alerts.',
    };
  }
  if (backendRes.sms?.sent) {
    return {
      sent: true,
      message: `SMS sent to ${backendRes.sms.to || phone}`,
    };
  }
  return {
    sent: false,
    message: backendRes.sms?.reason || 'SMS could not be sent. Check your phone number in Profile.',
  };
}
