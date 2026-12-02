import nodemailer from "nodemailer";
import { getEnv } from "@/lib/env";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface NotificationProvider {
  sendEmail(msg: EmailMessage): Promise<{ providerMessageId: string }>;
}

/** Reserved adapter interface for future SMS integration (Semaphore / Twilio). */
export interface SmsChannelAdapter {
  sendSms(phoneE164: string, body: string): Promise<{ providerMessageId: string }>;
}

export function renderEmailTemplate(
  templateName: string,
  vars: Record<string, unknown>
): { subject: string; text: string; html: string } {
  const parish = getEnv().PARISH_NAME;
  const trackingCode = String(vars.trackingCode ?? "");
  const trackUrl = trackingCode ? `${getEnv().APP_BASE_URL}/track?code=${encodeURIComponent(trackingCode)}` : "";

  switch (templateName) {
    case "DONATION_RECEIPT": {
      const orNumber = String(vars.orNumber ?? "");
      const amount = String(vars.amountFormatted ?? "");
      const fund = String(vars.fundName ?? "");
      return {
        subject: `[${parish}] Official Receipt ${orNumber}`,
        text: `Thank you for your donation of ${amount} to ${fund}.\nOfficial Receipt: ${orNumber}\nTracking Code: ${trackingCode}\nTrack/Download Receipt: ${trackUrl}`,
        html: `<p>Thank you for your generous gift to <strong>${parish}</strong>.</p><p><strong>Fund:</strong> ${fund}<br/><strong>Amount:</strong> ${amount}<br/><strong>Official Receipt:</strong> ${orNumber}<br/><strong>Tracking Code:</strong> ${trackingCode}</p>${trackUrl ? `<p><a href="${trackUrl}">View Status &amp; Download Receipt PDF</a></p>` : ""}`,
      };
    }
    case "BOOKING_SUBMITTED": {
      const title = String(vars.title ?? "Parish Request");
      return {
        subject: `[${parish}] Request Received (${trackingCode})`,
        text: `We received your ${title}. Current status: Pending Approval.\nTracking Code: ${trackingCode}\nTrack status: ${trackUrl}`,
        html: `<p>We received your <strong>${title}</strong>.</p><p><strong>Status:</strong> Pending Approval<br/><strong>Tracking Code:</strong> ${trackingCode}</p><p><a href="${trackUrl}">Check Request Status</a></p>`,
      };
    }
    case "BOOKING_STATUS_UPDATED": {
      const title = String(vars.title ?? "Parish Request");
      const status = String(vars.status ?? "");
      const note = String(vars.note ?? "");
      return {
        subject: `[${parish}] Update: ${title} (${status})`,
        text: `Your ${title} (${trackingCode}) status is now: ${status}.\n${note}\nTrack status: ${trackUrl}`,
        html: `<p>Your <strong>${title}</strong> (${trackingCode}) is now <strong>${status}</strong>.</p>${note ? `<p>${note}</p>` : ""}<p><a href="${trackUrl}">View Details</a></p>`,
      };
    }
    default:
      return {
        subject: `[${parish}] Notification`,
        text: `Update from ${parish}. ${trackingCode ? `Tracking Code: ${trackingCode}` : ""}`,
        html: `<p>Update from <strong>${parish}</strong>.</p>${trackingCode ? `<p>Tracking Code: ${trackingCode}</p>` : ""}`,
      };
  }
}

export function createEmailProvider(): NotificationProvider {
  const env = getEnv();
  if (env.EMAIL_PROVIDER === "resend" && env.RESEND_API_KEY) {
    return {
      async sendEmail(msg) {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${env.RESEND_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: env.EMAIL_FROM,
            to: [msg.to],
            subject: msg.subject,
            html: msg.html,
            text: msg.text,
          }),
        });
        if (!res.ok) {
          throw new Error(`Resend HTTP ${res.status}: ${await res.text()}`);
        }
        const data = (await res.json()) as { id?: string };
        return { providerMessageId: data.id ?? "resend-ok" };
      },
    };
  }

  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });

  return {
    async sendEmail(msg) {
      const info = await transporter.sendMail({
        from: env.EMAIL_FROM,
        to: msg.to,
        subject: msg.subject,
        text: msg.text,
        html: msg.html,
      });
      return { providerMessageId: info.messageId };
    },
  };
}
