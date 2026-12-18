import nodemailer, { type Transporter } from "nodemailer";

export interface Invite {
  name: string;
  email: string;
  password: string;
}

export const isMailConfigured = () =>
  Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

export function buildInviteMail({ name, email, password }: Invite, loginUrl: string, reset = false) {
  return {
    to: { name, address: email },
    subject: reset ? "Your new INVENTRIX temporary password" : "Your INVENTRIX account",
    text: [
      `Hello ${name},`,
      "",
      reset
        ? "Your password was reset by your administrator."
        : "An account has been created for you on INVENTRIX.",
      "",
      `Email: ${email}`,
      `Temporary password: ${password}`,
      "",
      `Sign in on the INVENTRIX phone app, or at ${loginUrl}`,
      "You will be asked to set your own password the first time.",
    ].join("\n"),
  };
}

function createTransport(): Transporter {
  const port = Number(process.env.SMTP_PORT ?? 465);
  return nodemailer.createTransport({
    pool: true,
    maxConnections: 3,
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

/**
 * Emails each person their temporary password. Returns the addresses that were sent;
 * a mail problem never undoes the account, the admin still sees the password.
 */
export async function sendInvites(
  invites: Invite[],
  loginUrl: string,
  { reset = false, transport }: { reset?: boolean; transport?: Transporter } = {}
): Promise<Set<string>> {
  const sent = new Set<string>();
  if (!invites.length || (!transport && !isMailConfigured())) return sent;

  const mailer = transport ?? createTransport();
  const from = process.env.SMTP_FROM || `INVENTRIX <${process.env.SMTP_USER}>`;
  await Promise.all(
    invites.map(async (invite) => {
      try {
        await mailer.sendMail({ from, ...buildInviteMail(invite, loginUrl, reset) });
        sent.add(invite.email);
      } catch (error) {
        console.error("Invite email failed:", error instanceof Error ? error.message : error);
      }
    })
  );
  mailer.close();
  return sent;
}
