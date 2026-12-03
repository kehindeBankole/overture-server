import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MailModule, ResendTransport, SmtpTransport } from '@nestjs/mail';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { LocalDisk, S3Disk, StorageModule } from '@nestjs/storage';
import { AuthModule } from './auth/auth.module.js';
import { ChatModule } from './chat/chat.module.js';
import { validationException } from './common/errors/app.exception.js';
import { HttpExceptionFilter } from './common/errors/http-exception.filter.js';
import { envSchema, type Env } from './config/env.schema.js';
import { DatabaseModule } from './database/database.module.js';
import { DatingSettingsModule } from './dating-settings/dating-settings.module.js';
import { DiscoverModule } from './discover/discover.module.js';
import { HealthController } from './health/health.controller.js';
import { HomeModule } from './home/home.module.js';
import { MatchesModule } from './matches/matches.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PHOTOS_DISK } from './photos/photo-urls.js';
import { PhotosModule } from './photos/photos.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { AgentsModule } from './agents/agents.module.js';
import { RecommendationsModule } from './recommendations/recommendations.module.js';
import { SafetyModule } from './safety/safety.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  controllers: [HealthController],
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    DatabaseModule,
    ScheduleModule.forRoot(), // nightly jobs (@Cron), e.g. purging old unmatched chats
    // e2e tests use smtp with Mailpit from compose.yaml, which keeps every message.
    MailModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        transport:
          config.get('MAIL_PROVIDER', { infer: true }) === 'resend'
            ? new ResendTransport({
                apiKey: config.get('RESEND_API_KEY', { infer: true })!,
              })
            : new SmtpTransport({
                url: config.get('SMTP_URL', { infer: true })!,
              }),
        from: config.get('MAIL_FROM', { infer: true }),
      }),
    }),
    // Code only sees the "photos" StorageDisk, so switching between R2 and a local
    // folder is a config change.
    StorageModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const get = <K extends keyof Env>(key: K) =>
          config.get(key, { infer: true });
        const disk =
          get('STORAGE_DRIVER') === 'r2'
            ? new S3Disk({
                endpoint: `https://${get('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com`,
                region: 'auto', // R2 has no regions; S3 signing still needs a value
                bucket: get('R2_BUCKET')!,
                credentials: {
                  accessKeyId: get('R2_ACCESS_KEY_ID')!,
                  secretAccessKey: get('R2_SECRET_ACCESS_KEY')!,
                },
              })
            : new LocalDisk({
                root: get('LOCAL_STORAGE_ROOT'),
                signedUrls: {
                  baseUrl: new URL('/files', get('PUBLIC_BASE_URL')),
                  keys: [get('FILE_SIGNING_KEY')!],
                },
              });
        return { disks: { [PHOTOS_DISK]: disk } };
      },
    }),
    // In-memory storage is fine for a single instance; several would need a shared store.
    // Applied per route with @UseGuards(ThrottlerGuard), currently only on /auth.
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        throttlers: [
          {
            name: 'auth',
            ttl: 60_000,
            limit: config.get('AUTH_RATE_LIMIT', { infer: true }),
          },
        ],
        errorMessage: 'Too many attempts. Wait a minute and try again.',
      }),
    }),
    AuthModule, // before feature modules: its global guard protects every route
    UsersModule,
    DatingSettingsModule,
    DiscoverModule,
    MatchesModule,
    PhotosModule,
    ChatModule,
    RealtimeModule,
    SafetyModule,
    RecommendationsModule,
    AgentsModule,
    HomeModule,
    NotificationsModule,
  ],
  providers: [
    // Global pipe and filter are registered as providers (not app.useGlobal* in main.ts)
    // so tests that boot AppModule get them too, and the filter can use DI.
    {
      provide: APP_PIPE,
      useFactory: () =>
        new StandardSchemaValidationPipe({
          exceptionFactory: validationException,
        }),
    },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
