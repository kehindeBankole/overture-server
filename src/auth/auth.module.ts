import { Module } from '@nestjs/common';
import { AuthenticationModule } from '@nestjs/authentication';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { Env } from '../config/env.schema.js';
import { PhotosModule } from '../photos/photos.module.js';
import type { User } from '../users/user.js';
import { UserEntity } from '../users/user.entity.js';
import { UsersModule } from '../users/users.module.js';
import { AccountController } from './account.controller.js';
import { AccountService } from './account.service.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuth } from './jwt-auth.provider.js';
import { PasswordResetEntity } from './password-reset.entity.js';
import { PasswordResetService } from './password-reset.service.js';
import { PostgresRefreshTokenStore } from './postgres-refresh-token.store.js';

// Tells @nestjs/authentication what a user is, so @CurrentUser() is typed everywhere.
declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: User;
  }
}

@Module({
  imports: [
    // Registers a global guard: every route requires a valid token unless marked @Public().
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        accessToken: {
          key: config.get('JWT_SECRET', { infer: true }),
          ttl: '15m',
        },
        // Refresh tokens live in PostgresRefreshTokenStore. In production the package
        // refuses to start with its in-memory default.
      }),
    }),
    UsersModule,
    PhotosModule, // account deletion removes photo files
    TypeOrmModule.forFeature([UserEntity, PasswordResetEntity]),
  ],
  controllers: [AuthController, AccountController],
  providers: [
    JwtAuth,
    AuthService,
    PasswordResetService,
    AccountService,
    PostgresRefreshTokenStore, // registers itself with AuthenticationStorage
  ],
})
export class AuthModule {}
