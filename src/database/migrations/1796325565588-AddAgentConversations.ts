import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAgentConversations1796325565588 implements MigrationInterface {
  name = 'AddAgentConversations1796325565588';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "agent_conversations" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_a_id" uuid NOT NULL, "user_b_id" uuid NOT NULL, "stage" character varying(16) NOT NULL, "proposed_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "started_at" TIMESTAMP WITH TIME ZONE, "intro_at" TIMESTAMP WITH TIME ZONE, "closed_at" TIMESTAMP WITH TIME ZONE, "match_id" uuid, "next_speaker" character varying(1) NOT NULL DEFAULT 'a', "message_count" smallint NOT NULL DEFAULT '0', "claimed_at" TIMESTAMP WITH TIME ZONE, "failures" smallint NOT NULL DEFAULT '0', "last_error" character varying(500), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "agent_conversations_pair_ordered" CHECK ("user_a_id" < "user_b_id"), CONSTRAINT "PK_2680ac7af80219a718cf98a1d21" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "agent_conversations_stage" ON "agent_conversations"  ("stage") `,
    );
    await queryRunner.query(
      `CREATE INDEX "agent_conversations_user_b" ON "agent_conversations"  ("user_b_id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "agent_conversations_pair" ON "agent_conversations"  ("user_a_id", "user_b_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "agent_conversation_sides" ("conversation_id" uuid NOT NULL, "user_id" uuid NOT NULL, "side" character varying(1) NOT NULL, "go_ahead_at" TIMESTAMP WITH TIME ZONE, "intro_requested_at" TIMESTAMP WITH TIME ZONE, "ended_at" TIMESTAMP WITH TIME ZONE, "ended_reason" character varying(16), "summary" character varying(160), "why_it_could_work" character varying(160) array NOT NULL DEFAULT '{}', "still_checking" character varying(160) array NOT NULL DEFAULT '{}', "shared" character varying(80) array NOT NULL DEFAULT '{}', "verdict" character varying(8), CONSTRAINT "PK_39390fad6d1599920372d1c9e9a" PRIMARY KEY ("conversation_id", "user_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "agent_conversation_sides_user" ON "agent_conversation_sides"  ("user_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "agent_messages" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "conversation_id" uuid NOT NULL, "side" character varying(1) NOT NULL, "text" character varying(600) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_8c7cdeda30e81dba421925df4fe" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "agent_messages_conversation" ON "agent_messages"  ("conversation_id", "created_at") `,
    );
    await queryRunner.query(
      `ALTER TABLE "notifications" ADD "agent_conversation_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "dating_settings" ADD "agent_paused" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "dating_settings" ADD "agent_proposed_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_conversations" ADD CONSTRAINT "FK_902e3c9db59f33c4be884e7f787" FOREIGN KEY ("user_a_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_conversations" ADD CONSTRAINT "FK_5c4afd954962edce0ad6afba99f" FOREIGN KEY ("user_b_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_conversations" ADD CONSTRAINT "FK_85354796624b2e49742ab4f7cdd" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_conversation_sides" ADD CONSTRAINT "FK_aa49306cdf81dae5a949bc9a46c" FOREIGN KEY ("conversation_id") REFERENCES "agent_conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_conversation_sides" ADD CONSTRAINT "FK_53bd1e04317eb1a437069b98714" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_messages" ADD CONSTRAINT "FK_274a545386dee5384a4174adfd1" FOREIGN KEY ("conversation_id") REFERENCES "agent_conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "notifications" ADD CONSTRAINT "FK_6c7b799e36d14e1344c26bb963e" FOREIGN KEY ("agent_conversation_id") REFERENCES "agent_conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "notifications" DROP CONSTRAINT "FK_6c7b799e36d14e1344c26bb963e"`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_messages" DROP CONSTRAINT "FK_274a545386dee5384a4174adfd1"`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_conversation_sides" DROP CONSTRAINT "FK_53bd1e04317eb1a437069b98714"`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_conversation_sides" DROP CONSTRAINT "FK_aa49306cdf81dae5a949bc9a46c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_conversations" DROP CONSTRAINT "FK_85354796624b2e49742ab4f7cdd"`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_conversations" DROP CONSTRAINT "FK_5c4afd954962edce0ad6afba99f"`,
    );
    await queryRunner.query(
      `ALTER TABLE "agent_conversations" DROP CONSTRAINT "FK_902e3c9db59f33c4be884e7f787"`,
    );
    await queryRunner.query(
      `ALTER TABLE "dating_settings" DROP COLUMN "agent_proposed_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "dating_settings" DROP COLUMN "agent_paused"`,
    );
    await queryRunner.query(
      `ALTER TABLE "notifications" DROP COLUMN "agent_conversation_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."agent_messages_conversation"`,
    );
    await queryRunner.query(`DROP TABLE "agent_messages"`);
    await queryRunner.query(
      `DROP INDEX "public"."agent_conversation_sides_user"`,
    );
    await queryRunner.query(`DROP TABLE "agent_conversation_sides"`);
    await queryRunner.query(`DROP INDEX "public"."agent_conversations_pair"`);
    await queryRunner.query(`DROP INDEX "public"."agent_conversations_user_b"`);
    await queryRunner.query(`DROP INDEX "public"."agent_conversations_stage"`);
    await queryRunner.query(`DROP TABLE "agent_conversations"`);
  }
}
