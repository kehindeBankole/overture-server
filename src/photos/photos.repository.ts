import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, type EntityManager, type Repository } from 'typeorm';
import { PhotoEntity } from './photo.entity.js';

@Injectable()
export class PhotosRepository {
  constructor(
    private readonly db: DataSource,
    @InjectRepository(PhotoEntity)
    private readonly rows: Repository<PhotoEntity>,
  ) {}

  findForUser(userId: string): Promise<PhotoEntity[]> {
    return this.rows.find({ where: { userId }, order: { position: 'ASC' } });
  }

  // Read directly rather than via UsersModule, which imports this module.
  async displayNameOf(userId: string): Promise<string | null> {
    const [row] = await this.db.query<{ display_name: string | null }[]>(
      'SELECT display_name FROM users WHERE id = $1',
      [userId],
    );
    return row?.display_name ?? null;
  }

  async countForUser(userId: string): Promise<number> {
    return this.rows.countBy({ userId });
  }

  // Locks the user's row so concurrent uploads can't both see 5 photos and both add
  // one. The second waits for the first to commit, then sees 6 and is refused.
  async withUserLock<T>(
    userId: string,
    work: (tx: EntityManager) => Promise<T>,
  ): Promise<T> {
    return this.db.transaction(async (tx) => {
      await tx.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
      return work(tx);
    });
  }
}
