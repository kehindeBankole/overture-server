import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAgentConsentCheck1795799445876 implements MigrationInterface {
  name = 'AddAgentConsentCheck1795799445876';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "dating_settings" ADD CONSTRAINT "agent_mode_requires_opt_in" CHECK ("mode" IS DISTINCT FROM 'agent' OR "agent_opt_in")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "dating_settings" DROP CONSTRAINT "agent_mode_requires_opt_in"`,
    );
  }
}
