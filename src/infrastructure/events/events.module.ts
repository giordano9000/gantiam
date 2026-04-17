import { Global, Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';

@Global()
@Module({
  imports: [
    EventEmitterModule.forRoot({
      // Use wildcard listeners
      wildcard: true,
      // Use dot as the delimiter for namespaced events (e.g., 'user.created')
      delimiter: '.',
      // Enable new listener events for debugging
      newListener: false,
      // Enable remove listener events for debugging
      removeListener: false,
      // Maximum number of listeners per event
      maxListeners: 20,
      // Show verbose memory leak warnings at 10 listeners
      verboseMemoryLeak: true,
      // Disable throwing on error events
      ignoreErrors: false,
    }),
  ],
  exports: [EventEmitterModule],
})
export class EventsModule {}
