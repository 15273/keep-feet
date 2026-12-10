import nodemailer from "nodemailer";
import { env } from "../config.js";

const transporter = nodemailer.createTransport({
  host: env.smtp.host,
  port: env.smtp.port,
  secure: false,
  auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
});

export async function sendMail(opts: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}) {
  return transporter.sendMail({
    from: env.smtp.from,
    to: opts.to,
    subject: opts.subject,
    text: opts.text,
    html: opts.html ?? `<pre dir="rtl" style="font-family:sans-serif">${opts.text}</pre>`,
  });
}

export async function sendOtpEmail(to: string, code: string) {
  return sendMail({
    to,
    subject: `קוד התחברות ל-AVIVFIT: ${code}`,
    text: `הקוד שלך להתחברות ל-AVIVFIT הוא ${code}\nהקוד בתוקף ל-${env.otpTtlMinutes} דקות.\nאם לא ביקשת קוד, אפשר להתעלם מהמייל.`,
  });
}

export async function sendInviteEmail(to: string, name: string, link: string, code: string) {
  return sendMail({
    to,
    subject: "הזמנה ל-AVIVFIT",
    text: `שלום ${name},\nהוזמנת לאפליקציית AVIVFIT.\nקישור: ${link}\nאו הזן את הקוד: ${code}`,
  });
}
