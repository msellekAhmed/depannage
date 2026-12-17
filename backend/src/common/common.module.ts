import { Global, Module } from '@nestjs/common';
import { AppConfig } from '../config/app-config';
import { AuditService } from './audit/audit.service';
import { CryptoService } from './crypto/crypto.service';
import { FilesService } from './files/files.service';
import { PrismaService } from './prisma/prisma.service';
import { RedisService } from './redis/redis.service';
import { SettingsService } from './settings/settings.service';

@Global()
@Module({
  providers: [AppConfig, PrismaService, RedisService, CryptoService, AuditService, SettingsService, FilesService],
  exports: [AppConfig, PrismaService, RedisService, CryptoService, AuditService, SettingsService, FilesService],
})
export class CommonModule {}
