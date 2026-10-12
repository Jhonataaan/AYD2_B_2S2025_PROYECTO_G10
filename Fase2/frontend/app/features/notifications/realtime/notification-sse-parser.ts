export const NOTIFICATION_STREAM_EVENTS = [
  'notifications.changed',
  'notifications.resync',
  'notifications.heartbeat',
] as const;

export type NotificationStreamEvent =
  (typeof NOTIFICATION_STREAM_EVENTS)[number];

const MAX_FRAME_CHARACTERS = 16_384;

/** Tolera fragmentos de red y CRLF; solo acepta señales conocidas de la versión 1. */
export class NotificationSseParser {
  private buffer = '';
  private eventName = '';
  private data: string[] = [];
  private frameSize = 0;

  push(chunk: string): NotificationStreamEvent[] {
    this.buffer += chunk;
    const events: NotificationStreamEvent[] = [];
    let boundary: number;
    while ((boundary = this.buffer.search(/[\r\n]/)) >= 0) {
      // Un CR al final puede ser la primera mitad de un CRLF del siguiente chunk.
      if (this.buffer[boundary] === '\r' && boundary === this.buffer.length - 1)
        break;
      const width =
        this.buffer[boundary] === '\r' && this.buffer[boundary + 1] === '\n'
          ? 2
          : 1;
      const line = this.buffer.slice(0, boundary);
      this.buffer = this.buffer.slice(boundary + width);
      this.frameSize += line.length + 1;
      if (this.frameSize > MAX_FRAME_CHARACTERS)
        throw new Error('Señal SSE demasiado grande.');
      if (!line) {
        const event = this.parseEvent();
        if (event) events.push(event);
        this.eventName = '';
        this.data = [];
        this.frameSize = 0;
      } else if (!line.startsWith(':')) {
        const colon = line.indexOf(':');
        const field = colon < 0 ? line : line.slice(0, colon);
        const value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '');
        if (field === 'event') this.eventName = value;
        if (field === 'data') this.data.push(value);
      }
    }
    if (this.frameSize + this.buffer.length > MAX_FRAME_CHARACTERS)
      throw new Error('Señal SSE demasiado grande.');
    return events;
  }

  private parseEvent(): NotificationStreamEvent | null {
    const event = NOTIFICATION_STREAM_EVENTS.find(
      (name) => name === this.eventName,
    );
    if (!event) return null;
    try {
      const data: unknown = JSON.parse(this.data.join('\n'));
      if (
        typeof data !== 'object' ||
        data === null ||
        Array.isArray(data) ||
        Object.keys(data).length !== 1 ||
        !('version' in data) ||
        data.version !== 1
      )
        return null;
      return event;
    } catch {
      return null;
    }
  }
}
