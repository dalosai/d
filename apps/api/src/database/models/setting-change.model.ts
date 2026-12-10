import { Column, DataType, Model, Table } from 'sequelize-typescript';

@Table({ tableName: 'setting_changes', underscored: true, createdAt: false, updatedAt: false })
export class SettingChange extends Model {
  @Column({
    type: DataType.UUID,
    primaryKey: true,
    defaultValue: DataType.UUIDV4,
  })
  declare id: string;

  @Column({ type: DataType.DATE, allowNull: false })
  declare changedAt: Date;

  @Column({ type: DataType.UUID, allowNull: true })
  declare actorUserId: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare actorEmail: string | null;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare settingKey: string;

  @Column({ type: DataType.BOOLEAN, allowNull: false })
  declare secret: boolean;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare value: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare valueHash: string | null;
}
