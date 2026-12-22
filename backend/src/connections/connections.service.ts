import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import { ConnectionRequest } from './entities/connection-request.entity';
import { Connection } from './entities/connection.entity';
import { User } from '../user/entities/user.entity';
import { Deal } from '../deal/entities/deal.entity';
import { ConnectionIntent, ConnectionRequestStatus } from './connection.enums';
import { UserRole } from '../common/enum';
import { DealScore } from '../deal/entities/deal-score.entity';
import { Message } from '../messages/entities/message.entity';
import { DealReferrer } from '../deal/entities/deal-referrer.entity';

import { MailerService } from '../mailer/mailer.service';

@Injectable()
export class ConnectionsService {
  constructor(
    @InjectRepository(ConnectionRequest)
    private readonly requestRepo: Repository<ConnectionRequest>,
    @InjectRepository(Connection)
    private readonly connectionRepo: Repository<Connection>,
    @InjectRepository(Deal)
    private readonly dealRepo: Repository<Deal>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(DealScore)
    private readonly scoreRepo: Repository<DealScore>,
    @InjectRepository(Message)
    private readonly messageRepo: Repository<Message>,
    @InjectRepository(DealReferrer)
    private readonly referrerRepo: Repository<DealReferrer>,
    private readonly mailer: MailerService, // [NEW] injected
  ) {}

  /**
   * Create a connection request
   * - Investors can request to connect with founders (Rate limit: 10/day)
   * - Founders can request to connect with investors (Rate limit: 5/day + Warm Match)
   */
  async createRequest(
    fromUserId: string,
    dealId: string,
    message: string,
    intent: ConnectionIntent,
    toUserId?: string, // [NEW] Optional target user (required for Founder -> Investor)
  ) {
    const fromUser = await this.userRepo.findOne({ where: { id: fromUserId } });
    if (!fromUser) throw new NotFoundException('User not found');

    const deal = await this.dealRepo.findOne({
      where: { id: dealId },
      relations: ['startup', 'startup.founder_user'],
    });
    if (!deal) throw new NotFoundException('Deal not found');

    // Determine direction
    let toUser: User | null;
    const isInvestorSender = fromUser.roles.includes(UserRole.INVESTOR);
    const isFounderSender = fromUser.roles.includes(UserRole.STARTUP);

    if (toUserId) {
       // Explicit target (e.g. Founder inviting specific Investor)
       toUser = await this.userRepo.findOne({ where: { id: toUserId } });
       if (!toUser) throw new NotFoundException('Target user not found');
       
       // Basic role validation could go here (e.g. if sender=Founder, target must be Investor)
    } else if (isInvestorSender) {
      if (!deal.startup?.founder_user) throw new BadRequestException('Deal has no founder linked');
      toUser = deal.startup.founder_user!;
      
      // Check if already connected
      const existingConn = await this.connectionRepo.findOne({
        where: { founder_id: toUser.id, investor_id: fromUserId, deal_id: deal.id },
      });
      if (existingConn) throw new BadRequestException('Already connected');

    } else if (isFounderSender) {
        throw new BadRequestException('For founder requests, a target user must be specified.');
    } else {
        throw new ForbiddenException('Invalid role for connection request');
    }

    // Rate Limit Check
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dailyCount = await this.requestRepo.count({
      where: {
        from_user_id: fromUserId,
        created_at: MoreThan(today),
      },
    });

    const limit = isInvestorSender ? 50 : 25;
    if (dailyCount >= limit) {
      throw new ForbiddenException(`Daily connection request limit reached (${limit}).`);
    }

    // Check for existing pending request
    const pending = await this.requestRepo.findOne({
      where: {
        from_user_id: fromUserId,
        to_user_id: toUser.id,
        deal_id: deal.id,
        status: ConnectionRequestStatus.PENDING,
      },
    });
    if (pending) throw new BadRequestException('Connection request already pending.');

    const req = this.requestRepo.create({
      fromUser,
      toUser,
      deal,
      message,
      intent,
      status: ConnectionRequestStatus.PENDING,
    });

    console.log(`[ConnectionsService] Saving request: from ${fromUserId} to ${toUser.id} for deal ${dealId}`);
    const saved = await this.requestRepo.save(req);

    // [NEW] Trigger Email 7: Investor Connection Request
    // Check intent/role to be sure it's Investor -> Founder (the method does this logic already)
    // We already derived fromUser, toUser.
    if (isInvestorSender && toUser.email) {
       const fName = toUser.first_name || 'Founder';
       const invName = `${fromUser.first_name || ''} ${fromUser.last_name || ''}`.trim() || 'An Investor';
       // We can inject MailerService here. Assume it's available or need to inject.
       
       // CHECK INJECTION: ConnectionsService needs MailerService.
      await this.mailer.sendInvestorConnectionRequest(toUser.email, fName, invName, message, intent);
    }
    
    return saved;
  }

