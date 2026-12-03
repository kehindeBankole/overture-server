import type { IncomingMessage } from 'node:http';
import { Logger } from '@nestjs/common';
import { WsAuthenticator } from '@nestjs/authentication';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
} from '@nestjs/websockets';
import type { WebSocket } from 'ws';
import type { User } from '../users/user.js';

export type RealtimeEvent =
  | { event: 'message.new'; data: unknown }
  | { event: 'unread.changed'; data: { totalUnread: number } }
  | { event: 'match.new'; data: { matchId: string; source: string } }
  | { event: 'match.removed'; data: { matchId: string } }
  | {
      event: 'notification.new';
      data: { notification: unknown; unreadCount: number };
    }
  | { event: 'notifications.changed'; data: { unreadCount: number } }
  | {
      event: 'message.reaction';
      data: { matchId: string; messageId: string; reactions: unknown };
    }
  | { event: 'typing'; data: { matchId: string; isTyping: boolean } }
  | { event: 'agent.conversation.updated'; data: unknown }
  | { event: 'agent.status.changed'; data: { status: string } }
  | { event: 'agent.proposed'; data: { conversationId: string } }
  | { event: 'agent.intro.suggested'; data: { conversationId: string } };

type ClientEventHandler = (userId: string, data: unknown) => Promise<void>;

/**
 * Server-to-client push at /ws, authenticated with the access token in the
 * Authorization header. Actions stay HTTP; the only client event is `typing`, which is
 * too frequent to be worth a request each time.
 *
 * Connections are tracked in process memory, which only works with a single instance.
 * Scaling out needs a shared channel such as Redis pub/sub.
 */
@WebSocketGateway({ path: '/ws' })
export class RealtimeGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(RealtimeGateway.name);
  // A user can have several devices connected at once.
  private readonly sockets = new Map<string, Set<WebSocket>>();
  private readonly owners = new WeakMap<WebSocket, string>();
  // Feature modules register handlers here so the gateway doesn't import them (avoids a cycle).
  private readonly handlers = new Map<string, ClientEventHandler>();

  constructor(private readonly wsAuth: WsAuthenticator) {}

  // Guards don't run on the handshake, so the token is checked here with the same JWT
  // provider as HTTP.
  async handleConnection(client: WebSocket, request: IncomingMessage) {
    const result = await this.wsAuth.authenticateConnection(client, request);
    const user = result?.user as User | undefined;
    if (!user) return;
    this.owners.set(client, user.id);
    const set = this.sockets.get(user.id) ?? new Set();
    set.add(client);
    this.sockets.set(user.id, set);
  }

  handleDisconnect(client: WebSocket) {
    const userId = this.owners.get(client);
    if (!userId) return;
    const set = this.sockets.get(userId);
    set?.delete(client);
    if (set?.size === 0) this.sockets.delete(userId);
  }

  onClientEvent(event: string, handler: ClientEventHandler): void {
    this.handlers.set(event, handler);
  }

  // The sender is always the socket's authenticated owner, never taken from the payload.
  @SubscribeMessage('typing')
  async onTyping(
    @ConnectedSocket() client: WebSocket,
    @MessageBody() data: unknown,
  ) {
    const userId = this.owners.get(client);
    if (userId) await this.handlers.get('typing')?.(userId, data);
  }

  // Events for offline users are dropped.
  sendTo(userId: string, message: RealtimeEvent): void {
    const payload = JSON.stringify(message);
    for (const socket of this.sockets.get(userId) ?? []) {
      if (socket.readyState === socket.OPEN) socket.send(payload);
    }
  }

  // On account deletion, so open sockets don't linger until the next reconnect.
  disconnect(userId: string): void {
    for (const socket of this.sockets.get(userId) ?? []) {
      socket.close(4401, 'Account deleted');
    }
    this.sockets.delete(userId);
  }

  isOnline(userId: string): boolean {
    return (this.sockets.get(userId)?.size ?? 0) > 0;
  }
}
