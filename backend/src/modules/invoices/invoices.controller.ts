import { Controller, Get, Param, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/auth/decorators';
import { InvoicesService } from './invoices.service';

@ApiTags('Factures') @ApiBearerAuth()
@Controller('invoices')
export class InvoicesController {
  constructor(private svc: InvoicesService) {}
  @Get() list(@CurrentUser() u: AuthUser, @Query('requestId') requestId?: string) {
    return this.svc.list(u, requestId);
  }
  @Get(':id/pdf') async pdf(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const { name, data } = await this.svc.pdf(u, id);
    res.setHeader('content-type', 'application/pdf');
    res.setHeader('content-disposition', `attachment; filename="${name}"`);
    res.send(data);
  }
}
