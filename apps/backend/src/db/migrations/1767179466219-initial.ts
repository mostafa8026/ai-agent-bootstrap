import { MigrationInterface, QueryRunner } from "typeorm";

export class Initial1767179466219 implements MigrationInterface {
    name = 'Initial1767179466219'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "roles" ("id" SERIAL NOT NULL, "key" character varying(64) NOT NULL, "name" character varying(120) NOT NULL, "description" character varying(255), "permissions" text array NOT NULL DEFAULT '{}', "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_a87cf0659c3ac379b339acf36a2" UNIQUE ("key"), CONSTRAINT "PK_c1433d71a4838793a49dcad46ab" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_a87cf0659c3ac379b339acf36a" ON "roles" ("key") `);
        await queryRunner.query(`CREATE TABLE "users" ("id" SERIAL NOT NULL, "telegramId" bigint NOT NULL, "username" character varying, "displayName" character varying, "firstName" character varying, "lastName" character varying, "photoUrl" character varying, "donationCurrency" character varying(10) NOT NULL DEFAULT 'toman', "userType" character varying(16) NOT NULL DEFAULT 'regular', "authUsername" character varying(120), "authPasswordHash" character varying(255), "languageCode" character varying NOT NULL DEFAULT 'fa', "rulesAcceptedAt" TIMESTAMP WITH TIME ZONE, "rulesAcceptedVersion" integer NOT NULL DEFAULT '0', "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "lastSeen" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_08a0181d52371046bf420137d11" UNIQUE ("authUsername"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_df18d17f84763558ac84192c75" ON "users" ("telegramId") `);
        await queryRunner.query(`CREATE TABLE "ticket_messages" ("id" SERIAL NOT NULL, "ticketId" integer NOT NULL, "sender" character varying(16) NOT NULL, "text" text NOT NULL, "attachmentUrl" character varying(500), "inlineButtons" jsonb, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_37beb692dedf7eccb4e519ccec1" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "tickets" ("id" SERIAL NOT NULL, "publicId" character varying(12) NOT NULL, "userId" integer NOT NULL, "state" character varying(32) NOT NULL DEFAULT 'open', "subject" character varying(255), "lastMessageAt" TIMESTAMP WITH TIME ZONE NOT NULL, "firstResponseSeconds" integer, "firstRespondedAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_343bc942ae261cf7a1377f48fd0" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_30eec36fc68e887bc3e528e42c" ON "tickets" ("publicId") `);
        await queryRunner.query(`CREATE TABLE "outbound_messages" ("id" SERIAL NOT NULL, "ticketId" integer, "ticketMessageId" integer, "userId" integer, "chatId" bigint NOT NULL, "state" character varying(16) NOT NULL DEFAULT 'init', "payload" jsonb NOT NULL, "errorReason" character varying(500), "telegramMessageId" bigint, "sentAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_0a03db3e2f04f9f33e6daa597ff" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_c94974f32fe4e6ab6a88073163" ON "outbound_messages" ("state") `);
        await queryRunner.query(`CREATE TABLE "settings" ("id" SERIAL NOT NULL, "key" character varying(100) NOT NULL, "value" jsonb, CONSTRAINT "UQ_c8639b7626fa94ba8265628f214" UNIQUE ("key"), CONSTRAINT "PK_0669fe20e252eb692bf4d344975" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "proxy_pool" ("id" SERIAL NOT NULL, "name" character varying(120) NOT NULL, "url" text NOT NULL, "active" boolean NOT NULL DEFAULT true, "successCount" integer NOT NULL DEFAULT '0', "failureCount" integer NOT NULL DEFAULT '0', "lastFailureReason" character varying(200), "lastSuccessAt" TIMESTAMP WITH TIME ZONE, "lastFailureAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_2951a35f07e56c5ce67a710abd5" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "donation_options" ("id" SERIAL NOT NULL, "title" jsonb NOT NULL DEFAULT '{}', "amountToman" numeric(14,2) NOT NULL DEFAULT '0', "amountUsd" numeric(14,2) NOT NULL DEFAULT '0', "sortOrder" integer NOT NULL DEFAULT '0', "active" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_df2c26597a74176c57fa37d1302" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "donation_transactions" ("id" SERIAL NOT NULL, "userId" integer NOT NULL, "optionId" integer, "kind" character varying(24) NOT NULL DEFAULT 'donation', "currency" character varying(10) NOT NULL, "amount" numeric(14,2) NOT NULL, "provider" character varying(20) NOT NULL, "status" character varying(20) NOT NULL DEFAULT 'pending', "reference" character varying(255), "gatewayUrl" character varying(500), "metadata" jsonb, "completedAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_dcd17eb27466230b7f25c1065b2" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_7a23745b8e075aea720800d27c" ON "donation_transactions" ("reference") `);
        await queryRunner.query(`CREATE TABLE "user_roles" ("userId" integer NOT NULL, "roleId" integer NOT NULL, CONSTRAINT "PK_88481b0c4ed9ada47e9fdd67475" PRIMARY KEY ("userId", "roleId"))`);
        await queryRunner.query(`CREATE INDEX "IDX_472b25323af01488f1f66a06b6" ON "user_roles" ("userId") `);
        await queryRunner.query(`CREATE INDEX "IDX_86033897c009fcca8b6505d6be" ON "user_roles" ("roleId") `);
        await queryRunner.query(`ALTER TABLE "ticket_messages" ADD CONSTRAINT "FK_b01e2a35417efbe04c10828266f" FOREIGN KEY ("ticketId") REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "tickets" ADD CONSTRAINT "FK_4bb45e096f521845765f657f5c8" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "outbound_messages" ADD CONSTRAINT "FK_cc835e6b5a7a1903e33a116ddb2" FOREIGN KEY ("ticketId") REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "outbound_messages" ADD CONSTRAINT "FK_9d076a4f993bdddbe07abd5f38b" FOREIGN KEY ("ticketMessageId") REFERENCES "ticket_messages"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "outbound_messages" ADD CONSTRAINT "FK_22c7d170cf4b049fb5425790c22" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "donation_transactions" ADD CONSTRAINT "FK_13d087877b214acde50d545d7bd" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "donation_transactions" ADD CONSTRAINT "FK_e70b9bb37163614f21e6e4dd817" FOREIGN KEY ("optionId") REFERENCES "donation_options"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "user_roles" ADD CONSTRAINT "FK_472b25323af01488f1f66a06b67" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE`);
        await queryRunner.query(`ALTER TABLE "user_roles" ADD CONSTRAINT "FK_86033897c009fcca8b6505d6be2" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "user_roles" DROP CONSTRAINT "FK_86033897c009fcca8b6505d6be2"`);
        await queryRunner.query(`ALTER TABLE "user_roles" DROP CONSTRAINT "FK_472b25323af01488f1f66a06b67"`);
        await queryRunner.query(`ALTER TABLE "donation_transactions" DROP CONSTRAINT "FK_e70b9bb37163614f21e6e4dd817"`);
        await queryRunner.query(`ALTER TABLE "donation_transactions" DROP CONSTRAINT "FK_13d087877b214acde50d545d7bd"`);
        await queryRunner.query(`ALTER TABLE "outbound_messages" DROP CONSTRAINT "FK_22c7d170cf4b049fb5425790c22"`);
        await queryRunner.query(`ALTER TABLE "outbound_messages" DROP CONSTRAINT "FK_9d076a4f993bdddbe07abd5f38b"`);
        await queryRunner.query(`ALTER TABLE "outbound_messages" DROP CONSTRAINT "FK_cc835e6b5a7a1903e33a116ddb2"`);
        await queryRunner.query(`ALTER TABLE "tickets" DROP CONSTRAINT "FK_4bb45e096f521845765f657f5c8"`);
        await queryRunner.query(`ALTER TABLE "ticket_messages" DROP CONSTRAINT "FK_b01e2a35417efbe04c10828266f"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_86033897c009fcca8b6505d6be"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_472b25323af01488f1f66a06b6"`);
        await queryRunner.query(`DROP TABLE "user_roles"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_7a23745b8e075aea720800d27c"`);
        await queryRunner.query(`DROP TABLE "donation_transactions"`);
        await queryRunner.query(`DROP TABLE "donation_options"`);
        await queryRunner.query(`DROP TABLE "proxy_pool"`);
        await queryRunner.query(`DROP TABLE "settings"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_c94974f32fe4e6ab6a88073163"`);
        await queryRunner.query(`DROP TABLE "outbound_messages"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_30eec36fc68e887bc3e528e42c"`);
        await queryRunner.query(`DROP TABLE "tickets"`);
        await queryRunner.query(`DROP TABLE "ticket_messages"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_df18d17f84763558ac84192c75"`);
        await queryRunner.query(`DROP TABLE "users"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_a87cf0659c3ac379b339acf36a"`);
        await queryRunner.query(`DROP TABLE "roles"`);
    }
}
