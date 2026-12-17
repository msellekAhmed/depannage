import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TicketStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEnum, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { paged, PageQuery } from '../../common/http/pagination';
import { SupportService } from './support.service';

class OpenTicketDto {
  @IsOptional() @IsUUID() requestId?: string;
  @IsString() @Length(2, 120) reason: string;
  @IsString() @Length(5, 4000) description: string;
  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsUUID('4', { each: true }) attachments?: string[];
}
class ReplyDto {
  @IsString() @Length(1, 4000) body: string;
  @IsOptional() @IsBoolean() internal?: boolean;
}
class UpdateTicketDto {
  @IsOptional() @IsEnum(TicketStatus) status?: TicketStatus;
  @IsOptional() @IsUUID() assigneeId?: string;
  @IsOptional() @IsString() @MaxLength(4000) decision?: string;
}
class TicketQuery extends PageQuery {
  @IsOptional() @IsEnum(TicketStatus) status?: TicketStatus;
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() incident?: boolean;
}

@ApiTags('Support') @ApiBearerAuth()
@Controller()
export class SupportController {
  constructor(private svc: SupportService) {}

  @Post('support/tickets') open(@CurrentUser() u: AuthUser, @Body() dto: OpenTicketDto) {
    return this.svc.open(u, dto);
  }
  @Get('support/tickets') mine(@CurrentUser() u: AuthUser) {
    return this.svc.mine(u);
  }
  @Get('support/tickets/:id') get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.get(u, id);
  }
  @Post('support/tickets/:id/replies') reply(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReplyDto) {
    return this.svc.reply(u, id, dto);
  }

  @Roles('ADMIN', 'SUPPORT') @Get('admin/tickets') async list(@Query() q: TicketQuery) {
    const [items, total] = await this.svc.list({ status: q.status, incident: q.incident, skip: q.skip, take: q.pageSize });
    return paged(items, total, q);
  }
  @Roles('ADMIN', 'SUPPORT') @Patch('admin/tickets/:id') update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTicketDto) {
    return this.svc.update(u, id, dto);
  }
}
