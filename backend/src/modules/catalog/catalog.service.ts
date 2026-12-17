import { Injectable } from '@nestjs/common';
import { Service, Vehicle } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { DIAGNOSTIC_QUESTIONS } from '../../domain/diagnostic';
import { CATEGORY_LABELS, PRESET_MESSAGES } from './labels';

@Injectable()
export class CatalogService {
  constructor(private prisma: PrismaService) {}

  categories() {
    return Object.entries(CATEGORY_LABELS).map(([code, label]) => ({ code, label, questions: DIAGNOSTIC_QUESTIONS[code as keyof typeof DIAGNOSTIC_QUESTIONS] }));
  }

  services(includeInactive = false) {
    return this.prisma.service.findMany({ where: includeInactive ? {} : { active: true }, orderBy: { sortOrder: 'asc' } });
  }

  presetMessages() {
    return Object.entries(PRESET_MESSAGES).map(([code, text]) => ({ code, text }));
  }

  /** Empêche les prestations incompatibles avec le véhicule (CLI-002). */
  static isCompatible(service: Pick<Service, 'compatibleVehicleTypes' | 'incompatibleMotorisations' | 'active'>, vehicle: Pick<Vehicle, 'type' | 'motorisation'>) {
    if (!service.active) return false;
    if (service.compatibleVehicleTypes.length && !service.compatibleVehicleTypes.includes(vehicle.type)) return false;
    if (service.incompatibleMotorisations.includes(vehicle.motorisation)) return false;
    return true;
  }
}
