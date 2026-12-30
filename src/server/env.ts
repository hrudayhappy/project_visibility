import 'server-only';
import { databaseUrl } from './database-url.mjs';

const get = (k: string) => process.env[k]?.trim() || undefined;

export const env = {
  get databaseUrl() { return databaseUrl(get('DATABASE_URL'), get('DATABASE_PASSWORD')); },
  /** Where links in mails point. On Vercel this is filled in by the host. */
  get appUrl() {
    const host = get('VERCEL_PROJECT_PRODUCTION_URL');
    return (get('APP_URL') ?? (host ? `https://${host}` : 'http://localhost:3000')).replace(/\/$/, '');
  },
  /** Needed once, for the first account. */
  get setupCode() { return get('SETUP_CODE') ?? get('BACKUP_KEY'); },
  get emailDomain() { return get('EMAIL_DOMAIN') ?? 'iiml.ac.in'; },
  get cronSecret() { return get('CRON_SECRET'); },
  get backupKey() { return get('BACKUP_KEY'); },
  get backupTo() { return get('BACKUP_TO') ?? get('MAIL_USER'); },
  /** Who hears about every login that is given out. Without it, the administrators do. */
  get ownerEmail() { return get('OWNER_EMAIL'); },
  mail: {
    get user() { return get('MAIL_USER'); },
    /** Google shows app passwords in groups of four; the spaces are not part of them. */
    get password() { return get('MAIL_PASSWORD')?.replace(/\s/g, ''); },
    get host() { return get('MAIL_HOST') ?? 'smtp.gmail.com'; },
    get port() { return Number(get('MAIL_PORT') ?? 465); },
    get imapHost() { return get('MAIL_IMAP_HOST') ?? 'imap.gmail.com'; },
    get from() { return get('MAIL_FROM') ?? get('MAIL_USER'); },
    get fromName() { return get('MAIL_FROM_NAME') ?? 'Marks, IIM Lucknow'; },
    get dailyLimit() { return Number(get('MAIL_DAILY_LIMIT') ?? 450); },
    get ready() { return !!(get('MAIL_USER') && get('MAIL_PASSWORD')); },
    /** Students get mail only once this is switched on by hand. Until then every mail goes to whoever pressed send. */
    get live() { return get('MAIL_LIVE') === 'yes'; },
  },
};
