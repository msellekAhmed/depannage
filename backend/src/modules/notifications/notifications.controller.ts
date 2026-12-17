import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsArray, IsOptional, IsUUID } from 'class-validator';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/auth/decorators';
import { NotificationsService } from './notifications.service';

class MarkReadDto {
  @IsOptional() @IsArray() @IsUUID('4', { each: true }) ids?: string[];
}

@ApiTags('Notifications') @ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private svc: NotificationsService) {}
  @Get() list(@CurrentUser() u: AuthUser) {
    return this.svc.list(u.id);
  }
  @Post('read') @HttpCode(200) read(@CurrentUser() u: AuthUser, @Body() dto: MarkReadDto) {
    return this.svc.markRead(u.id, dto.ids);
  }
}