  async getIncomingRequests(userId: string) {
    console.log(`[ConnectionsService] Fetching pending requests for to_user_id: ${userId}`);
    const requests = await this.requestRepo.find({
      where: { to_user_id: userId, status: ConnectionRequestStatus.PENDING },
      relations: ['fromUser', 'deal', 'deal.startup'],
      order: { created_at: 'DESC' },
    });
    console.log(`[ConnectionsService] Found ${requests.length} requests for user ${userId}`);
    if (requests.length > 0) {
      console.log(`[ConnectionsService] First request ID: ${requests[0].id}, from: ${requests[0].from_user_id}`);
    }
    return requests;
  }

  async getSentRequests(userId: string) {
    console.log(`[ConnectionsService] Fetching sent requests from from_user_id: ${userId}`);
    return this.requestRepo.find({
      where: { from_user_id: userId, status: ConnectionRequestStatus.PENDING },
      relations: ['toUser', 'deal', 'deal.startup'],
      order: { created_at: 'DESC' },
    });
  }

  async getMyConnections(userId: string) {
    console.log(`[ConnectionsService] Fetching active connections for user: ${userId}`);
    
    // Use QueryBuilder to get connections with unread count and last message timestamp
    const query = this.connectionRepo
      .createQueryBuilder('c')
      .select('c')
      .addSelect('c.is_team_connection')
      .leftJoinAndSelect('c.founder', 'founder')
      .leftJoinAndSelect('c.investor', 'investor')
      .leftJoinAndSelect('c.deal', 'deal')
      .leftJoinAndSelect('deal.startup', 'startup')
      .where('c.founder_id = :userId OR c.investor_id = :userId', { userId })
      .addSelect((subQuery) => {
        return subQuery
          .select('COUNT(m.id)', 'unread_count')
          .from(Message, 'm')
          .where('m.connection_id = c.id')
          .andWhere('m.sender_id != :userId', { userId })
          .andWhere('m.is_read = false');
      }, 'unread_count')
      .addSelect((subQuery) => {
        return subQuery
          .select('MAX(m.created_at)', 'last_message_at')
          .from(Message, 'm')
          .where('m.connection_id = c.id');
      }, 'last_message_at');

    const rawAndEntities = await query.getRawAndEntities();
    
    // Map raw unread_count and last_message_at back to entities
    return rawAndEntities.entities.map((entity, index) => {
      const raw = rawAndEntities.raw[index];
      return {
        ...entity,
        unread_count: parseInt(raw.unread_count || '0', 10),
        last_message_at: raw.last_message_at || entity.connected_at,
      };
    }).sort((a, b) => {
        // Sort by last_message_at DESC
        const timeA = new Date(a.last_message_at).getTime();
        const timeB = new Date(b.last_message_at).getTime();
        return timeB - timeA;
    });
  }

  async getHasUnreadMessages(userId: string): Promise<{ has_unread: boolean }> {
    // Returns true if the user has either:
    //  - an unread inbound message on any connection, OR
    //  - a pending incoming connection request.
    // Both subqueries short-circuit at the first matching row.
    const [unreadMsg, pendingReq] = await Promise.all([
      this.messageRepo
        .createQueryBuilder('m')
        .select('1', 'exists')
        .innerJoin('connections', 'c', 'c.id = m.connection_id')
        .where('(c.founder_id = :userId OR c.investor_id = :userId)', { userId })
        .andWhere('m.sender_id != :userId', { userId })
        .andWhere('m.is_read = false')
        .limit(1)
        .getRawOne<{ exists: unknown }>(),
      this.requestRepo
        .createQueryBuilder('r')
        .select('1', 'exists')
        .where('r.to_user_id = :userId', { userId })
        .andWhere('r.status = :status', { status: ConnectionRequestStatus.PENDING })
        .limit(1)
        .getRawOne<{ exists: unknown }>(),
    ]);

    return { has_unread: !!unreadMsg?.exists || !!pendingReq?.exists };
  }

