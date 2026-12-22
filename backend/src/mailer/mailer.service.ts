// mailer.service.ts
import { Injectable } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import escapeHtml from 'escape-html';
import { signEmailConnectionToken } from '../connections/email-connection-token.util';
import { ConnectionIntent, formatIntent } from '../connections/connection.enums';

const esc = (v?: string) => escapeHtml((v ?? '').toString().trim());

@Injectable()
export class MailerService {
  private transporter: nodemailer.Transporter;

  constructor() {
    this.transporter = nodemailer.createTransport({
      service: 'Gmail',
      auth: { user: process.env.MAIL_USER, pass: process.env.MAIL_PASS },
    });
  }

  private async sendWithFallback(mailOptions: nodemailer.SendMailOptions, type: string, extraInfo?: string) {
    try {
      await this.transporter.sendMail(mailOptions);
      console.log(`[MailerService] Successfully sent ${type} email to ${mailOptions.to}`);
    } catch (error: any) {
      console.error(`[MailerService] Failed to send ${type} email to ${mailOptions.to}:`, error.message);
      console.log(`[MailerService] [FALLBACK] ${type} for ${mailOptions.to}:`);
      if (extraInfo) console.log(`[MailerService] [FALLBACK] Link/Info: ${extraInfo}`);
      // In development/local, we don't want to throw and crash the request
      if (process.env.NODE_ENV === 'production') {
        throw error;
      }
    }
  }

