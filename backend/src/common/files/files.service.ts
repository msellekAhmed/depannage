import { Injectable } from '@nestjs/common';
import { FilePurpose } from '@prisma/client';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import { AppConfig } from '../../config/app-config';
import { CryptoService } from '../crypto/crypto.service';
import { Errors } from '../http/errors';
import { PrismaService } from '../prisma/prisma.service';
// file-type v16 (CommonJS) : détection par signature binaire, pas par extension déclarée
// eslint-disable-next-line @typescript-eslint/no-var-requires
const FileType = require('file-type');

const ALLOWED: Record<FilePurpose, string[]> = {
  REQUEST_PHOTO: ['image/jpeg', 'image/png', 'image/webp', 'image/heic'],
  DELIVERY_PROOF: ['image/jpeg', 'image/png', 'image/webp', 'image/heic'],
  AVATAR: ['image/jpeg', 'image/png', 'image/webp'],
  PROVIDER_DOCUMENT: ['application/pdf', 'image/jpeg', 'image/png'],
  TICKET_ATTACHMENT: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
  INVOICE: ['application/pdf'],
};

/**
 * Stockage des fichiers téléversés (§24 « contrôle des fichiers téléversés ») :
 * taille max, type réel vérifié par signature, nom aléatoire, hors racine web, accès via API autorisée.
 * Implémentation disque locale ; remplaçable par S3/GCS (même interface).
 */
@Injectable()
export class FilesService {
  constructor(private cfg: AppConfig, private prisma: PrismaService) {}

  async store(ownerId: string, purpose: FilePurpose, buffer: Buffer, requestId?: string) {
    if (!buffer?.length) throw Errors.invalid('FILE_EMPTY', 'Fichier vide');
    if (buffer.length > this.cfg.maxUploadBytes) throw Errors.invalid('FILE_TOO_LARGE', 'Fichier trop volumineux');
    const detected: { mime: string; ext: string } | undefined = await FileType.fromBuffer(buffer);
    if (!detected || !ALLOWED[purpose].includes(detected.mime)) {
      throw Errors.invalid('FILE_TYPE_NOT_ALLOWED', `Type de fichier non autorisé (${detected?.mime ?? 'inconnu'})`);
    }
    const key = `${purpose.toLowerCase()}/${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${detected.ext}`;
    const full = path.join(this.cfg.storageDir, key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, buffer, { mode: 0o600 });
    return this.prisma.storedFile.create({
      data: { ownerId, purpose, storageKey: key, mimeType: detected.mime, sizeBytes: buffer.length, sha256: CryptoService.sha256(buffer), requestId },
    });
  }

  async writeRaw(key: string, buffer: Buffer) {
    const full = path.join(this.cfg.storageDir, key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, buffer, { mode: 0o600 });
  }

  async read(key: string): Promise<Buffer> {
    const full = path.resolve(this.cfg.storageDir, key);
    if (!full.startsWith(path.resolve(this.cfg.storageDir))) throw Errors.forbidden();
    return fs.readFile(full);
  }
}
