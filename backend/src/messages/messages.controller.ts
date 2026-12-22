import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/gaurds/jwt-auth.gaurd';
import { MessagesService } from './messages.service';

@Controller('messages')
@UseGuards(JwtAuthGuard)
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Post()
  async sendMessage(@Req() req, @Body() body: { connectionId: string; content: string }) {
    console.log(`[MessagesController] SEND | userId: ${req.user.id} | connId: ${body.connectionId}`);
    return this.messagesService.sendMessage(req.user.id, body);
  }

  @Get(':connectionId')
  async getHistory(
    @Req() req,
    @Param('connectionId') connectionId: string,
    @Query('limit') limit = '50',
    @Query('offset') offset = '0',
  ) {
    console.log(`[MessagesController] GET HISTORY | userId: ${req.user.id} | connId: ${connectionId}`);
    return this.messagesService.getMessages(connectionId, req.user.id, +limit, +offset);
  }

  @Post(':connectionId/read')
  async markRead(@Req() req, @Param('connectionId') connectionId: string) {
    return this.messagesService.markAsRead(connectionId, req.user.id);
  }
}
