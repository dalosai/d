import { DataTypes, type QueryInterface } from 'sequelize';

export async function up({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.createTable('users', {
    id: {
      type: DataTypes.UUID,
      primaryKey: true,
      allowNull: false,
    },
    email: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
    },
    password_hash: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    role: {
      type: DataTypes.ENUM('ADMIN', 'OPERATOR'),
      allowNull: false,
      defaultValue: 'OPERATOR',
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    updated_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  });
}

export async function down({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.dropTable('users');
  await query.sequelize.query('DROP TYPE IF EXISTS "enum_users_role";');
}
