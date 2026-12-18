import nodemailer, { type Transporter } from "nodemailer";

export interface Invite {
  name: string;
  email: string;
  password: string;
  /** A vendor, who has no website to sign in to. */
  appOnly?: boolean;
}

/** A Gmail address and app password are enough; SMTP_HOST is for other providers. */
export const isMailConfigured = () => Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Mail apps ignore stylesheets, so this is tables with inline styles. */
function inviteHtml({ name, email, password, appOnly }: Invite, loginUrl: string, reset: boolean) {
  const logo = new URL("/logo.png", loginUrl).toString();
  const title = reset ? "Your password was reset" : "Welcome to INVENTRIX";
  const intro = reset
    ? "Your administrator reset your password. Use the temporary password below to sign in."
    : "Your account is ready. Use the details below to sign in for the first time.";
  const label = "font-size:12px;color:#667085;text-transform:uppercase;letter-spacing:1px";

  return `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:0;background:#f5f6f9;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#111a2e">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f6f9;padding:24px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e4e8ef;border-radius:16px;overflow:hidden">
  <tr><td align="center" style="padding:24px 24px 16px">
    <img src="${escapeHtml(logo)}" alt="INVENTRIX" width="220" style="display:block;border:0;font-size:24px;font-weight:bold;color:#111a2e">
  </td></tr>
  <tr><td style="background:#111a2e;border-bottom:4px solid #da1b2c;padding:22px 32px">
    <div style="font-size:20px;font-weight:bold;color:#ffffff">${title}</div>
    <div style="font-size:13px;color:#cbd2e1;padding-top:4px">Intelligence behind every inventory.</div>
  </td></tr>
  <tr><td style="padding:28px 32px;font-size:15px;line-height:1.6">
    <p style="margin:0 0 12px">Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p style="margin:0 0 20px">${intro}</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f6f9;border:1px solid #e4e8ef;border-radius:12px">
      <tr><td style="padding:16px 20px">
        <div style="${label}">Email</div>
        <div style="font-weight:bold;padding-bottom:14px">${escapeHtml(email)}</div>
        <div style="${label}">Temporary password</div>
        <div style="font-family:Consolas,Menlo,monospace;font-size:22px;font-weight:bold;letter-spacing:2px;color:#da1b2c">${escapeHtml(password)}</div>
      </td></tr>
    </table>
    ${
      appOnly
        ? `<p style="margin:20px 0 0">Open the <strong>INVENTRIX phone app</strong>, choose <strong>Vendor</strong> and sign in. You will be asked to set your own password the first time.</p>`
        : `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px auto">
      <tr><td style="background:#da1b2c;border-radius:10px">
        <a href="${escapeHtml(loginUrl)}" style="display:inline-block;padding:13px 32px;font-weight:bold;color:#ffffff;text-decoration:none">Sign in to INVENTRIX</a>
      </td></tr>
    </table>
    <p style="margin:0;font-size:13px;color:#667085">You can also sign in on the INVENTRIX phone app. You will be asked to set your own password the first time.</p>`
    }
  </td></tr>
  <tr><td style="border-top:1px solid #e4e8ef;padding:16px 32px;font-size:12px;color:#667085;text-align:center">
    Do not share this password. If you were not expecting this email, you can ignore it.
  </td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

export function buildInviteMail(invite: Invite, loginUrl: string, reset = false) {
  const { name, email, password } = invite;
  return {
    html: inviteHtml(invite, loginUrl, reset),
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
      invite.appOnly
        ? "Open the INVENTRIX phone app, choose Vendor and sign in."
        : `Sign in on the INVENTRIX phone app, or at ${loginUrl}`,
      "You will be asked to set your own password the first time.",
    ].join("\n"),
  };
}

function createTransport(): Transporter {
  const port = Number(process.env.SMTP_PORT ?? 465);
  return nodemailer.createTransport({
    pool: true,
    maxConnections: 3,
    host: process.env.SMTP_HOST || "smtp.gmail.com",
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
  // The sender is always shown as INVENTRIX; SMTP_FROM only chooses the address.
  const configured = process.env.SMTP_FROM || process.env.SMTP_USER || "";
  const from = {
    name: "INVENTRIX",
    address: /<([^>]+)>/.exec(configured)?.[1] ?? configured.trim(),
  };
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

/** A plain message, such as a new order. Returns whether it was sent; failure is only logged. */
export async function sendNotice(mail: { to: string; subject: string; text: string }) {
  if (!isMailConfigured()) return false;
  const mailer = createTransport();
  const configured = process.env.SMTP_FROM || process.env.SMTP_USER || "";
  try {
    await mailer.sendMail({
      from: { name: "INVENTRIX", address: /<([^>]+)>/.exec(configured)?.[1] ?? configured.trim() },
      ...mail,
    });
    return true;
  } catch (error) {
    console.error("Email failed:", error instanceof Error ? error.message : error);
    return false;
  } finally {
    mailer.close();
  }
}
