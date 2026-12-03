import type {MigrationInterface,QueryRunner} from 'typeorm';

export class JellyfinHostingCleanup1795392000003 implements MigrationInterface {
 name='JellyfinHostingCleanup1795392000003';

 async up(runner:QueryRunner){
  await runner.query('ALTER TABLE easyopen_jellyfin_hosting ADD COLUMN IF NOT EXISTS cleanup_completed_at timestamptz');
 }

 async down(){throw new Error('Automatic destructive rollback is disabled. Roll back application images while retaining data.');}
}
