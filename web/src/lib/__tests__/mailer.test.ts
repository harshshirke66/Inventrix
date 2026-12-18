import assert from "node:assert/strict";
import { test } from "node:test";
import nodemailer, { type Transporter } from "nodemailer";
import { sendInvites } from "../mailer";

const invite = { name: "Asha Roy", email: "asha@example.com", password: "Temp1234ab" };

test("an invite carries the address, temporary password and sign-in link", async () => {
  const transport = nodemailer.createTransport({ jsonTransport: true });
  const messages: string[] = [];
  const send = transport.sendMail.bind(transport);
  transport.sendMail = (async (mail: Parameters<typeof send>[0]) => {
    const info = await send(mail);
    messages.push(String(info.message));
    return info;
  }) as typeof transport.sendMail;

  process.env.SMTP_FROM = "Someone Else <mail@example.com>";
  const sent = await sendInvites(
    [{ ...invite, name: "Asha <b>Roy</b>" }],
    "https://example.com/login",
    { transport }
  );

  assert.deepEqual([...sent], [invite.email]);
  const message = JSON.parse(messages[0]!);
  assert.equal(message.to[0].address, invite.email);
  assert.match(message.text, /Temp1234ab/);
  assert.match(message.text, /https:\/\/example\.com\/login/);
  assert.deepEqual(message.from, { address: "mail@example.com", name: "INVENTRIX" });
  assert.match(message.html, /Temp1234ab/);
  assert.match(message.html, /https:\/\/example\.com\/logo\.png/);
  assert.doesNotMatch(message.html, /<b>Roy/);
});

test("a failed send is reported as not sent instead of throwing", async () => {
  const transport = {
    sendMail: async () => {
      throw new Error("bad credentials");
    },
    close: () => {},
  } as unknown as Transporter;

  const sent = await sendInvites([invite], "https://example.com/login", { transport });

  assert.equal(sent.size, 0);
});

test("nothing is sent when SMTP is not set up", async () => {
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;
  const sent = await sendInvites([invite], "https://example.com/login");
  assert.equal(sent.size, 0);
});
