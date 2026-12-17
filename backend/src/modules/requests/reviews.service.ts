import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../../common/auth/auth-user';
import { Errors } from '../../common/http/errors';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SettingsService } from '../../common/settings/settings.service';

/** Évaluation 1→5 sur 4 critères, une seule par intervention réalisée (CLI-010, T19). */
@Injectable()
export class ReviewsService {
  constructor(private prisma: PrismaService, private settings: SettingsService) {}

  async create(u: AuthUser, requestId: string, dto: { punctuality: number; professionalism: number; quality: number; communication: number; comment?: string }) {
    const r = await this.prisma.serviceRequest.findUnique({ where: { id: requestId }, include: { intervention: true } });
    if (!r || r.customerId !== u.id) throw Errors.notFound('Demande');
    if (!['COMPLETED', 'PAYMENT_PENDING', 'PAID'].includes(r.status) || !r.intervention?.completedAt || !r.assignedProviderId) {
      throw Errors.invalid('NOT_REVIEWABLE', 'Seule une intervention réalisée peut être évaluée');
    }
    const windowDays = await this.settings.get('reviews.windowDays');
    if (Date.now() - r.intervention.completedAt.getTime() > windowDays * 86_400_000) throw Errors.invalid('REVIEW_WINDOW_CLOSED', 'Délai d’évaluation dépassé');
    const overall = Math.round(((dto.punctuality + dto.professionalism + dto.quality + dto.communication) / 4) * 100) / 100;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const review = await tx.review.create({ data: { requestId, customerId: u.id, providerId: r.assignedProviderId!, ...dto, overall } });
        // Moyenne incrémentale atomique (pas de lecture-modification-écriture concurrente)
        await tx.$executeRaw`UPDATE provider_profiles SET "ratingAvg" = ("ratingAvg" * "ratingCount" + ${overall}) / ("ratingCount" + 1), "ratingCount" = "ratingCount" + 1 WHERE id = ${r.assignedProviderId}::uuid`;
        return review;
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw Errors.conflict('ALREADY_REVIEWED', 'Cette intervention a déjà été évaluée');
      throw e;
    }
  }
}
