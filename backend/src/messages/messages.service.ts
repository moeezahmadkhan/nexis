import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Message } from './entities/message.entity';
import { Connection } from '../connections/entities/connection.entity';
import { User } from '../user/entities/user.entity';

@Injectable()
export class MessagesService {
  constructor(
    @InjectRepository(Message)
    private readonly messageRepo: Repository<Message>,
    @InjectRepository(Connection)
    private readonly connectionRepo: Repository<Connection>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
  ) {}

  async sendMessage(senderId: string, payload: { connectionId: string; content: string }) {
    const { connectionId, content } = payload;
    
    // Verify connection exists and user is part of it
    const conn = await this.connectionRepo.findOne({
      where: { id: connectionId },
    });
    
    if (!conn) throw new NotFoundException('Connection not found');
    
    if (conn.founder_id !== senderId && conn.investor_id !== senderId) {
      throw new ForbiddenException('You are not part of this connection');
    }

    const msg = this.messageRepo.create({
      connection_id: connectionId,
      sender_id: senderId,
      content,
    });

    return this.messageRepo.save(msg);
  }

  async getMessages(connectionId: string, userId: string, limit: number = 50, offset: number = 0) {
    // Verify participation
    const conn = await this.connectionRepo.findOne({ where: { id: connectionId } });
    if (!conn) throw new NotFoundException('Connection not found');
    
    if (conn.founder_id !== userId && conn.investor_id !== userId) {
      throw new ForbiddenException('Access denied');
    }

    return this.messageRepo.find({
      where: { connection_id: connectionId },
      order: { created_at: 'ASC' }, // Chat history usually ASC (oldest first)
      take: limit,
      skip: offset,
      relations: ['sender'],
    });
  }

  async markAsRead(connectionId: string, userId: string) {
    // Mark messages as read where sender != userId
    // Ensure user is part of connection first
    const conn = await this.connectionRepo.findOne({ where: { id: connectionId } });
    if (!conn) throw new NotFoundException('Connection not found');
    if (conn.founder_id !== userId && conn.investor_id !== userId) {
      throw new ForbiddenException('Access denied');
    }

    // Update is_read = true for messages NOT sent by current user
    await this.messageRepo
      .createQueryBuilder()
      .update(Message)
      .set({ is_read: true })
      .where('connection_id = :connectionId', { connectionId })
      .andWhere('sender_id != :userId', { userId })
      .execute();
      
    return { status: 'marked_read' };
  }
}
