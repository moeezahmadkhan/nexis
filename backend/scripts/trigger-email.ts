import { NestFactory } from '@nestjs/core';
import { MailerService } from '../src/mailer/mailer.service';
import { AppModule } from '../src/app.module';
import { ConnectionIntent } from '../src/connections/connection.enums';

async function bootstrap() {
    process.env.NO_COLOR = 'true'; // clean logs
    // We can just use the service directly if we mock env, but using the Module ensures config loading
    // However, loading AppModule might connect to DB which we might not want to wait for or might fail if running locally without DB
    // Ideally we just want MailerService.
    
    // Quick load of dotenv for local testing if not using Nest's ConfigModule
    // require('dotenv').config(); 
    
    // Let's rely on Nest to load env via AppModule -> ConfigModule, 
    // or we can manually instantiate MailerService since it has no dependencies other than env vars.
    // Manual instantiation is faster and safer for a lightweight script.
    
    // Ensure ENV vars are loaded
    const path = require('path');
    require('dotenv').config({ path: path.join(__dirname, '../.env') });

    if (!process.env.MAIL_USER || !process.env.MAIL_PASS) {
        console.error('Error: MAIL_USER or MAIL_PASS not found in environment');
        process.exit(1);
    }

    const mailer = new MailerService();
    
    const args = process.argv.slice(2);
    if (args.length < 2) {
        console.log(`
Usage: ts-node scripts/trigger-email.ts <email_type> <to_email>

Available email types:
  1. founder_invite
  2. sector_approved
  3. sector_rejected
  4. dataroom_access_request
  5. deal_invite
  6. password_reset
  7. pitch_uploaded
  8. pitch_verify_reminder
  9. deal_live
  10. investor_invite_reminder
  11. investor_interest
  12. dataroom_reminder
  13. scoring_update
  14. connection_request
  15. cofounder_invite
  16. cofounder_added
        `);
        process.exit(0);
    }

    const type = args[0];
    const toEmail = args[1];

    console.log(`Sending "${type}" to ${toEmail}...`);

    try {
        switch (type) {
            case 'founder_invite':
                await mailer.sendFounderInvite({
                    toEmail,
                    founderFirstName: 'TestFounder',
                    startupName: 'TestStartup AI',
                    signupUrl: 'https://example.com/signup',
                });
                break;
            case 'sector_approved':
                await mailer.sendSectorSuggestionApprovedToFounder({
                    toEmail,
                    founderFirstName: 'TestFounder',
                    sectorName: 'Generative AI',
                    dashboardUrl: 'https://example.com/dashboard',
                });
                break;
            case 'sector_rejected':
                await mailer.sendSectorSuggestionRejectedToFounder({
                    toEmail,
                    founderFirstName: 'TestFounder',
                    suggestedName: 'Bad Sector Name',
                    reason: 'Duplicate of AI',
                });
                break;
            case 'dataroom_access_request':
                await mailer.sendDataroomAccessRequestToFounder({
                    founderEmail: toEmail,
                    founderFirstName: 'Founder',
                    requesterName: 'Test Investor',
                    requesterEmail: 'investor@test.com',
                    requesterRole: 'Investor',
                    startupName: 'TestStartup AI',
                    dealId: 'test-deal-id',
                    dashboardUrl: 'https://example.com/deal/123',
                });
                break;
            case 'deal_invite':
                await mailer.sendDealInviteEmail({
                    toEmail,
                    inviterName: 'Inviter Name',
                    inviterRole: 'Connector',
                    startupName: 'TestStartup AI',
                    dealId: 'test-deal-id',
                    note: 'Check this out!',
                    signupUrl: 'https://example.com/deal/123',
                });
                break;
            case 'password_reset':
                await mailer.sendPasswordResetEmail(toEmail, 'https://example.com/reset?token=123');
                break;
            case 'pitch_uploaded':
                await mailer.sendPitchDeckUploadedVerification(toEmail, 'Founder', 'TestStartup AI');
                break;
            case 'pitch_verify_reminder':
                await mailer.sendPitchDeckVerificationReminder(toEmail, 'Founder', 'TestStartup AI');
                break;
            case 'deal_live':
                await mailer.sendDealLive(toEmail, 'Founder', 'TestStartup AI', 'test-deal-id');
                break;
            case 'investor_invite_reminder':
                await mailer.sendInviteInvestorsReminder(toEmail, 'Founder', 'test-deal-id');
                break;
            case 'investor_interest':
                await mailer.sendInvestorInterest(toEmail, 'Founder', 'Interested Investor', 'saved');
                break;
            case 'dataroom_reminder':
                await mailer.sendDataroomReminder(toEmail, 'Founder', 'test-deal-id');
                break;
            case 'scoring_update':
                await mailer.sendScoringUpdate(toEmail, 'Founder', 75, 85, 'test-deal-id');
                break;
            case 'connection_request':
                await mailer.sendInvestorConnectionRequest(toEmail, 'Founder', 'Connecting Investor', 'I would like to connect.', ConnectionIntent.INVEST);
                break;
            case 'cofounder_invite':
                await mailer.sendCoFounderInvite({
                    toEmail,
                    founderName: 'Main Founder',
                    coFounderName: 'Co-Founder',
                    startupName: 'TestStartup AI',
                    signupUrl: 'https://example.com/join',
                });
                break;
            case 'cofounder_added':
                await mailer.sendCoFounderAddedEmail({
                    toEmail,
                    founderName: 'Main Founder',
                    coFounderName: 'Co-Founder',
                    startupName: 'TestStartup AI',
                    loginUrl: 'https://example.com/login',
                });
                break;
            default:
                console.error(`Unknown email type: ${type}`);
                process.exit(1);
        }
        console.log('✅ Email sent successfully!');
    } catch (e) {
        console.error('❌ Failed to send email:', e);
    }
}

bootstrap();
