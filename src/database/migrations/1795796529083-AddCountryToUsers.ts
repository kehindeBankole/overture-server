import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCountryToUsers1795796529083 implements MigrationInterface {
  name = 'AddCountryToUsers1795796529083';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" ADD "country" character(2)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "country"`);
  }
}
