import { Column, DataType, Model, Table, UpdatedAt } from 'sequelize-typescript';

@Table({ tableName: 'setting_values', underscored: true, createdAt: false })
export class SettingValue extends Model {
  @Column({ type: DataType.TEXT, primaryKey: true })
  declare key: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare value: string;

  @UpdatedAt
  declare updatedAt: Date;
}
