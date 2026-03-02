import { MigrationInterface, QueryRunner } from "typeorm";

export class AddChannelJoinedAt1770109832429 implements MigrationInterface {
    name = 'AddChannelJoinedAt1770109832429'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" ADD "channelJoinedAt" TIMESTAMP WITH TIME ZONE`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "channelJoinedAt"`);
    }
}
