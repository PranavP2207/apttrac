import "server-only";

export type EmailMessage = {
  to: string;
  subject: string;
  body: string;
  idempotencyKey?: string;
};

export type EmailSendResult = {
  status: "SIMULATED" | "SENT" | "FAILED";
  provider: string;
  providerMessageId: string;
  sentAt: Date;
};

export interface EmailTransport {
  readonly provider: string;
  send(message: EmailMessage): Promise<EmailSendResult>;
}
