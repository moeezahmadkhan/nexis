import 'dotenv/config'; // Loads .env file
import { MailerService } from '../src/mailer/mailer.service';
import { ConnectionIntent } from '../src/connections/connection.enums';

async function main(overrideTrigger?: string) {
  const mailer = new MailerService();
  const targetEmail = process.env.TEST_EMAIL_RECIPIENT || process.env.MAIL_USER; // Default to sender if not set

  if (!targetEmail) {
      console.error('Error: TEST_EMAIL_RECIPIENT or MAIL_USER not set in .env');
      process.exit(1);
  }

  const args = process.argv.slice(2);
  const trigger = overrideTrigger || args[0];

  if (!overrideTrigger) console.log(`Sending emails to: ${targetEmail}`);

  try {
    switch (trigger) {
      // --- 1. ONBOARDING & ACCOUNT ---
      case 'onboarding-nomination':
        console.log('Testing: sendFounderInvite (Nomination)...');
        await mailer.sendFounderInvite({
          toEmail: targetEmail,
          startupName: 'Acme Robotics',
          signupUrl: 'http://localhost:8080/signup?token=abc',
        });
        break;

      case 'co-founder-invite':
        console.log('Testing: sendCoFounderInvite...');
        await mailer.sendCoFounderInvite({
          toEmail: targetEmail,
          founderName: 'Moeez Ahmad',
          coFounderName: 'Hamid Khan',
          startupName: 'Silmaril AI',
          signupUrl: 'http://localhost:8080/signup',
        });
        break;
      
      case 'deal-invite':
        console.log('Testing: sendDealInviteEmail...');
        await mailer.sendDealInviteEmail({
          toEmail: targetEmail,
          inviterName: 'Hamid',
          inviterRole: 'Investor',
          startupName: 'Acme Robotics',
          dealId: 'test-deal-id',
        });
        break;

      case 'password-reset':
        console.log('Testing: sendPasswordResetEmail...');
        await mailer.sendPasswordResetEmail(targetEmail, 'http://localhost:8080/reset-password?token=xyz');
        break;

      // --- 2. VERIFICATION & ACTIVATION ---
      case 'verification':
        console.log('Testing: sendPitchDeckUploadedVerification...');
        await mailer.sendPitchDeckUploadedVerification(targetEmail, 'Test Founder', 'Test Startup Inc');
        break;
      
      case 'verification-reminder':
         console.log('Testing: sendPitchDeckVerificationReminder...');
         await mailer.sendPitchDeckVerificationReminder(targetEmail, 'Test Founder', 'Test Startup Inc');
         break;

      case 'live':
        console.log('Testing: sendDealLive...');
        await mailer.sendDealLive(targetEmail, 'Test Founder', 'Test Startup Inc', 'test-deal-id');
        break;

      // --- 3. INVESTOR ACTIVITY & ENGAGEMENT ---
      case 'investor-interest-saved':
        console.log('Testing: sendInvestorInterest (saved)...');
        await mailer.sendInvestorInterest(targetEmail, 'Test Founder', 'VC Partner', 'saved');
        break;

      case 'investor-interest-score':
        console.log('Testing: sendInvestorInterest (high_score)...');
        await mailer.sendInvestorInterest(targetEmail, 'Test Founder', 'VC Partner', 'high_score');
        break;

      case 'connection-request':
        console.log('Testing: sendInvestorConnectionRequest...');
        await mailer.sendInvestorConnectionRequest(targetEmail, 'Test Founder', 'VC Partner', 'Hello, let\'s chat!', ConnectionIntent.INVEST);
        break;

      case 'connection-accepted':
        console.log('Testing: sendConnectionAccepted...');
        await mailer.sendConnectionAccepted(targetEmail, 'Test Investor', 'Test Founder');
        break;

      case 'dataroom-request':
        console.log('Testing: sendDataroomAccessRequestToFounder...');
        await mailer.sendDataroomAccessRequestToFounder({
          founderEmail: targetEmail,
          requesterName: 'Hamid Khan',
          requesterEmail: 'hamid@investor.com',
          startupName: 'Acme Robotics',
          dealId: 'test-deal-id',
        });
        break;

      // --- 4. UPDATES & REMINDERS ---
      case 'invite-reminder':
        console.log('Testing: sendInviteInvestorsReminder...');
        await mailer.sendInviteInvestorsReminder(targetEmail, 'Test Founder', 'test-deal-id');
        break;

      case 'dataroom-reminder':
        console.log('Testing: sendDataroomReminder...');
        await mailer.sendDataroomReminder(targetEmail, 'Test Founder', 'test-deal-id');
        break;

      case 'scoring-update':
        console.log('Testing: sendScoringUpdate...');
        await mailer.sendScoringUpdate(targetEmail, 'Test Founder', 75, 82, 'test-deal-id');
        break;

      case 'sector-approved':
        console.log('Testing: sendSectorSuggestionApprovedToFounder...');
        await mailer.sendSectorSuggestionApprovedToFounder({
          toEmail: targetEmail,
          sectorName: 'Deep Tech',
          startupName: 'Acme Robotics',
        });
        break;

      case 'sector-rejected':
        console.log('Testing: sendSectorSuggestionRejectedToFounder...');
        await mailer.sendSectorSuggestionRejectedToFounder({
          toEmail: targetEmail,
          suggestedName: 'Magic Tech',
          reason: 'Duplicate of Deep Tech',
        });
        break;

      case 'all':
        console.log('--- RUNNING FULL BATCH TEST ---');
        const triggers = [
          'onboarding-nomination', 'deal-invite', 'password-reset',
          'verification', 'verification-reminder', 'live',
          'investor-interest-saved', 'investor-interest-score', 'connection-request', 'connection-accepted', 'dataroom-request',
          'invite-reminder', 'dataroom-reminder', 'scoring-update', 'sector-approved', 'sector-rejected'
        ];
        for (const t of triggers) {
          console.log(`\n> Batch Trigger: ${t}`);
          await main(t); 
        }
        return; 

      default:
        console.log(`
Usage: ts-node scripts/test-email-triggers.ts <trigger>

Available triggers:
  1. Onboarding & Account:
     - onboarding-nomination
     - co-founder-invite
     - deal-invite
     - password-reset

  2. Verification & Activation:
     - verification
     - verification-reminder
     - live

  3. Investor Activity & Engagement:
     - investor-interest-saved
     - investor-interest-score
     - connection-request
     - connection-accepted
     - dataroom-request

  4. Updates & Reminders:
     - invite-reminder
     - dataroom-reminder
     - scoring-update
     - sector-approved
     - sector-rejected

  ALL SEQUENCES:
     - all
        `);
    }
    if (trigger !== 'all') console.log('Done!');
  } catch (error) {
    console.error('Failed to send email:', error);
  }
}

// Modify main to accept optional trigger for 'all' command
async function runMain() {
  const args = process.argv.slice(2);
  await main(args[0]);
}

runMain();
