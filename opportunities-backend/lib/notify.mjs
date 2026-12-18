/**
 * SES notification + applicant confirmation helpers.
 *
 * 2026-12-17 amendment §5 constraints applied:
 *  - Internal notification contains ONLY a reference + admin link.
 *    Never the applicant payload. Never the opportunity i18n body.
 *  - Recipient list is resolved from SSM at runtime, not from a
 *    hardcoded Lambda env default. Env default is the fallback when
 *    the SSM param is absent (first deploy).
 *  - Personal email accounts never receive beneficiary PII. Reviewers
 *    read full application details through the admin UI (which
 *    requires Workspace sign-in).
 */

import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';
import { SSMClient, GetParameterCommand } from '@aws-sdk/client-ssm';

const ses = new SESClient({});
const ssm = new SSMClient({});

let cachedRecipients = null;
let cachedAt = 0;
const CACHE_TTL_MS = 60_000;

/**
 * Resolve the set of recipients for internal notifications. Preference
 * order:
 *   1. SSM parameter `NOTIFY_TO_SSM_PATH` (JSON array of emails).
 *   2. Env var `NOTIFY_TO_DEFAULT` (single address).
 *
 * Cached for 60s to avoid a per-request SSM call. Admins can update the
 * SSM value and the change propagates within one TTL window with no
 * Lambda redeploy.
 */
async function recipients() {
  const now = Date.now();
  if (cachedRecipients && now - cachedAt < CACHE_TTL_MS) {
    return cachedRecipients;
  }
  const path = process.env.NOTIFY_TO_SSM_PATH;
  let result = null;
  if (path) {
    try {
      const res = await ssm.send(
        new GetParameterCommand({ Name: path, WithDecryption: true }),
      );
      const raw = res.Parameter?.Value || '';
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            result = parsed.filter((s) => typeof s === 'string' && s.includes('@'));
          }
        } catch {
          // Not valid JSON — treat as comma-separated string.
          result = raw.split(',').map((s) => s.trim()).filter((s) => s.includes('@'));
        }
      }
    } catch (e) {
      // SSM access failure is non-fatal; fall through to env default.
      if (e?.name !== 'ParameterNotFound') {
        console.error('notify_ssm_fetch_failed', e?.message || e);
      }
    }
  }
  if (!result || result.length === 0) {
    const fallback = process.env.NOTIFY_TO_DEFAULT || '';
    result = fallback ? [fallback] : [];
  }
  cachedRecipients = result;
  cachedAt = now;
  return result;
}

/**
 * Internal notification email for a new application. Contains only the
 * reference id + admin link. Zero payload.
 */
export async function sendInternalApplicationNotification(opts) {
  const { applicationId, opportunitySlug } = opts;
  const to = await recipients();
  if (to.length === 0) return;
  const from = process.env.NOTIFY_FROM;
  if (!from) return;

  const adminBase = (process.env.ADMIN_SITE_URL || '').replace(/\/+$/, '');
  const adminUrl = adminBase ? `${adminBase}/${encodeURIComponent(applicationId)}` : '(admin URL not configured)';

  const subject = `New opportunity application — ${opportunitySlug} — ref ${applicationId}`;
  const text = [
    `A new application was submitted for "${opportunitySlug}".`,
    `Reference: ${applicationId}`,
    `Review in the admin interface:`,
    adminUrl,
    '',
    'This email intentionally contains no applicant or opportunity payload.',
  ].join('\n');

  try {
    await ses.send(
      new SendEmailCommand({
        Source: from,
        Destination: { ToAddresses: to },
        Message: {
          Subject: { Data: subject },
          Body: { Text: { Data: text } },
        },
      }),
    );
  } catch (e) {
    console.error('ses_internal_notify_failed', e?.message || e);
  }
}

/**
 * Localized confirmation email to the applicant. Explains that
 * submission does NOT guarantee acceptance (per spec §5.3 + amendment
 * §3 "SwimRight content" + §6 "Draft/Archived" semantics). Carries
 * the reference id so the applicant can reply with it if they need
 * to follow up.
 */
export async function sendApplicantConfirmation(opts) {
  const {
    applicationId,
    toEmail,
    locale,
    opportunityTitle, // short, provider-delivered title (not the sensitive long form)
  } = opts;
  const from = process.env.NOTIFY_FROM;
  if (!from || !toEmail) return;

  const t = TEMPLATES[locale] || TEMPLATES.en;
  const subject = t.subject.replace('{title}', opportunityTitle);
  const text = t.body
    .replace('{title}', opportunityTitle)
    .replace('{ref}', applicationId);

  try {
    await ses.send(
      new SendEmailCommand({
        Source: from,
        Destination: { ToAddresses: [toEmail] },
        Message: {
          Subject: { Data: subject },
          Body: { Text: { Data: text } },
        },
      }),
    );
  } catch (e) {
    console.error('ses_applicant_confirmation_failed', e?.message || e);
  }
}

const TEMPLATES = {
  en: {
    subject: 'We received your interest in {title}',
    body: [
      'Thank you for your interest in the following opportunity:',
      '{title}',
      '',
      'Your reference number: {ref}',
      '',
      'Better Start USA Foundation facilitates access to this opportunity.',
      'The services are delivered by the provider, who reviews each',
      'family\'s circumstances individually. Submission of an application',
      'does not guarantee acceptance.',
      '',
      'We will follow up by email within a few business days.',
      '',
      'If you have questions, reply to this email or write to',
      'info@betterstartusa.org and include your reference number.',
      '',
      '— Better Start USA Foundation, Inc.',
    ].join('\n'),
  },
  ru: {
    subject: 'Мы получили ваш интерес к возможности «{title}»',
    body: [
      'Спасибо за интерес к этой возможности:',
      '{title}',
      '',
      'Ваш номер заявки: {ref}',
      '',
      'Better Start USA Foundation содействует доступу к этой возможности.',
      'Сами услуги предоставляет поставщик, который рассматривает обстоятельства',
      'каждой семьи индивидуально. Подача заявки не гарантирует принятия.',
      '',
      'Мы свяжемся с вами по электронной почте в течение нескольких рабочих дней.',
      '',
      'Если у вас есть вопросы, ответьте на это письмо или напишите на',
      'info@betterstartusa.org, указав номер заявки.',
      '',
      '— Better Start USA Foundation, Inc.',
    ].join('\n'),
  },
  es: {
    subject: 'Hemos recibido su interés en {title}',
    body: [
      'Gracias por su interés en la siguiente oportunidad:',
      '{title}',
      '',
      'Su número de referencia: {ref}',
      '',
      'Better Start USA Foundation facilita el acceso a esta oportunidad.',
      'Los servicios los presta el proveedor, que evalúa las circunstancias',
      'de cada familia de forma individual. Presentar una solicitud no',
      'garantiza la aceptación.',
      '',
      'Le escribiremos por correo electrónico en pocos días hábiles.',
      '',
      'Si tiene preguntas, responda a este correo o escriba a',
      'info@betterstartusa.org indicando su número de referencia.',
      '',
      '— Better Start USA Foundation, Inc.',
    ].join('\n'),
  },
};
