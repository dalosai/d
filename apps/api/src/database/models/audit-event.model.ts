import { Column, DataType, Model, Table } from 'sequelize-typescript';

@Table({ tableName: 'audit_events', underscored: true, updatedAt: false, createdAt: false })
export class AuditEvent extends Model {
  @Column({
    type: DataType.UUID,
    primaryKey: true,
    defaultValue: DataType.UUIDV4,
  })
  declare id: string;

  @Column({ type: DataType.DATE, allowNull: false, field: 'occurred_at' })
  declare occurredAt: Date;

  @Column({ type: DataType.UUID, allowNull: true, field: 'actor_user_id' })
  declare actorUserId: string | null;

  @Column({ type: DataType.TEXT, allowNull: true, field: 'actor_email' })
  declare actorEmail: string | null;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare action: string;

  @Column({ type: DataType.TEXT, allowNull: true, field: 'object_type' })
  declare objectType: string | null;

  @Column({ type: DataType.TEXT, allowNull: true, field: 'object_id' })
  declare objectId: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare ip: string | null;

  @Column({ type: DataType.TEXT, allowNull: true, field: 'user_agent' })
  declare userAgent: string | null;

  @Column({ type: DataType.JSONB, allowNull: false, defaultValue: {} })
  declare metadata: Record<string, unknown>;

  @Column({ type: DataType.TEXT, allowNull: true, field: 'prev_hash' })
  declare prevHash: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare hash: string | null;
}
