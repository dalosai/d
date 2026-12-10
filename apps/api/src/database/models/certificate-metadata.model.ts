import { Column, CreatedAt, DataType, Model, Table, UpdatedAt } from 'sequelize-typescript';
import type { CertStore } from '@cryptoarm/contracts';

@Table({ tableName: 'certificate_metadata', underscored: true })
export class CertificateMetadata extends Model {
  @Column({
    type: DataType.UUID,
    primaryKey: true,
    defaultValue: DataType.UUIDV4,
  })
  declare id: string;

  @Column({ type: DataType.STRING, allowNull: false })
  declare store: CertStore;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare subject: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare issuer: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare serial: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare thumbprintSha1: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare thumbprintSha256: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare signatureAlgorithmOid: string;

  @Column({ type: DataType.DATE, allowNull: false })
  declare notBefore: Date;

  @Column({ type: DataType.DATE, allowNull: false })
  declare notAfter: Date;

  @Column({ type: DataType.JSONB, allowNull: false, defaultValue: [] })
  declare keyUsage: string[];

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare hasPrivateKey: boolean;

  @Column({ type: DataType.DATE, allowNull: true })
  declare revokedAt: Date | null;

  @CreatedAt
  declare createdAt: Date;

  @UpdatedAt
  declare updatedAt: Date;
}
