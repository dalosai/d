import { Column, CreatedAt, DataType, Model, Table, UpdatedAt } from 'sequelize-typescript';
import type { Role } from '@cryptoarm/contracts';

@Table({ tableName: 'users', underscored: true })
export class User extends Model {
  @Column({
    type: DataType.UUID,
    primaryKey: true,
    defaultValue: DataType.UUIDV4,
  })
  declare id: string;

  @Column({ type: DataType.STRING, allowNull: false, unique: true })
  declare email: string;

  @Column({ type: DataType.STRING, allowNull: true })
  declare passwordHash: string | null;

  @Column({ type: DataType.TEXT, allowNull: true, unique: true })
  declare externalSubject: string | null;

  @Column({
    type: DataType.ENUM('ADMIN', 'OPERATOR'),
    allowNull: false,
    defaultValue: 'OPERATOR',
  })
  declare role: Role;

  @Column({ type: DataType.DATE, allowNull: true })
  declare disabledAt: Date | null;

  @CreatedAt
  declare createdAt: Date;

  @UpdatedAt
  declare updatedAt: Date;
}
