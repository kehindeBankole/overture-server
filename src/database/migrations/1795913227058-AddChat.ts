import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddChat1795913227058 implements MigrationInterface {
  name = 'AddChat1795913227058';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "messages" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "match_id" uuid NOT NULL, "sender_id" uuid NOT NULL, "client_message_id" uuid NOT NULL, "body" character varying(1000) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_18325f38ae6de43878487eff986" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "messages_sender_client_id" ON "messages"  ("sender_id", "client_message_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "messages_match_created" ON "messages"  ("match_id", "created_at") `,
    );
    await queryRunner.query(
      `ALTER TABLE "matches" ADD "unmatched_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(`ALTER TABLE "matches" ADD "unmatched_by" uuid`);
    await queryRunner.query(
      `ALTER TABLE "matches" ADD "user_a_read_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "matches" ADD "user_b_read_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "messages" ADD CONSTRAINT "FK_5fdaf93e2a9fbc143071e7059e0" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "messages" ADD CONSTRAINT "FK_22133395bd13b970ccd0c34ab22" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "messages" DROP CONSTRAINT "FK_22133395bd13b970ccd0c34ab22"`,
    );
    await queryRunner.query(
      `ALTER TABLE "messages" DROP CONSTRAINT "FK_5fdaf93e2a9fbc143071e7059e0"`,
    );
    await queryRunner.query(
      `ALTER TABLE "matches" DROP COLUMN "user_b_read_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "matches" DROP COLUMN "user_a_read_at"`,
    );
    await queryRunner.query(`ALTER TABLE "matches" DROP COLUMN "unmatched_by"`);
    await queryRunner.query(`ALTER TABLE "matches" DROP COLUMN "unmatched_at"`);
    await queryRunner.query(`DROP INDEX "public"."messages_match_created"`);
    await queryRunner.query(`DROP INDEX "public"."messages_sender_client_id"`);
    await queryRunner.query(`DROP TABLE "messages"`);
  }
}
