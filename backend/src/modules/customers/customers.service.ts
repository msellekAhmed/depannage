import { Injectable } from '@nestjs/common';
import { Errors } from '../../common/http/errors';
import { PrismaService } from '../../common/prisma/prisma.service';
import { UpdateMeDto, VehicleDto } from './customers.dto';

@Injectable()
export class CustomersService {
  constructor(private prisma: PrismaService) {}

  async me(userId: string) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { customerProfile: true } });
    return { id: u.id, firstName: u.firstName, lastName: u.lastName, email: u.email, phone: u.phone, isGuest: u.isGuest, phoneVerified: !!u.phoneVerifiedAt, emailVerified: !!u.emailVerifiedAt, verified: !!(u.phoneVerifiedAt || u.emailVerifiedAt), profile: u.customerProfile };
  }

  async update(userId: string, dto: UpdateMeDto) {
    if (dto.email) {
      const taken = await this.prisma.user.findFirst({ where: { email: dto.email.toLowerCase(), NOT: { id: userId } } });
      if (taken) throw Errors.conflict('EMAIL_TAKEN', 'E-mail déjà utilisé');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        firstName: dto.firstName, lastName: dto.lastName, email: dto.email?.toLowerCase(),
        customerProfile: { upsert: { create: { homeAddress: dto.homeAddress, homeLat: dto.homeLat, homeLng: dto.homeLng }, update: { homeAddress: dto.homeAddress, homeLat: dto.homeLat, homeLng: dto.homeLng } } },
      },
    });
    return this.me(userId);
  }

  vehicles(userId: string) {
    return this.prisma.vehicle.findMany({ where: { ownerId: userId, deletedAt: null }, orderBy: { createdAt: 'desc' } });
  }

  addVehicle(userId: string, dto: VehicleDto) {
    return this.prisma.vehicle.create({ data: { ...dto, plate: dto.plate?.toUpperCase().replace(/\s/g, ''), ownerId: userId } });
  }

  async updateVehicle(userId: string, id: string, dto: VehicleDto) {
    await this.owned(userId, id);
    return this.prisma.vehicle.update({ where: { id }, data: { ...dto, plate: dto.plate?.toUpperCase().replace(/\s/g, '') } });
  }

  async removeVehicle(userId: string, id: string) {
    await this.owned(userId, id);
    // Suppression logique : le véhicule reste lié aux interventions historiques
    await this.prisma.vehicle.update({ where: { id }, data: { deletedAt: new Date() } });
    return { ok: true };
  }

  private async owned(userId: string, id: string) {
    const v = await this.prisma.vehicle.findFirst({ where: { id, ownerId: userId, deletedAt: null } });
    if (!v) throw Errors.notFound('Véhicule');
    return v;
  }
}
