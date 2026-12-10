import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { AuditRecorderModule } from '../audit/audit-recorder.module';
import { AuthModule } from '../auth/auth.module';
import { CertificateMetadata } from '../database/models/certificate-metadata.model';
import { ServerManagementModule } from '../server-management/server-management.module';
import { CertificatesController } from './certificates.controller';
import { CertificatesService } from './certificates.service';

@Module({
  imports: [
    AuthModule,
    AuditRecorderModule,
    ServerManagementModule,
    SequelizeModule.forFeature([CertificateMetadata]),
  ],
  controllers: [CertificatesController],
  providers: [CertificatesService],
  exports: [CertificatesService],
})
export class CertificatesModule {}
