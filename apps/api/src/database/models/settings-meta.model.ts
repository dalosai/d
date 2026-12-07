import { Column, DataType, Model, Table } from 'sequelize-typescript';

@Table({ tableName: 'settings_meta', timestamps: false })
export class SettingsMeta extends Model {
  @Column({ type: DataType.SMALLINT, primaryKey: true })
  declare id: number;

  @Column({ type: DataType.BIGINT, allowNull: false, defaultValue: 0 })
  declare revision: string;
}
