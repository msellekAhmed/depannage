import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Public, Roles } from '../../common/auth/decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { MatchingService } from '../matching/matching.service';
import {
  AcceptOfferDto, AvailabilityDto, LocationDto, LiveLocationDto, ProviderVehicleDto, RegisterProviderDto, RejectOfferDto, ServiceAreaDto, SetServicesDto, UpdateProviderDto, UploadDocumentDto,
} from './providers.dto';
import { ProvidersService } from './providers.service';

@ApiTags('Professionnels')
@Controller('providers')
export class ProvidersController {
  constructor(
    private svc: ProvidersService,
    private matching: MatchingService,
    private prisma: PrismaService,
  ) {}

  @Public() @Post('register')
  @ApiOperation({ summary: 'Inscription professionnelle (indépendant ou entreprise). Authentification facultative.' })
  register(@Body() dto: RegisterProviderDto, @CurrentUser() u?: AuthUser) {
    return this.svc.register(dto, u);
  }

  @ApiBearerAuth() @Get('me') me(@CurrentUser() u: AuthUser) {
    return this.svc.me(u);
  }
  @ApiBearerAuth() @Patch('me') update(@CurrentUser() u: AuthUser, @Body() dto: UpdateProviderDto) {
    return this.svc.update(u, dto);
  }

  @ApiBearerAuth() @Post('documents') @ApiConsumes('multipart/form-data') @UseInterceptors(FileInterceptor('file'))
  upload(@CurrentUser() u: AuthUser, @Body() dto: UploadDocumentDto, @UploadedFile() file: Express.Multer.File) {
    return this.svc.uploadDocument(u, dto, file);
  }
  @ApiBearerAuth() @Get('documents') documents(@CurrentUser() u: AuthUser) {
    return this.svc.documentsStatus(u);
  }

  @ApiBearerAuth() @Put('services') services(@CurrentUser() u: AuthUser, @Body() dto: SetServicesDto) {
    return this.svc.setServices(u, dto.serviceIds);
  }
  @ApiBearerAuth() @Post('vehicles') addVehicle(@CurrentUser() u: AuthUser, @Body() dto: ProviderVehicleDto) {
    return this.svc.addVehicle(u, dto);
  }
  @ApiBearerAuth() @Put('vehicles/:id') updVehicle(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ProviderVehicleDto) {
    return this.svc.updateVehicle(u, id, dto);
  }
  @ApiBearerAuth() @Post('areas') addArea(@CurrentUser() u: AuthUser, @Body() dto: ServiceAreaDto) {
    return this.svc.addArea(u, dto);
  }
  @ApiBearerAuth() @Delete('areas/:id') rmArea(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.removeArea(u, id);
  }
  @ApiBearerAuth() @Post('submit') @HttpCode(200) @ApiOperation({ summary: 'Soumettre le dossier à validation' })
  submit(@CurrentUser() u: AuthUser) {
    return this.svc.submit(u);
  }

  @ApiBearerAuth() @Roles('PROVIDER') @Patch('availability') availability(@CurrentUser() u: AuthUser, @Body() dto: AvailabilityDto) {
    return this.svc.setAvailability(u, dto);
  }
  @ApiBearerAuth() @Roles('PROVIDER') @Post('heartbeat') @HttpCode(200) heartbeat(@CurrentUser() u: AuthUser) {
    return this.svc.heartbeat(u);
  }

  @ApiBearerAuth() @Roles('PROVIDER') @Post('location') @HttpCode(200) location(@CurrentUser() u: AuthUser, @Body() dto: LocationDto) {
    return this.svc.updateLocation(u, dto);
  }
  @ApiBearerAuth() @Roles('PROVIDER') @Patch('live-location')
  @ApiOperation({ summary: 'Recevoir les demandes autour de ma position en direct (activation, distance maximale)' })
  liveLocation(@CurrentUser() u: AuthUser, @Body() dto: LiveLocationDto) {
    return this.svc.setLiveLocation(u, dto);
  }

  @ApiBearerAuth() @Roles('PROVIDER') @Get('missions')
  @ApiOperation({ summary: 'Propositions en attente, missions en cours et historique' })
  async missions(@CurrentUser() u: AuthUser, @Query('scope') scope: 'offers' | 'active' | 'history' = 'active') {
    if (!u.providerId) return [];
    if (scope === 'offers') {
      const offers = await this.prisma.missionOffer.findMany({ where: { providerId: u.providerId, status: 'PENDING', expiresAt: { gt: new Date() } } });
      return Promise.all(offers.map((o) => this.matching.offerView(o.id)));
    }
    const statuses = scope === 'history' ? ['COMPLETED', 'CANCELLED', 'FAILED', 'DISPUTED'] : ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS'];
    return this.prisma.serviceRequest.findMany({
      where: { assignedProviderId: u.providerId, status: { in: statuses as never } },
      include: { service: true, vehicle: true, intervention: { select: { finalPriceCents: true, completedAt: true } }, quotes: { where: { status: { in: ['ACCEPTED', 'PROPOSED'] } }, orderBy: { version: 'desc' } } },
      orderBy: { createdAt: 'desc' }, take: 100,
    });
  }

  @ApiBearerAuth() @Roles('PROVIDER') @Post('missions/:offerId/accept') @HttpCode(200)
  @ApiOperation({ summary: 'Accepter une proposition en annonçant son prix (prix recommandé par défaut) — attribution atomique' })
  accept(@CurrentUser() u: AuthUser, @Param('offerId', ParseUUIDPipe) id: string, @Body() dto: AcceptOfferDto) {
    return this.matching.accept(u, id, dto.priceCents);
  }

  @ApiBearerAuth() @Roles('PROVIDER') @Post('missions/:offerId/reject') @HttpCode(200)
  reject(@CurrentUser() u: AuthUser, @Param('offerId', ParseUUIDPipe) id: string, @Body() dto: RejectOfferDto) {
    return this.matching.reject(u, id, dto.reason);
  }

  @ApiBearerAuth() @Get('earnings') earnings(@CurrentUser() u: AuthUser, @Query('from') from?: string, @Query('to') to?: string) {
    return this.svc.earnings(u, from ? new Date(from) : undefined, to ? new Date(to) : undefined);
  }
  @ApiBearerAuth() @Get('reviews') reviews(@CurrentUser() u: AuthUser) {
    return this.svc.reviews(u);
  }
}