  async sendFounderInvite(opts: {
    toEmail: string;
    founderFirstName?: string;
    founderLastName?: string;
    investorName?: string;
    startupName: string;            // ⬅️ now required by intent (no generic fallback)
    deckFilename?: string;          // kept for compatibility, not used in copy
    signupUrl: string;
  }) {
    const {
      toEmail,
      founderFirstName = "",
      founderLastName = "",
      investorName = "An investor",
      startupName,
      // deckFilename,  // not used anymore in the copy
      signupUrl,
    } = opts;

    // Hard guard: we want the real startup name in the email
    const startupTrim = (startupName ?? "").toString().trim();
    if (!startupTrim) {
      // Fail fast so we don't send a “your startup” email ever again
      throw new Error("sendFounderInvite: startupName is required but missing/empty");
    }

    const LOGO_URL = process.env.APP_LOGO_URL;
    const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL;
    const WEBSITE_URL = process.env.FRONTEND_URL;

    const esc = (s: any) =>
      String(s ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

    const safeInvestor = esc(investorName);
    const safeStartup = esc(startupTrim);
    const safeSignup = esc(signupUrl);

    const subject = `An investor has nominated ${safeStartup} to join Silmaril`;

    const preheader = `Founder verification requested — create your account, verify ${safeStartup}, and invite investors.`;

    // Plaintext (no deck line, uses startup name)
    const plainText = [
      subject,
      "",
      `Founder verification requested`,
      "",
      `An investor is using Silmaril for due diligence on ${startupTrim}. We’ve created your deal page and just need a few details.`,
      "",
      "What happens next:",
      "1) Create your account: Use the button/link below.",
      "2) Verify details: Confirm your startup profile so you’re represented accurately.",
      `3) Invite investors: Once verified, we’ll notify this investor. If you approve, we’ll also invite other investors to check out ${startupTrim}.`,
      "",
      `Claim your profile: ${signupUrl}`,
      "",
      `Need help? ${SUPPORT_EMAIL}`,
      WEBSITE_URL,
      "Silmaril • Structured startup deals for faster diligence",
    ].join("\n");

    // HTML (no deck line, uses startup name everywhere)
    const html = `
<div style="display:none;max-height:0;overflow:hidden;color:transparent;opacity:0;">
  ${esc(preheader)}
</div>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#F9F9F3;padding:24px 0;">
  <tr>
    <td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" width="640" style="background:#ffffff;border-radius:14px;border:1px solid #E6E8EC;">
        <tr>
          <td style="padding:24px 28px 12px;" align="left">
            <img src="${LOGO_URL}" alt="Silmaril" style="height:24px;display:block" />
          </td>
        </tr>
        <tr>
          <td style="padding:0 28px 8px;" align="left">
            <h1 style="margin:0 0 8px;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:22px;line-height:1.3;color:#0E301C;">
              Founder verification requested
            </h1>
            <p style="margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.7;color:#344054;">
              An investor is using Silmaril for due diligence on
              <strong style="color:#0E301C;">${safeStartup}</strong>.
              We’ve created your deal page and just need a few details.
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding:14px 28px 0;" align="left">
            <a href="${safeSignup}"
               style="display:inline-block;background:#16A34A;color:#ffffff;text-decoration:none;font-weight:600;
                      font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;padding:12px 18px;border-radius:10px;">
              Claim ${safeStartup} profile
            </a>
          </td>
        </tr>
        <tr>
          <td style="padding:20px 28px 4px;" align="left">
            <h3 style="margin:0 0 6px;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;color:#0E301C;">
              What happens next
            </h3>
            <ol style="margin:0 0 0 18px;padding:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:13px;color:#475467;line-height:1.7;">
              <li><strong>Create your account.</strong> Use the button above.</li>
              <li><strong>Verify details.</strong> Confirm your startup profile so you’re represented accurately.</li>
              <li><strong>Invite investors.</strong> Once verified, we’ll notify this investor. If you approve, we’ll also invite other investors to check out <strong>${safeStartup}</strong>.</li>
            </ol>
          </td>
        </tr>
        <tr>
          <td style="padding:18px 28px 24px;" align="left">
            <p style="margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:12px;color:#667085;line-height:1.6;">
              If you didn’t expect this email, you can ignore it. For help, contact
              <a href="mailto:${SUPPORT_EMAIL}" style="color:#0E301C;text-decoration:underline;">${SUPPORT_EMAIL}</a>.
            </p>
          </td>
        </tr>
      </table>

      <div style="font-family:Inter,Segoe UI,Arial,sans-serif;font-size:12px;color:#98A2B3;margin-top:12px;">
        <a href="${WEBSITE_URL}" style="color:#98A2B3;text-decoration:none;">Silmaril</a> • Structured startup deals for faster diligence
      </div>
    </td>
  </tr>
</table>`;

    await this.transporter.sendMail({
      from: `"Silmaril" <${process.env.MAIL_USER}>`,
      to: toEmail,
      subject,
      html,
      text: plainText,
    });
  }


  async sendSectorSuggestionApprovedToFounder(opts: {
    toEmail: string;
    founderFirstName?: string;
    founderLastName?: string;
    startupName?: string;
    sectorName: string;
    dashboardUrl?: string; // default to FRONTEND_URL/deals
  }) {
    const {
      toEmail,
      founderFirstName = '',
      founderLastName = '',
      startupName = 'your startup',
      sectorName,
      dashboardUrl = `${process.env.FRONTEND_URL}/deals`,
    } = opts;

    const LOGO_URL = process.env.APP_LOGO_URL;
    const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL;
    const WEBSITE_URL = process.env.FRONTEND_URL;

    const fName = esc(founderFirstName);
    const sName = esc(startupName);
    const secName = esc(sectorName);
    const cta = esc(dashboardUrl);

    const subject = fName
      ? `Good news, ${fName}! Your sector suggestion was approved`
      : `Sector suggestion approved`;

    const preheader = `We assigned ${secName} to ${sName}. Please review your deal details.`;

    const plainText = [
      subject,
      '',
      `Your suggested sector "${secName}" has been approved.`,
      `We've assigned this sector to ${sName}.`,
      '',
      `Review: ${dashboardUrl}`,
      '',
      `Need help? ${SUPPORT_EMAIL}`,
      WEBSITE_URL,
    ].join('\n');

    const html = `
  <div style="display:none;max-height:0;overflow:hidden;color:transparent;opacity:0;">
    ${esc(preheader)}
  </div>
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#F9F9F3;padding:24px 0;">
    <tr>
      <td align="center">
        <table role="presentation" cellpadding="0" cellspacing="0" width="640" style="background:#ffffff;border-radius:14px;border:1px solid #E6E8EC;">
          <tr>
            <td style="padding:24px 28px 12px;" align="left">
              <img src="${LOGO_URL}" alt="Silmaril" style="height:24px;display:block" />
            </td>
          </tr>
          <tr>
            <td style="padding:0 28px 8px;" align="left">
              <h1 style="margin:0 0 8px;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:22px;line-height:1.3;color:#0E301C;">
                Sector suggestion approved
              </h1>
              <p style="margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.7;color:#344054;">
                We approved your suggested sector <strong style="color:#0E301C;">${secName}</strong> and assigned it to <strong style="color:#0E301C;">${sName}</strong>.
                Please review your deal to confirm everything looks right.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:14px 28px 0;" align="left">
              <a href="${cta}"
                 style="display:inline-block;background:#16A34A;color:#ffffff;text-decoration:none;font-weight:600;
                        font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;padding:12px 18px;border-radius:10px;">
                Review your deal →
              </a>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px 24px;" align="left">
              <p style="margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:12px;color:#667085;line-height:1.6;">
                Questions? Contact <a href="mailto:${SUPPORT_EMAIL}" style="color:#0E301C;text-decoration:underline;">${SUPPORT_EMAIL}</a>.
              </p>
            </td>
          </tr>
        </table>

        <div style="font-family:Inter,Segoe UI,Arial,sans-serif;font-size:12px;color:#98A2B3;margin-top:12px;">
          <a href="${WEBSITE_URL}" style="color:#98A2B3;text-decoration:none;">Silmaril</a> • Structured startup deals for faster diligence
        </div>
      </td>
    </tr>
  </table>`;

    await this.transporter.sendMail({
      from: `"Silmaril" <${process.env.MAIL_USER}>`,
      to: toEmail,
      subject,
      html,
      text: plainText,
    });
  }

  async sendSectorSuggestionRejectedToFounder(opts: {
    toEmail: string;
    founderFirstName?: string;
    founderLastName?: string;
    startupName?: string;
    suggestedName: string;
    reason?: string;
    helpUrl?: string; // defaults to SUPPORT_EMAIL mailto
  }) {
    const {
      toEmail,
      founderFirstName = '',
      founderLastName = '',
      startupName = 'your startup',
      suggestedName,
      reason,
      helpUrl,
    } = opts;

    const LOGO_URL = process.env.APP_LOGO_URL;
    const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL;
    const WEBSITE_URL = process.env.FRONTEND_URL;

    const fName = esc(founderFirstName);
    const sName = esc(startupName);
    const sugName = esc(suggestedName);
    const why = reason ? esc(reason) : null;
    const contactHref = helpUrl ? esc(helpUrl) : `mailto:${SUPPORT_EMAIL}`;

    const subject = fName
      ? `Update for ${fName}: sector suggestion was not approved`
      : `Sector suggestion was not approved`;

    const preheader = why
      ? `Your suggested sector "${sugName}" was not approved: ${why}`
      : `Your suggested sector "${sugName}" was not approved.`;

    const plainText = [
      subject,
      '',
      `Your suggested sector "${sugName}" for ${sName} was not approved.`,
      why ? `Reason: ${why}` : undefined,
      '',
      `Questions? ${SUPPORT_EMAIL}`,
      WEBSITE_URL,
    ].filter(Boolean).join('\n');

    const html = `
  <div style="display:none;max-height:0;overflow:hidden;color:transparent;opacity:0;">
    ${esc(preheader)}
  </div>
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#F9F9F3;padding:24px 0;">
    <tr>
      <td align="center">
        <table role="presentation" cellpadding="0" cellspacing="0" width="640" style="background:#ffffff;border-radius:14px;border:1px solid #E6E8EC;">
          <tr>
            <td style="padding:24px 28px 12px;" align="left">
              <img src="${LOGO_URL}" alt="Silmaril" style="height:24px;display:block" />
            </td>
          </tr>
          <tr>
            <td style="padding:0 28px 8px;" align="left">
              <h1 style="margin:0 0 8px;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:22px;line-height:1.3;color:#0E301C;">
                Sector suggestion not approved
              </h1>
              <p style="margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.7;color:#344054;">
                Your suggested sector <strong style="color:#0E301C;">${sugName}</strong> for
                <strong style="color:#0E301C;">${sName}</strong> wasn’t approved at this time.
                ${why ? `Reason:&nbsp;<em>${why}</em>` : ''}
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px 24px;" align="left">
              <p style="margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:12px;color:#667085;line-height:1.6;">
                Have questions? <a href="${contactHref}" style="color:#0E301C;text-decoration:underline;">Get in touch</a>.
              </p>
            </td>
          </tr>
        </table>

        <div style="font-family:Inter,Segoe UI,Arial,sans-serif;font-size:12px;color:#98A2B3;margin-top:12px;">
          <a href="${WEBSITE_URL}" style="color:#98A2B3;text-decoration:none;">Silmaril</a> • Structured startup deals for faster diligence
        </div>
      </td>
    </tr>
  </table>`;

    await this.transporter.sendMail({
      from: `"Silmaril" <${process.env.MAIL_USER}>`,
      to: toEmail,
      subject,
      html,
      text: plainText,
    });
  }

  async sendDataroomAccessRequestToFounder(opts: {
    founderEmail: string;
    founderFirstName?: string;
    founderLastName?: string;
    requesterName: string;        // "Hamid Khan"
    requesterEmail: string;       // "hamid@..."
    requesterRole?: string;       // "Investor" | "Connector" | "Founder" | etc.
    investorType?: string | null; // e.g., "Angel", "VC - Seed", optional
    startupName: string;          // e.g., "Acme Robotics"
    dealId: string;
    driveUrl?: string;            // Data Room Drive URL (open link)
    dashboardUrl?: string;        // fallback CTA to the deal page
  }) {
    const {
      founderEmail,
      founderFirstName = '',
      founderLastName = '',
      requesterName,
      requesterEmail,
      requesterRole,
      investorType,
      startupName,
      dealId,
      driveUrl,
      dashboardUrl = `${process.env.FRONTEND_URL}/deal/${encodeURIComponent(dealId)}`,
    } = opts;

    const LOGO_URL = process.env.APP_LOGO_URL;
    const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL;
    const WEBSITE_URL = process.env.FRONTEND_URL;

    const sName = esc(startupName);
    const rName = esc(requesterName);
    const rEmail = esc(requesterEmail);
    const rRole = requesterRole ? esc(requesterRole) : 'Investor';
    const invType = investorType ? `${esc(investorType)} Investor` : 'Investor';
    const drive = driveUrl ? esc(driveUrl) : null;
    const cta = esc(dashboardUrl);

    const subject = `An investor is requesting access to ${sName}’s dataroom`;
    const preheader =
      `${rName} (${rRole}${investorType ? ` • ${esc(investorType)}` : ''}) is requesting access to ${sName}’s Google Drive dataroom. Share VIEW-ONLY access.`;

    const plainText = [
      subject,
      '',
      `${rName} (${rRole}${investorType ? ` • ${investorType}` : ''}) is requesting access to ${startupName}’s dataroom.`,
      `Requester: ${requesterName} <${requesterEmail}>`,
      drive ? `Open your drive: ${drive}` : `Open the deal: ${dashboardUrl}`,
      '',
      'Important:',
      '- Grant VIEW-ONLY access to prevent accidental edits or deletions.',
      `- Share access with: ${requesterEmail}`,
      '- If the folder is link-restricted, add their email directly.',
      '',
      `Need help? ${SUPPORT_EMAIL}`,
      WEBSITE_URL,
    ].join('\n');

    const html = `
<div style="display:none;max-height:0;overflow:hidden;color:transparent;opacity:0;">
  ${esc(preheader)}
</div>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#F9F9F3;padding:24px 0;">
  <tr>
    <td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" width="640" style="background:#ffffff;border-radius:14px;border:1px solid #E6E8EC;">
        <tr>
          <td style="padding:24px 28px 12px;" align="left">
            <img src="${LOGO_URL}" alt="Silmaril" style="height:24px;display:block" />
          </td>
        </tr>
        <tr>
          <td style="padding:0 28px 8px;" align="left">
            <h1 style="margin:0 0 8px;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:22px;line-height:1.3;color:#0E301C;">
              Congratulations! An investor wants to learn more about ${sName}
            </h1>
            <p style="margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.7;color:#344054;">
              <strong style="color:#0E301C;">${rName}</strong>, a
              <strong style="color:#0E301C;">${invType}</strong>
              (${esc(rRole)}, <a href="mailto:${rEmail}" style="color:#0E301C;text-decoration:underline;">${rEmail}</a>)
              is requesting access to <strong style="color:#0E301C;">${sName}</strong>’s dataroom.
            </p>
          </td>
        </tr>

        ${drive ? `
        <tr>
          <td style="padding:14px 28px 0;" align="left">
            <a href="${drive}"
               style="display:inline-block;background:#16A34A;color:#ffffff;text-decoration:none;font-weight:600;
                      font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;padding:12px 18px;border-radius:10px;">
              Open your drive
            </a>
          </td>
        </tr>` : `
        <tr>
          <td style="padding:14px 28px 0;" align="left">
            <a href="${cta}"
               style="display:inline-block;background:#16A34A;color:#ffffff;text-decoration:none;font-weight:600;
                      font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;padding:12px 18px;border-radius:10px;">
              View the deal
            </a>
          </td>
        </tr>`}

        <tr>
          <td style="padding:20px 28px 4px;" align="left">
            <h3 style="margin:0 0 6px;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;color:#0E301C;">
              Important
            </h3>
            <ul style="margin:0 0 0 18px;padding:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:13px;color:#475467;line-height:1.7;">
              <li><strong>Grant VIEW-ONLY access</strong> to prevent accidental edits or deletions.</li>
              <li>Share access with: <strong>${rEmail}</strong></li>
              <li>If the folder is link-restricted, add their email directly.</li>
            </ul>
          </td>
        </tr>

        <tr>
          <td style="padding:18px 28px 24px;" align="left">
            <p style="margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:12px;color:#667085;line-height:1.6;">
              Questions? Contact <a href="mailto:${SUPPORT_EMAIL}" style="color:#0E301C;text-decoration:underline;">${SUPPORT_EMAIL}</a>.
            </p>
          </td>
        </tr>
      </table>

      <div style="font-family:Inter,Segoe UI,Arial,sans-serif;font-size:12px;color:#98A2B3;margin-top:12px;">
        <a href="${WEBSITE_URL}" style="color:#98A2B3;text-decoration:none;">Silmaril</a> • Structured startup deals for faster diligence
      </div>
    </td>
  </tr>
</table>`;

    await this.sendWithFallback({
      from: `"Silmaril" <${process.env.MAIL_USER}>`,
      to: founderEmail,
      subject,
      html,
      text: plainText,
    }, 'Dataroom Access Request', driveUrl || dashboardUrl);
  }

  async sendDealInviteEmail(opts: {
    toEmail: string;
    inviterName: string;          // first name (see controller change below)
    inviterRole: 'Founder' | 'Investor' | 'Connector';
    startupName: string;
    dealId: string;
    note?: string;
    signupUrl?: string;
  }) {
    const {
      toEmail,
      inviterName,
      inviterRole,            // NEW
      startupName,
      dealId,
      note,
      signupUrl = `${process.env.FRONTEND_URL}/deal/${encodeURIComponent(dealId)}`,
    } = opts;

    const LOGO_URL = process.env.APP_LOGO_URL;
    const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL;
    const WEBSITE_URL = process.env.FRONTEND_URL;

    const safeInviter = esc(inviterName);
    const safeRole = esc(inviterRole);          // NEW
    const safeStartup = esc(startupName);
    const cta = esc(signupUrl);
    const safeNote = note ? esc(note) : null;

    // NEW SUBJECT + PREHEADER per your copy
    const subject = `You’re invited to “${safeStartup}” on Silmaril`;
    const preheader = `${safeStartup} might be your next Startup deal.`;

    const plainText = [
      subject,
      '',
      `${safeStartup} might be your next Startup deal.`,
      `${safeRole} ${inviterName} thought you might be interested to learn ${startupName}. Learn more on their deal page.`,
      safeNote ? `\nNote from ${inviterName}: ${note}` : undefined,
      '',
      `Open the deal: ${signupUrl}`,
      '',
      `Need help? ${SUPPORT_EMAIL}`,
      WEBSITE_URL,
    ].filter(Boolean).join('\n');

    const html = `
  <div style="display:none;max-height:0;overflow:hidden;color:transparent;opacity:0;">
    ${esc(preheader)}
  </div>
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#F9F9F3;padding:24px 0;">
    <tr>
      <td align="center">
        <table role="presentation" cellpadding="0" cellspacing="0" width="640" style="background:#ffffff;border-radius:14px;border:1px solid #E6E8EC;">
          <tr>
            <td style="padding:24px 28px 12px;" align="left">
              <img src="${LOGO_URL}" alt="Silmaril" style="height:24px;display:block" />
            </td>
          </tr>
          <tr>
            <td style="padding:0 28px 8px;" align="left">
              <h1 style="margin:0 0 8px;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:22px;line-height:1.3;color:#0E301C;">
                ${safeStartup} might be your next Startup deal
              </h1>
              <p style="margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.7;color:#344054;">
                <strong style="color:#0E301C;">${safeRole} ${safeInviter}</strong> thought you might be interested to learn
                <strong style="color:#0E301C;">${safeStartup}</strong>. Learn more on their deal page.
              </p>
              ${safeNote ? `<p style="margin:8px 0 0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:13px;color:#475467;">“${safeNote}”</p>` : ''}
            </td>
          </tr>
          <tr>
            <td style="padding:14px 28px 0;" align="left">
              <a href="${cta}"
                 style="display:inline-block;background:#16A34A;color:#ffffff;text-decoration:none;font-weight:600;
                        font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;padding:12px 18px;border-radius:10px;">
                Open the deal →
              </a>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px 24px;" align="left">
              <p style="margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:12px;color:#667085;line-height:1.6;">
                Questions? Contact <a href="mailto:${SUPPORT_EMAIL}" style="color:#0E301C;text-decoration:underline;">${SUPPORT_EMAIL}</a>.
              </p>
            </td>
          </tr>
        </table>

        <div style="font-family:Inter,Segoe UI,Arial,sans-serif;font-size:12px;color:#98A2B3;margin-top:12px;">
          <a href="${WEBSITE_URL}" style="color:#98A2B3;text-decoration:none;">Silmaril</a> • Structured startup deals for faster diligence
        </div>
      </td>
    </tr>
  </table>`;

    await this.sendWithFallback({
      from: `"Silmaril" <${process.env.MAIL_USER}>`,
      to: toEmail,
      subject,
      html,
      text: plainText,
    }, "Deal Invite", signupUrl);
  }

  async sendPasswordResetEmail(toEmail: string, resetUrl: string) {
    const LOGO_URL = process.env.APP_LOGO_URL;
    const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL;
    const WEBSITE_URL = process.env.FRONTEND_URL;

    const safeResetUrl = esc(resetUrl);

    const subject = `Reset your Silmaril password`;
    const preheader = `You requested a password reset for your Silmaril account.`;

    const plainText = [
      subject,
      '',
      `You requested a password reset for your Silmaril account.`,
      '',
      `Click the link below to set a new password. This link will expire in 1 hour.`,
      '',
      `${resetUrl}`,
      '',
      `If you didn't request this, you can safely ignore this email.`,
      '',
      `Need help? ${SUPPORT_EMAIL}`,
      WEBSITE_URL,
      "Silmaril • Structured startup deals for faster diligence",
    ].join("\n");

    const html = `
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#F9F9F3;padding:24px 0;">
  <tr>
    <td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" width="600" style="background:#ffffff;border-radius:14px;border:1px solid #E6E8EC;">
        <tr>
          <td style="padding:24px 28px 12px;" align="left">
            <img src="${LOGO_URL}" alt="Silmaril" style="height:24px;display:block" />
          </td>
        </tr>
        <tr>
          <td style="padding:0 28px 8px;" align="left">
            <h1 style="margin:0 0 8px;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:22px;line-height:1.3;color:#0E301C;">
              Reset your password
            </h1>
            <p style="margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.7;color:#344054;">
              You requested a password reset for your Silmaril account.
              Click the button below to set a new password. This link will expire in 1 hour.
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding:14px 28px 24px;" align="left">
            <a href="${safeResetUrl}"
               style="display:inline-block;background:#16A34A;color:#ffffff;text-decoration:none;font-weight:600;
                      font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;padding:12px 18px;border-radius:10px;">
              Reset Password
            </a>
          </td>
        </tr>
        <tr>
          <td style="padding:18px 28px 24px;border-top:1px solid #E6E8EC;" align="left">
            <p style="margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:12px;color:#667085;line-height:1.6;">
              If you didn’t expect this email, you can safely ignore it. For help, contact
              <a href="mailto:${SUPPORT_EMAIL}" style="color:#0E301C;text-decoration:underline;">${SUPPORT_EMAIL}</a>.
            </p>
          </td>
        </tr>
      </table>
      <div style="font-family:Inter,Segoe UI,Arial,sans-serif;font-size:12px;color:#98A2B3;margin-top:12px;">
        <a href="${WEBSITE_URL}" style="color:#98A2B3;text-decoration:none;">Silmaril</a> • Structured startup deals for faster diligence
      </div>
    </td>
  </tr>
</table>`;

    await this.sendWithFallback({
      from: `"Silmaril" <${process.env.MAIL_USER}>`,
      to: toEmail,
      subject,
      html,
      text: plainText,
    }, 'Password Reset', resetUrl);
  }

  // =========================================================
  // FOUNDER SEQUENCES
  // =========================================================

  // 1. Pitch Deck Uploaded -> Verification needed
  async sendPitchDeckUploadedVerification(toEmail: string, founderName: string, startupName: string) {
    const subject = `Verify your pitch deck to go live on DealX`;
    // const preheader = `We've received your deck for ${startupName}. Verify it now to get listed.`;
    const ctaUrl = `${process.env.FRONTEND_URL}/deals`; // or specific verification link

    const html = `
      <h1>Verify your pitch deck</h1>
      <p>Hi ${founderName},</p>
      <p>We’ve received your pitch deck for <strong>${startupName}</strong>. To make your deal live and visible to investors, please verify your submission details.</p>
      <p>
        <a href="${ctaUrl}" style="background:#16A34A;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;display:inline-block;">Verify Now</a>
      </p>
      <p>If you don't take action, your deck will remain hidden.</p>
    `;

    await this.sendWithFallback({
      to: toEmail,
      subject,
      html,
    }, 'Pitch Deck Verification', ctaUrl);
  }

  async sendPitchDeckVerificationReminder(toEmail: string, founderName: string, startupName: string) {
    const subject = `Reminder: Verify your pitch deck for ${startupName}`;
    const ctaUrl = `${process.env.FRONTEND_URL}/deals`;

    const html = `
      <h1>Action Required: Verify your pitch deck</h1>
      <p>Hi ${founderName},</p>
      <p>It's been 24 hours since you uploaded your deck for <strong>${startupName}</strong>.</p>
      <p>Please verify your submission to make your deal live. Investors cannot see your deal until you do.</p>
      <p>
        <a href="${ctaUrl}" style="background:#dc2626;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;display:inline-block;">Verify Now</a>
      </p>
    `;

    await this.sendWithFallback({
      to: toEmail,
      subject,
      html,
    }, 'Pitch Deck Verification Reminder', ctaUrl);
  }

  // 2. Deal is Live
  async sendDealLive(toEmail: string, founderName: string, startupName: string, dealId: string) {
    const subject = `🚀 Your startup is now live on DealX`;
    const dealUrl = `${process.env.FRONTEND_URL}/deal/${dealId}`;
    
    const html = `
      <h1>Your deal is live!</h1>
      <p>Hi ${founderName},</p>
      <p>Great news! <strong>${startupName}</strong> is now live on DealX.</p>
      <p>Investors can now discover and view your deal.</p>
      <p><strong>Next Steps:</strong></p>
      <ul>
        <li>Review your public deal page.</li>
        <li>Invite investors to view your deal.</li>
        <li>Add a dataroom if you haven't already.</li>
      </ul>
      <p>
        <a href="${dealUrl}" style="background:#16A34A;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;display:inline-block;">View Live Deal</a>
      </p>
    `;

    await this.sendWithFallback({
      to: toEmail,
      subject,
      html,
    }, 'Deal Live Notification', dealUrl);
  }

  // 3. Invite Investors Reminder (Live + 24h)
  async sendInviteInvestorsReminder(toEmail: string, founderName: string, dealId: string) {
    const subject = `Invite investors to your live deal`;
    const inviteUrl = `${process.env.FRONTEND_URL}/deal/${dealId}?action=invite`;
    // Suggested text could be passed or hardcoded here
    const suggestedText = "I've just listed my startup on DealX. Check out our deal page here: [Link]";

    const html = `
      <h1>Boost your deal visibility</h1>
      <p>Hi ${founderName},</p>
      <p>Your deal has been live for 24 hours. Now is the perfect time to invite investors from your network.</p>
      <p><strong>Suggested Outreach:</strong></p>
      <blockquote style="background:#f9f9f9;border-left:4px solid #ccc;padding:10px;">
        "${suggestedText}"
      </blockquote>
      <p>
        <a href="${inviteUrl}" style="background:#16A34A;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;display:inline-block;">Invite Investors</a>
      </p>
    `;

    await this.sendWithFallback({
      to: toEmail,
      subject,
      html,
    }, 'Invite Investors Reminder', inviteUrl);
  }

  // 4. Investor Expressed Interest (Save/Score)
  async sendInvestorInterest(
    toEmail: string,
    founderName: string,
    investorName: string,
    action: 'high_score' | 'saved',
    opts?: {
      dealId: string;
      founderUserId: string;
      investorUserId: string;
      startupName: string;
    },
  ) {
    const subject = `🔔 An investor is interested in your startup`;

    const baseUrl = process.env.FRONTEND_URL;
    let ctaUrl = `${baseUrl}/connections`;

    if (opts?.dealId && opts?.founderUserId && opts?.investorUserId && baseUrl) {
      const token = signEmailConnectionToken({
        dealId: opts.dealId,
        founderUserId: opts.founderUserId,
        investorUserId: opts.investorUserId,
        action,
      });
      ctaUrl = `${baseUrl}/connections/build-from-email?token=${encodeURIComponent(token)}`;
    }

    const actionText = action === 'saved' ? 'saved your deal' : 'gave your deal a high score';

    const html = `
      <h1>New Investor Interest</h1>
      <p>Hi ${founderName},</p>
      <p>Good news! <strong>${investorName}</strong> just ${actionText}.</p>
      <p>This is a great signal. You can use Silmaril to send them a connection request and start the conversation.</p>
      <p>
        <a href="${ctaUrl}" style="background:#16A34A;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;display:inline-block;">Build connection</a>
      </p>
    `;

    await this.sendWithFallback({
      to: toEmail,
      subject,
      html,
    }, 'Investor Interest', ctaUrl);
  }

  // 5. Add Dataroom Reminder (Live + 48h + missing dataroom)
  async sendDataroomReminder(toEmail: string, founderName: string, dealId: string) {
    const subject = `Add your dataroom to increase investor trust`;
    const uploadUrl = `${process.env.FRONTEND_URL}/deal/${dealId}/edit`; // approx path

    const html = `
      <h1>Complete your deal profile</h1>
      <p>Hi ${founderName},</p>
      <p>We noticed you haven't added a data room yet. Deals with data rooms get <strong>3x more engagement</strong>.</p>
      <p>Upload your pitch deck, financial models, and other due diligence docs to build trust with investors.</p>
      <p>
        <a href="${uploadUrl}" style="background:#16A34A;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;display:inline-block;">Upload Documents</a>
      </p>
    `;

    await this.sendWithFallback({
      to: toEmail,
      subject,
      html,
    }, 'Dataroom Reminder', uploadUrl);
  }

  // 6. Scoring Update
  async sendScoringUpdate(toEmail: string, founderName: string, oldScore: number, newScore: number, dealId: string) {
    const subject = `New insights on your startup performance`;
    const analyticsUrl = `${process.env.FRONTEND_URL}/deal/${dealId}/analytics`;
    const delta = newScore - oldScore;
    const sign = delta > 0 ? "+" : "";

    const html = `
      <h1>Your Deal Score Updated</h1>
      <p>Hi ${founderName},</p>
      <p>Our AI analysis has updated your deal score based on recent data.</p>
      <p style="font-size:18px;">
        Old Score: <strong>${oldScore}</strong> &rarr; New Score: <strong>${newScore}</strong> 
        <span style="color:${delta > 0 ? '#16A34A' : '#DC2626'}">(${sign}${delta})</span>
      </p>
      <p>
        <a href="${analyticsUrl}" style="background:#16A34A;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;display:inline-block;">View Analytics</a>
      </p>
    `;

    await this.sendWithFallback({
      to: toEmail,
      subject,
      html,
    }, 'Scoring Update', analyticsUrl);
  }

  // 7. Investor Wants to Connect (Connection Request)
  async sendInvestorConnectionRequest(
    toEmail: string,
    founderName: string,
    investorName: string,
    requestNote: string,
    intent: ConnectionIntent,
  ) {
    const subject = `💬 Investor wants to connect with you`;
    const connectionsUrl = `${process.env.FRONTEND_URL}/connections`; // Incoming tab

    const html = `
      <h1>New Connection Request</h1>
      <p>Hi ${founderName},</p>
      <p><strong>${investorName}</strong> wants to connect regarding your deal.</p>
      <p><strong>Intent:</strong> ${formatIntent(intent)}</p>
      <p><strong>Message:</strong></p>
      <blockquote style="background:#f9f9f9;border-left:4px solid #ccc;padding:10px;">
        "${requestNote}"
      </blockquote>
      <p>
        <a href="${connectionsUrl}" style="background:#16A34A;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;display:inline-block;">Respond Now</a>
      </p>
    `;

    await this.sendWithFallback({
      to: toEmail,
      subject,
      html,
    }, 'Investor Connection Request', connectionsUrl);
  }

  // 8. Founder Accepted Investor's Connection Request
  async sendConnectionAccepted(toEmail: string, investorName: string, founderName: string) {
    const subject = `✅ Connection request accepted`;
    const connectionsUrl = `${process.env.FRONTEND_URL}/connections`;

    const html = `
      <h1>Connection Accepted</h1>
      <p>Hi ${investorName},</p>
      <p><strong>${founderName}</strong> has accepted your request. You can now connect.</p>
      <p>
        <a href="${connectionsUrl}" style="background:#16A34A;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;display:inline-block;">Open Connection</a>
      </p>
    `;

    await this.sendWithFallback({
      to: toEmail,
      subject,
      html,
    }, 'Connection Accepted', connectionsUrl);
  }

  async sendCoFounderInvite(opts: {
    toEmail: string;
    founderName: string;
    coFounderName: string;
    startupName: string;
    signupUrl?: string;
  }) {
    const {
      toEmail,
      founderName,
      coFounderName,
      startupName,
      signupUrl = `${process.env.FRONTEND_URL}/signup`,
    } = opts;

    const LOGO_URL = process.env.APP_LOGO_URL;
    const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL;
    const WEBSITE_URL = process.env.FRONTEND_URL;

    const safeFounder = esc(founderName);
    const safeCoFounder = esc(coFounderName);
    const safeStartup = esc(startupName);
    const cta = esc(signupUrl);

    const subject = `${safeFounder} invited you to join ${safeStartup} on Silmaril`;
    const preheader = `Join your team on Silmaril and manage your startup's deal page.`;

    const plainText = [
      subject,
      '',
      `Hi ${coFounderName},`,
      '',
      `${founderName} has invited you to join the ${startupName} team on Silmaril.`,
      '',
      `Join your team: ${signupUrl}`,
      '',
      `Need help? ${SUPPORT_EMAIL}`,
      WEBSITE_URL,
    ].join('\n');

    const html = `
<div style="display:none;max-height:0;overflow:hidden;color:transparent;opacity:0;">
  ${esc(preheader)}
</div>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#F9F9F3;padding:24px 0;">
  <tr>
    <td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" width="640" style="background:#ffffff;border-radius:14px;border:1px solid #E6E8EC;">
        <tr>
          <td style="padding:24px 28px 12px;" align="left">
            <img src="${LOGO_URL}" alt="Silmaril" style="height:24px;display:block" />
          </td>
        </tr>
        <tr>
          <td style="padding:0 28px 8px;" align="left">
            <h1 style="margin:0 0 8px;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:22px;line-height:1.3;color:#0E301C;">
              Join ${safeStartup} on Silmaril
            </h1>
            <p style="margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.7;color:#344054;">
              Hi ${safeCoFounder},
            </p>
            <p style="margin:8px 0 0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.7;color:#344054;">
              <strong>${safeFounder}</strong> has invited you to join the <strong>${safeStartup}</strong> team on Silmaril.
              By joining, you'll be able to view your startup's deal page, analytics, and manage investor connections.
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding:14px 28px 24px;" align="left">
            <a href="${cta}"
               style="display:inline-block;background:#16A34A;color:#ffffff;text-decoration:none;font-weight:600;
                      font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;padding:12px 18px;border-radius:10px;">
              Join your team
            </a>
          </td>
        </tr>
        <tr>
          <td style="padding:18px 28px 24px;border-top:1px solid #E6E8EC;" align="left">
            <p style="margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:12px;color:#667085;line-height:1.6;">
              Questions? Contact <a href="mailto:${SUPPORT_EMAIL}" style="color:#0E301C;text-decoration:underline;">${SUPPORT_EMAIL}</a>.
            </p>
          </td>
        </tr>
      </table>

      <div style="font-family:Inter,Segoe UI,Arial,sans-serif;font-size:12px;color:#98A2B3;margin-top:12px;">
        <a href="${WEBSITE_URL}" style="color:#98A2B3;text-decoration:none;">Silmaril</a> • Structured startup deals for faster diligence
      </div>
    </td>
  </tr>
</table>`;

    await this.sendWithFallback({
      from: `"Silmaril" <${process.env.MAIL_USER}>`,
      to: toEmail,
      subject,
      html,
      text: plainText,
    }, 'Co-Founder Invite', signupUrl);
  }

  async sendCoFounderAddedEmail(opts: {
    toEmail: string;
    founderName: string;
    coFounderName: string;
    startupName: string;
    loginUrl?: string;
  }) {
    const {
      toEmail,
      founderName,
      coFounderName,
      startupName,
      loginUrl = `${process.env.FRONTEND_URL}/login`,
    } = opts;

    const LOGO_URL = process.env.APP_LOGO_URL;
    const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL;
    const WEBSITE_URL = process.env.FRONTEND_URL;

    const safeFounder = esc(founderName);
    const safeCoFounder = esc(coFounderName);
    const safeStartup = esc(startupName);
    const cta = esc(loginUrl);

    const subject = `You've been added to ${safeStartup} team on Silmaril`;
    const preheader = `Manage your new startup's deal page on Silmaril.`;

    const plainText = [
      subject,
      '',
      `Hi ${coFounderName},`,
      '',
      `${founderName} has added you to the ${startupName} team on Silmaril.`,
      '',
      `Since you already have an account, you can log in to view the deal page: ${loginUrl}`,
      '',
      `Need help? ${SUPPORT_EMAIL}`,
      WEBSITE_URL,
    ].join('\n');

    const html = `
<div style="display:none;max-height:0;overflow:hidden;color:transparent;opacity:0;">
  ${esc(preheader)}
</div>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#F9F9F3;padding:24px 0;">
  <tr>
    <td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" width="640" style="background:#ffffff;border-radius:14px;border:1px solid #E6E8EC;">
        <tr>
          <td style="padding:24px 28px 12px;" align="left">
            <img src="${LOGO_URL}" alt="Silmaril" style="height:24px;display:block" />
          </td>
        </tr>
        <tr>
          <td style="padding:0 28px 8px;" align="left">
            <h1 style="margin:0 0 8px;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:22px;line-height:1.3;color:#0E301C;">
              You're part of ${safeStartup} on Silmaril
            </h1>
            <p style="margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.7;color:#344054;">
              Hi ${safeCoFounder},
            </p>
            <p style="margin:8px 0 0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.7;color:#344054;">
              <strong>${safeFounder}</strong> has added you to the <strong>${safeStartup}</strong> team on Silmaril.
              Since you already have an account, you can simply log in to view the deal page, check analytics, and manage investor connections.
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding:14px 28px 24px;" align="left">
            <a href="${cta}"
               style="display:inline-block;background:#16A34A;color:#ffffff;text-decoration:none;font-weight:600;
                      font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;padding:12px 18px;border-radius:10px;">
              Go to Login
            </a>
          </td>
        </tr>
        <tr>
          <td style="padding:18px 28px 24px;border-top:1px solid #E6E8EC;" align="left">
            <p style="margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:12px;color:#667085;line-height:1.6;">
              Questions? Contact <a href="mailto:${SUPPORT_EMAIL}" style="color:#0E301C;text-decoration:underline;">${SUPPORT_EMAIL}</a>.
            </p>
          </td>
        </tr>
      </table>

      <div style="font-family:Inter,Segoe UI,Arial,sans-serif;font-size:12px;color:#98A2B3;margin-top:12px;">
        <a href="${WEBSITE_URL}" style="color:#98A2B3;text-decoration:none;">Silmaril</a> • Structured startup deals for faster diligence
      </div>
    </td>
  </tr>
</table>`;

    await this.sendWithFallback({
      from: `"Silmaril" <${process.env.MAIL_USER}>`,
      to: toEmail,
      subject,
      html,
      text: plainText,
    }, 'Co-Founder Added', loginUrl);
  }

  async sendAnalyticsApprovalRequest(
    toEmail: string,
    founderName: string,
    investorName: string,
    startupName: string,
    investorDealId: string,
  ) {
    const LOGO_URL = process.env.APP_LOGO_URL;
    const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL;
    const WEBSITE_URL = process.env.FRONTEND_URL;

    // Direct link to the deals page
    const approveUrl = `${WEBSITE_URL}/deals?approveAnalytics=${investorDealId}`;

    const subject = `Analytics access requested for ${esc(startupName)}`;
    const preheader = `${esc(investorName)} is moving forward and requesting access to your analytics.`;

    const plainText = [
      subject,
      '',
      `Hi ${esc(founderName)},`,
      '',
      `${esc(investorName)} is moving forward with ${esc(startupName)} and is now requesting access to your deal's analytics.`,
      '',
      `Approve access: ${approveUrl}`,
      '',
      `Need help? ${SUPPORT_EMAIL}`,
      WEBSITE_URL,
    ].join('\n');

    const html = `
<div style="display:none;max-height:0;overflow:hidden;color:transparent;opacity:0;">
  ${esc(preheader)}
</div>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#F9F9F3;padding:24px 0;">
  <tr>
    <td align="center">
      <table role="presentation" cellpadding="0" cellspacing="0" width="600" style="background:#ffffff;border-radius:14px;border:1px solid #E6E8EC;">
        <tr>
          <td style="padding:24px 28px 12px;" align="left">
            <img src="${LOGO_URL}" alt="Silmaril" style="height:24px;display:block" />
          </td>
        </tr>
        <tr>
          <td style="padding:0 28px 8px;" align="left">
            <h1 style="margin:0 0 8px;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:20px;line-height:1.3;color:#0E301C;">
              Analytics access requested
            </h1>
            <p style="margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.7;color:#344054;">
              Hi ${esc(founderName)},<br><br>
              <strong style="color:#0E301C;">${esc(investorName)}</strong> is moving forward with 
              <strong style="color:#0E301C;">${esc(startupName)}</strong> and is now requesting access 
              to your deal's analytics.
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding:14px 28px 24px;" align="left">
            <a href="${approveUrl}"
               style="display:inline-block;background:#16A34A;color:#ffffff;text-decoration:none;font-weight:600;
                      font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;padding:12px 18px;border-radius:10px;">
              Approve Access
            </a>
          </td>
        </tr>
        <tr>
          <td style="padding:18px 28px 24px;border-top:1px solid #E6E8EC;" align="left">
            <p style="margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:12px;color:#667085;line-height:1.6;">
              If you have any questions, please contact
              <a href="mailto:${SUPPORT_EMAIL}" style="color:#0E301C;text-decoration:underline;">${SUPPORT_EMAIL}</a>.
            </p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>`;

    await this.sendWithFallback({
      from: `"Silmaril" <${process.env.MAIL_USER}>`,
      to: toEmail,
      subject,
      html,
      text: plainText,
    }, 'Analytics Approval Request', approveUrl);
  }
}
