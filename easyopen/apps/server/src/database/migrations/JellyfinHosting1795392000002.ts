import type {MigrationInterface,QueryRunner} from 'typeorm';

export class JellyfinHosting1795392000002 implements MigrationInterface {
 name='JellyfinHosting1795392000002';

 async up(runner:QueryRunner){
  await runner.query(`CREATE TABLE IF NOT EXISTS easyopen_jellyfin_hosting (
   slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'),
   user_id uuid UNIQUE REFERENCES easyopen_users(id) ON DELETE SET NULL,
   assigned_at timestamptz NOT NULL DEFAULT now(),
   revoked_at timestamptz
  )`);
 }

 async down(){throw new Error('Automatic destructive rollback is disabled. Roll back application images while retaining data.');}
}
