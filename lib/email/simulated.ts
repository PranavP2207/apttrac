import "server-only";
import { randomUUID } from "node:crypto";
import type { EmailMessage, EmailSendResult, EmailTransport } from "./types";

export class SimulatedEmailTransport implements EmailTransport {
  readonly provider = "simulation";

  async send(message: EmailMessage): Promise<EmailSendResult> {
    void message;
    return {
      status: "SIMULATED",
      provider: this.provider,
      providerMessageId: `sim_${randomUUID()}`,
      sentAt: new Date(),
    };
  }
}

const simulatedTransport = new SimulatedEmailTransport();

export function getEmailTransport(): EmailTransport {
  return simulatedTransport;
}
