import { Injectable } from '@nestjs/common';
import { Country } from '@prisma/client';
import { Errors } from '../../common/http/errors';
import { PrismaService } from '../../common/prisma/prisma.service';

export const DEFAULT_COUNTRY = 'FR';

/** Pays où le service est proposé : indicatif, devise, facteur de prix, réglementation (administrables). */
@Injectable()
export class CountriesService {
  private cache: { at: number; rows: Country[] } | null = null;
  constructor(private prisma: PrismaService) {}

  async all(): Promise<Country[]> {
    if (!this.cache || Date.now() - this.cache.at > 30_000) {
      this.cache = { at: Date.now(), rows: await this.prisma.country.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }) };
    }
    return this.cache.rows;
  }

  invalidate() {
    this.cache = null;
  }

  async active() {
    return (await this.all()).filter((c) => c.active);
  }

  /** Pays actif (FR par défaut) ; erreur explicite si le pays n'est pas (encore) proposé. */
  async require(code?: string | null): Promise<Country> {
    const c = (await this.all()).find((x) => x.code === (code ?? DEFAULT_COUNTRY).toUpperCase());
    if (!c || !c.active) throw Errors.invalid('COUNTRY_NOT_SUPPORTED', 'Ce pays n’est pas encore couvert par le service');
    return c;
  }

  async find(code?: string | null): Promise<Country | null> {
    return (await this.all()).find((x) => x.code === (code ?? DEFAULT_COUNTRY).toUpperCase()) ?? null;
  }
}
