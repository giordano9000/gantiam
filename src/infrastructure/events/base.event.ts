export abstract class BaseEvent {
  /**
   * The tenant (organization) ID associated with this event.
   */
  readonly tenantId: string;

  /**
   * The user ID who triggered this event.
   */
  readonly userId: string;

  /**
   * ISO 8601 timestamp of when the event was created.
   */
  readonly timestamp: string;

  /**
   * Unique identifier for this specific event instance.
   */
  readonly eventId: string;

  /**
   * The name of the event. Defaults to the class name.
   */
  readonly eventName: string;

  /**
   * Optional correlation ID for tracing across services.
   */
  readonly correlationId?: string;

  constructor(
    params: {
      tenantId: string;
      userId: string;
      correlationId?: string;
    },
  ) {
    this.tenantId = params.tenantId;
    this.userId = params.userId;
    this.timestamp = new Date().toISOString();
    this.eventId = this.generateEventId();
    this.eventName = this.constructor.name;
    this.correlationId = params.correlationId;
  }

  /**
   * Serialize the event to a plain object suitable for transport.
   */
  toJSON(): Record<string, unknown> {
    return {
      eventId: this.eventId,
      eventName: this.eventName,
      tenantId: this.tenantId,
      userId: this.userId,
      timestamp: this.timestamp,
      correlationId: this.correlationId,
      payload: this.getPayload(),
    };
  }

  /**
   * Override in subclasses to return event-specific payload data.
   */
  protected abstract getPayload(): Record<string, unknown>;

  private generateEventId(): string {
    // Produce a unique ID without external dependency.
    // Uses crypto.randomUUID when available, falls back to timestamp + random.
    try {
      return require('crypto').randomUUID();
    } catch {
      return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
    }
  }
}
