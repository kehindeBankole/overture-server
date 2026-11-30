import { Global, Module } from '@nestjs/common';
import { RealtimeGateway } from './realtime.gateway.js';

// Global because most feature modules push events, and the gateway holding the socket
// map is app-wide infrastructure.
@Global()
@Module({
  providers: [RealtimeGateway],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
