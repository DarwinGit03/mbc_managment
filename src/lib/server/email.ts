import nodemailer from "nodemailer";

export function canSendMail() {
  return Boolean(
    process.env.SMTP_HOST &&
    process.env.SMTP_PORT &&
    process.env.SMTP_USER &&
    process.env.SMTP_PASSWORD &&
    process.env.MAIL_FROM,
  );
}

export async function sendTemporaryLoginEmail(input: {
  to: string;
  name: string;
  username: string;
  password: string;
}) {
  if (!canSendMail()) return false;
  const port = Number(process.env.SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid SMTP port.");
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE === "true" || port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
  });
  await transport.sendMail({
    from: process.env.MAIL_FROM,
    to: input.to,
    subject: "Your MBC Management sign-in details",
    text: `Hello ${input.name},\n\nYour church account is ready.\nUsername: ${input.username}\nPassword: ${input.password}\n\nKeep these login details private. Contact your church administrator if you need help accessing your account.`,
  });
  return true;
}

export async function sendPasswordRecoveryCode(input: { to: string; name: string; code: string }) {
  if (!canSendMail()) return false;
  const port = Number(process.env.SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid SMTP port.");

  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE === "true" || port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
  });

  await transport.sendMail({
    from: process.env.MAIL_FROM,
    to: input.to,
    subject: "Your MBC Management password recovery code",
    text: `Hello ${input.name},\n\nUse this one-time code to reset your MBC Management password: ${input.code}\n\nThe code expires in 5 minutes. If you did not request this change, you can ignore this email.`,
  });
  return true;
}

export async function sendMemberIdEmail(input: { to: string; name: string; memberId: string }) {
  if (!canSendMail()) return false;
  const port = Number(process.env.SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid SMTP port.");

  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE === "true" || port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
  });

  await transport.sendMail({
    from: process.env.MAIL_FROM,
    to: input.to,
    subject: "Your Church Number / User ID",
    text: `Greetings, ${input.name},\n\nYour 5-digit Church Number / User ID is: ${input.memberId}\n\nPlease save this number. Use it as your Church Number / User ID.\n\nIf you believe this message was sent in error, please contact the church office.`,
  });
  return true;
}
