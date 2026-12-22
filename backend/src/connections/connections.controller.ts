import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { ConnectionsService } from './connections.service';
import { JwtAuthGuard } from '../auth/gaurds/jwt-auth.gaurd';
import { ConnectionIntent } from './connection.enums';
import { verifyEmailConnectionToken } from './email-connection-token.util';

@Controller('connections')
@UseGuards(JwtAuthGuard)
export class ConnectionsController {
  constructor(private readonly connectionsService: ConnectionsService) {}

  @Post('request')
  async createRequest(
    @Req() req,
    @Body() body: { dealId: string; message: string; intent: ConnectionIntent },
  ) {
    console.log(`[ConnectionsController] POST /request | userId: ${req.user.id} | dealId: ${body.dealId}`);
    try {
      const result = await this.connectionsService.createRequest(
        req.user.id,
        body.dealId,
        body.message,
        body.intent,
      );
      console.log(`[ConnectionsController] Request created: ${result.id}`);
      return result;
    } catch (err) {
      console.error(`[ConnectionsController] Request failed:`, err.message);
      throw err;
    }
  }

  @Post('from-email')
  async createFromEmail(@Req() req, @Body() body: { token: string }) {
    const { token } = body || {};
    if (!token) {
      throw new ForbiddenException('Missing token');
    }

    const payload = verifyEmailConnectionToken(token);

    if (payload.founderUserId !== req.user.id) {
      throw new ForbiddenException('Token does not belong to this user');
    }

    const defaultMessage =
      'Hi, thanks for saving our startup. Would love to connect and answer questions.';

    return this.connectionsService.createRequest(
      payload.founderUserId,
      payload.dealId,
      defaultMessage,
      ConnectionIntent.LEARN_MORE,
      payload.investorUserId,
    );
  }

  @Get('incoming')
  async getIncoming(@Req() req) {
    console.log(`[ConnectionsController] GET /incoming | userId: ${req.user.id}`);
    const results = await this.connectionsService.getIncomingRequests(req.user.id);
    console.log(`[ConnectionsController] Found ${results.length} incoming requests for user ${req.user.id}`);
    return results;
  }

  @Get('sent')
  async getSent(@Req() req) {
    console.log(`[ConnectionsController] GET /sent | userId: ${req.user.id}`);
    return this.connectionsService.getSentRequests(req.user.id);
  }

  @Get('unread')
  async getUnread(@Req() req) {
    return this.connectionsService.getHasUnreadMessages(req.user.id);
  }

  @Get('active')
  async getActive(@Req() req) {
    console.log(`[ConnectionsController] GET /active | userId: ${req.user.id}`);
    return this.connectionsService.getMyConnections(req.user.id);
  }

  @Post(':id/accept')
  async acceptRequest(@Req() req, @Param('id') id: string) {
    return this.connectionsService.acceptRequest(id, req.user.id);
  }

  @Post(':id/decline')
  async declineRequest(@Req() req, @Param('id') id: string) {
    return this.connectionsService.declineRequest(id, req.user.id);
  }
}
