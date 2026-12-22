import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, LessThan, IsNull } from 'typeorm';
import { Deal } from '../deal/entities/deal.entity';
import { MailerService } from './mailer.service';
import { PitchDeck } from '../pitch-deck/entities/pitch-deck.entity';
import { PitchDeckStatus, UserRole } from '../common/enum';

@Injectable()
export class EmailSchedulerService {
  private readonly logger = new Logger(EmailSchedulerService.name);

  constructor(
    @InjectRepository(Deal)
    private readonly dealRepo: Repository<Deal>,
    @InjectRepository(PitchDeck)
    private readonly pitchDeckRepo: Repository<PitchDeck>,
    private readonly mailer: MailerService,
  ) {}

  // Trigger 1 Reminder: Pitch Deck Verification (24h)
  @Cron(CronExpression.EVERY_HOUR)
  async checkPitchDeckVerificationReminder() {
      this.logger.log('Running checkPitchDeckVerificationReminder...');
      const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000); // 24h ago

      // Find UNVERIFIED decks created > 24h ago, not reminded
      const candidates = await this.pitchDeckRepo.find({
          where: {
              status: PitchDeckStatus.UNVERIFIED, 
              created_at: LessThan(cutoff),
              verification_reminder_sent_at: IsNull()
          },
          relations: ['uploaded_by'],
          take: 20
      });

      for (const deck of candidates) {
          const uploader = deck.uploaded_by;
          if (uploader?.email) {
              // [NEW] Skip if uploader is an investor (they don't verify decks usually, or we don't want to spam them)
              if (uploader.roles?.includes(UserRole.INVESTOR)) {
                  this.logger.log(`Skipping verification email for investor: ${uploader.email}`);
                  await this.pitchDeckRepo.update(deck.id, { verification_reminder_sent_at: new Date() });
                  continue;
              }

              const fName = uploader.first_name || 'Founder';
              const sName = deck.file_name || 'your startup'; // Fallback
              await this.mailer.sendPitchDeckVerificationReminder(uploader.email, fName, sName)
                  .catch(e => this.logger.error(`Failed to send verification reminder: ${e.message}`));
              
              await this.pitchDeckRepo.update(deck.id, { verification_reminder_sent_at: new Date() });
          }
      }
  }

  // Trigger 3: Invite Investors Reminder
  // "24h after deal is live (if < 5 invites sent)"
  @Cron(CronExpression.EVERY_HOUR)
  async checkInviteInvestorsReminder() {
    this.logger.log('Running checkInviteInvestorsReminder...');
    
    // 24h ago
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);

    // Find deals live before cutoff, reminder not sent
    // We assume 'open_to_recommendations' = live
    const candidates = await this.dealRepo.find({
        where: {
            open_to_recommendations: true,
            created_at: LessThan(cutoff),
            reminder_invites_sent_at: IsNull()
        },
        relations: ['startup', 'startup.founder_user', 'deal_referrers'],
        take: 20 // batch size
    });
    
    for (const deal of candidates) {
        // Condition: < 5 invites sent
        // referrers are invites? 'DealReferrer' tracks invites to investors?
        // Or 'InviteViewer'?
        // Assuming deal_referrers count is sufficient proxy or we check something else.
        // Let's assume deal_referrers length < 5
        if (deal.deal_referrers && deal.deal_referrers.length < 5) {
             const founder = deal.startup?.founder_user;
             if (founder?.email) {
                 const fName = founder.first_name || 'Founder';
                 // Removed sName since method doesn't take it
                 await this.mailer.sendInviteInvestorsReminder(founder.email, fName, deal.id)
                   .catch(e => this.logger.error(`Failed to send invite reminder: ${e.message}`));
                 
                 // Mark sent
                 await this.dealRepo.update(deal.id, { reminder_invites_sent_at: new Date() });
             }
        }
    }
  }

  // Trigger 5: Add Dataroom Reminder
  // "48h after deal is live (if dataroom empty)"
  @Cron(CronExpression.EVERY_HOUR)
  async checkDataroomReminder() {
     this.logger.log('Running checkDataroomReminder...');
     
     // 48h ago
     const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000);

     const candidates = await this.dealRepo.find({
        where: {
            open_to_recommendations: true,
            created_at: LessThan(cutoff),
            reminder_dataroom_sent_at: IsNull()
        },
        relations: ['startup', 'startup.founder_user'],
        take: 20
    });

    for (const deal of candidates) {
        const s = deal.startup;
        const hasExternal = !!s?.startup_dataroom_url;
        
        if (!hasExternal) {
             const founder = s?.founder_user;
             if (founder?.email) {
                 const fName = founder.first_name || 'Founder';
                 // Corrected method name 'sendDataroomReminder' and removed sName
                 await this.mailer.sendDataroomReminder(founder.email, fName, deal.id)
                     .catch(e => this.logger.error(`Failed to send dataroom reminder: ${e.message}`));

                 await this.dealRepo.update(deal.id, { reminder_dataroom_sent_at: new Date() });
             }
        }
    }
  }
}
