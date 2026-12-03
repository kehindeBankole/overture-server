import { join } from 'node:path';
import { DataSource } from 'typeorm';
import {
  AgentConversationEntity,
  AgentConversationSideEntity,
  AgentMessageEntity,
} from '../agents/agent-conversation.entity.js';
import { envSchema } from '../config/env.schema.js';
import { MessageReactionEntity } from '../chat/message-reaction.entity.js';
import { MessageEntity } from '../chat/message.entity.js';
import { NotificationEntity } from '../notifications/notification.entity.js';
import { DatingSettingsEntity } from '../dating-settings/dating-settings.entity.js';
import { PasswordResetEntity } from '../auth/password-reset.entity.js';
import {
  RefreshTokenEntity,
  RevokedRefreshFamilyEntity,
} from '../auth/refresh-token.entity.js';
import { SwipeEntity } from '../discover/swipe.entity.js';
import { MatchEntity } from '../matches/match.entity.js';
import { PhotoEntity } from '../photos/photo.entity.js';
import { RecommendationRunEntity } from '../recommendations/recommendation-run.entity.js';
import { RecommendationEntity } from '../recommendations/recommendation.entity.js';
import { BlockEntity } from '../safety/block.entity.js';
import { ReportEntity } from '../safety/report.entity.js';
import { UserEntity } from '../users/user.entity.js';

// Used only by the TypeORM CLI. It runs outside Nest, so it validates process.env with
// the same schema instead of going through ConfigService. Bun loads .env itself.
const env = envSchema.parse(process.env);

export default new DataSource({
  type: 'postgres',
  host: env.DB_HOST,
  port: env.DB_PORT,
  username: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  entities: [
    BlockEntity,
    ReportEntity,
    UserEntity,
    DatingSettingsEntity,
    PasswordResetEntity,
    SwipeEntity,
    MatchEntity,
    PhotoEntity,
    MessageEntity,
    NotificationEntity,
    MessageReactionEntity,
    RefreshTokenEntity,
    RevokedRefreshFamilyEntity,
    RecommendationEntity,
    RecommendationRunEntity,
    AgentConversationEntity,
    AgentConversationSideEntity,
    AgentMessageEntity,
  ],
  // Next to this file: src/database/migrations/*.ts with the CLI in development,
  // dist/database/migrations/*.js inside the production image.
  migrations: [join(import.meta.dirname, 'migrations', '*.{ts,js}')],
  synchronize: false,
  // gen_random_uuid() is built into Postgres 13+; the default needs the uuid-ossp extension.
  uuidExtension: 'pgcrypto',
});
