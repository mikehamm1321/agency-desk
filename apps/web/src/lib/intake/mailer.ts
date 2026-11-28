// How a quote request reaches the office mailbox (AD-031), the system of record for it. Two mailers:
//   Resend:  RESEND_API_KEY (server only) and the from address INTAKE_FROM ("Agency Desk <intake@your-domain>").
//   memory:  keeps the messages in this process, for tests and the demo. Nothing leaves the server.
// A failure is a MailFailed with no detail: no address, subject, body or provider message is ever in an error or a log.
import { randomUUID } from "node:crypto";
import { Resend } from "resend";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  /** The client's own email, when they gave one, so a reply from the office reaches them. */
  replyTo?: string;
  /** The same key never sends twice (Resend keeps it for 24 hours). */
  idempotencyKey: string;
}

export interface Mailer {
  /** Sends one message; resolves with the provider's message id, or throws MailFailed. */
  send(message: MailMessage): Promise<{ id: string }>;
}

export class MailFailed extends Error {
  constructor() {
    super("mail not sent");
    this.name = "MailFailed";
  }
}

export interface MemoryMailer extends Mailer {
  /** Every message sent, oldest first. */
  readonly sent: ReadonlyArray<MailMessage & { id: string }>;
  /** Makes the next `n` sends fail with MailFailed (tests). */
  failNext(n?: number): void;
}

export function createMemoryMailer(): MemoryMailer {
  const sent: (MailMessage & { id: string })[] = [];
  const byKey = new Map<string, string>();
  let failures = 0;
  return {
    sent,
    failNext(n = 1) {
      failures = n;
    },
    async send(m) {
      if (failures > 0) {
        failures -= 1;
        throw new MailFailed();
      }
      const known = byKey.get(m.idempotencyKey);
      if (known) return { id: known };
      const id = randomUUID();
      byKey.set(m.idempotencyKey, id);
      sent.push({ ...m, id });
      return { id };
    },
  };
}

export interface ResendConfig {
  apiKey: string;
  from: string;
  timeoutMs?: number;
}

export function createResendMailer(cfg: ResendConfig): Mailer {
  if (!cfg.apiKey || !cfg.from) throw new MailFailed();
  const resend = new Resend(cfg.apiKey);
  return {
    async send(m) {
      try {
        const r = await resend.emails.send(
          { from: cfg.from, to: m.to, subject: m.subject, text: m.text, ...(m.replyTo ? { replyTo: m.replyTo } : {}) },
          { idempotencyKey: m.idempotencyKey, signal: AbortSignal.timeout(cfg.timeoutMs ?? 10_000) },
        );
        if (r.error || !r.data?.id) throw new MailFailed();
        return { id: r.data.id };
      } catch {
        throw new MailFailed();
      }
    },
  };
}
