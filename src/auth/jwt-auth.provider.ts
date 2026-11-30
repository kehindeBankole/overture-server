import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  JwtBearerProvider,
  type JwtClaims,
} from '@nestjs/authentication';
import type { User } from '../users/user.js';
import { UsersRepository } from '../users/users.repository.js';

// Loads the user from the database on every request, so a deleted account's
// unexpired token is rejected immediately.
@Injectable()
export class JwtAuth extends JwtBearerProvider<User> {
  constructor(
    private readonly users: UsersRepository,
    registry: AuthenticationRegistry,
  ) {
    super();
    // Without this the global guard ignores every token.
    registry.registerProvider(this);
  }

  protected validate({ sub }: JwtClaims): Promise<User | null> | null {
    return sub ? this.users.findById(sub) : null;
  }
}