  async acceptRequest(requestId: string, userId: string) {
    const req = await this.requestRepo.findOne({
      where: { id: requestId, to_user_id: userId },
      relations: ['fromUser', 'deal', 'toUser'],
    });
    if (!req) throw new NotFoundException('Request not found');
    if (req.status !== ConnectionRequestStatus.PENDING) {
      throw new BadRequestException('Request already handled');
    }

    req.status = ConnectionRequestStatus.ACCEPTED;
    await this.requestRepo.save(req);

    // Create Connection
    const isInvestorSender = req.fromUser.roles.includes(UserRole.INVESTOR);
    
    // Logic: If Sender is Investor, then Receiver (userId) is Founder.
    // Connection: Founder=userId, Investor=fromUser.
    
    let founderId = userId;
    let investorId = req.from_user_id;

    if (!isInvestorSender) {
        // If Founder sent it (future feature), then swap.
        founderId = req.from_user_id;
        investorId = userId;
    }

    const conn = this.connectionRepo.create({
      founder_id: founderId,
      investor_id: investorId,
      deal_id: req.deal_id,
    });

    const savedConn = await this.connectionRepo.save(conn);

    // Email: notify investor that founder accepted their request
    if (isInvestorSender && req.fromUser.email) {
      const investorFirstName = req.fromUser.first_name || 'Investor';
      const founderFullName =
        `${req.toUser.first_name || ''} ${req.toUser.last_name || ''}`.trim() || 'The founder';
      await this.mailer.sendConnectionAccepted(
        req.fromUser.email,
        investorFirstName,
        founderFullName,
      );
    }

    return savedConn;
  }

  async declineRequest(requestId: string, userId: string) {
    const req = await this.requestRepo.findOne({ where: { id: requestId, to_user_id: userId } });
    if (!req) throw new NotFoundException('Request not found');
    
    req.status = ConnectionRequestStatus.DECLINED;
    return this.requestRepo.save(req);
  }
  
  /**
   * Automatically creates bi-directional connections between all founders/co-founders 
   * associated with a specific deal.
   */
  async syncTeamConnections(dealId: string) {
    const deal = await this.dealRepo.findOne({
      where: { id: dealId },
      relations: ['startup', 'startup.founder_user'],
    });
    if (!deal) return;

    // Collect all verified founders
    const founders = await this.referrerRepo.find({
      where: { deal_id: dealId },
    });

    const userIds = new Set<string>();
    if (deal.startup?.founder_user_id) userIds.add(deal.startup.founder_user_id);
    founders.forEach(f => {
      if (f.founder_user_id) userIds.add(f.founder_user_id);
    });

    const uniqueIds = Array.from(userIds);
    if (uniqueIds.length < 2) return;

    // Create bi-directional connections for all pairs
    const pairs: [string, string][] = [];
    for (let i = 0; i < uniqueIds.length; i++) {
      for (let j = i + 1; j < uniqueIds.length; j++) {
        pairs.push([uniqueIds[i], uniqueIds[j]]);
      }
    }

    for (const [id1, id2] of pairs) {
      // Check if connection exists (team or regular)
      const existing = await this.connectionRepo.findOne({
        where: [
          { founder_id: id1, investor_id: id2, deal_id: dealId },
          { founder_id: id2, investor_id: id1, deal_id: dealId },
        ],
      });

      if (!existing) {
        console.log(`[ConnectionsService] Auto-connecting co-founders ${id1} and ${id2} for deal ${dealId}`);
        const conn = this.connectionRepo.create({
          founder_id: id1,
          investor_id: id2,
          deal_id: dealId,
          is_team_connection: true,
        });
        await this.connectionRepo.save(conn);
      }
    }
  }
}
