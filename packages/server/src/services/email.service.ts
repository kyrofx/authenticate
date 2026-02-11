import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { config } from '../config.js';

let transporter: Transporter | null = null;

export function initEmailService(): void {
  if (!config.SMTP_HOST) {
    console.warn('SMTP not configured, email sending disabled');
    return;
  }

  transporter = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_SECURE,
    auth:
      config.SMTP_USER && config.SMTP_PASS
        ? {
            user: config.SMTP_USER,
            pass: config.SMTP_PASS,
          }
        : undefined,
  });

  console.log('Email service initialized');
}

export async function sendEmail(options: {
  to: string;
  subject: string;
  html: string;
  text?: string;
}): Promise<boolean> {
  if (!transporter) {
    console.warn(`Email not sent (SMTP not configured): ${options.subject} to ${options.to}`);
    if (config.isDev) {
      console.log('Email content:', options.html);
    }
    return false;
  }

  try {
    await transporter.sendMail({
      from: config.SMTP_FROM,
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text,
    });
    return true;
  } catch (error) {
    console.error('Failed to send email:', error);
    return false;
  }
}

export async function sendVerificationEmail(
  email: string,
  token: string
): Promise<boolean> {
  const verifyUrl = `${config.BASE_URL}/verify-email?token=${token}`;

  return sendEmail({
    to: email,
    subject: 'Verify your email address',
    html: `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #0a0a0a; color: #fafafa; padding: 40px 20px;">
          <div style="max-width: 480px; margin: 0 auto;">
            <h1 style="font-size: 24px; font-weight: 500; margin-bottom: 24px;">Verify your email</h1>
            <p style="color: #a1a1a1; line-height: 1.6; margin-bottom: 24px;">
              Click the button below to verify your email address. This link expires in 24 hours.
            </p>
            <a href="${verifyUrl}" style="display: inline-block; background-color: #f97316; color: #0a0a0a; padding: 12px 24px; text-decoration: none; border-radius: 2px; font-weight: 500;">
              Verify Email
            </a>
            <p style="color: #6b6b6b; font-size: 14px; margin-top: 32px;">
              If you didn't create an account, you can safely ignore this email.
            </p>
          </div>
        </body>
      </html>
    `,
    text: `Verify your email address by visiting: ${verifyUrl}`,
  });
}

export async function sendPasswordResetEmail(
  email: string,
  token: string
): Promise<boolean> {
  const resetUrl = `${config.BASE_URL}/reset-password?token=${token}`;

  return sendEmail({
    to: email,
    subject: 'Reset your password',
    html: `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #0a0a0a; color: #fafafa; padding: 40px 20px;">
          <div style="max-width: 480px; margin: 0 auto;">
            <h1 style="font-size: 24px; font-weight: 500; margin-bottom: 24px;">Reset your password</h1>
            <p style="color: #a1a1a1; line-height: 1.6; margin-bottom: 24px;">
              Click the button below to reset your password. This link expires in 1 hour.
            </p>
            <a href="${resetUrl}" style="display: inline-block; background-color: #f97316; color: #0a0a0a; padding: 12px 24px; text-decoration: none; border-radius: 2px; font-weight: 500;">
              Reset Password
            </a>
            <p style="color: #6b6b6b; font-size: 14px; margin-top: 32px;">
              If you didn't request a password reset, you can safely ignore this email.
            </p>
          </div>
        </body>
      </html>
    `,
    text: `Reset your password by visiting: ${resetUrl}`,
  });
}

export async function sendLockoutNotificationEmail(
  email: string,
  lockoutDuration: number
): Promise<boolean> {
  const minutes = Math.floor(lockoutDuration / 60);
  const hours = Math.floor(minutes / 60);

  let durationText = `${minutes} minutes`;
  if (hours >= 1) {
    durationText = hours === 1 ? '1 hour' : `${hours} hours`;
  }

  return sendEmail({
    to: email,
    subject: 'Account temporarily locked',
    html: `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #0a0a0a; color: #fafafa; padding: 40px 20px;">
          <div style="max-width: 480px; margin: 0 auto;">
            <h1 style="font-size: 24px; font-weight: 500; margin-bottom: 24px;">Account locked</h1>
            <p style="color: #a1a1a1; line-height: 1.6; margin-bottom: 24px;">
              Your account has been temporarily locked due to multiple failed login attempts.
              It will be unlocked in ${durationText}.
            </p>
            <p style="color: #6b6b6b; font-size: 14px; margin-top: 32px;">
              If this wasn't you, we recommend changing your password once your account is unlocked.
            </p>
          </div>
        </body>
      </html>
    `,
    text: `Your account has been temporarily locked due to multiple failed login attempts. It will be unlocked in ${durationText}.`,
  });
}
