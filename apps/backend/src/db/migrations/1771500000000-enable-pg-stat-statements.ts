import { MigrationInterface, QueryRunner } from 'typeorm';

export class EnablePgStatStatements1771500000000 implements MigrationInterface {
  name = 'EnablePgStatStatements1771500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      BEGIN
        CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
      EXCEPTION
        WHEN insufficient_privilege THEN
          RAISE NOTICE 'Skipping pg_stat_statements extension creation due to insufficient privilege.';
        WHEN object_not_in_prerequisite_state THEN
          RAISE NOTICE 'Skipping pg_stat_statements extension creation because shared_preload_libraries is missing.';
        WHEN undefined_file THEN
          RAISE NOTICE 'Skipping pg_stat_statements extension creation because extension files are unavailable.';
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      BEGIN
        DROP EXTENSION IF EXISTS pg_stat_statements;
      EXCEPTION
        WHEN insufficient_privilege THEN
          RAISE NOTICE 'Skipping pg_stat_statements extension drop due to insufficient privilege.';
      END $$;
    `);
  }
}
