import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { WsAdapter } from '@nestjs/platform-ws';

// Shared by main.ts and the e2e tests so both run the same app setup.
// WsAdapter serves plain WebSockets, which iOS supports natively through
// URLSessionWebSocketTask, so clients don't need a Socket.IO library.
export function configureApp(app: INestApplication): void {
  app.useWebSocketAdapter(new WsAdapter(app));
  // In production requests come through Caddy on the private Docker network. Trusting
  // X-Forwarded-For only from private addresses gives rate limits the client's real IP
  // without letting an internet client spoof it.
  (app as NestExpressApplication).set(
    'trust proxy',
    'loopback, linklocal, uniquelocal',
  );
}
