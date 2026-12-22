import { EventEmitter } from 'node:events';

// In-process Pub/Sub hub implementing a clean adapter boundary so Redis Pub/Sub
// can drop in when scaling horizontally across multiple server replicas.
class RealtimeEventHub {
  constructor() {
    this.emitter = new EventEmitter();
    this.emitter.setMaxListeners(500);
    this.activeStreams = 0;
  }

  publish(orderCode, eventName, payload) {
    this.emitter.emit(`order:${orderCode}`, {
      event: eventName,
      data: payload,
      timestamp: new Date().toISOString(),
    });
    this.emitter.emit('ops:update', {
      event: eventName,
      orderCode,
      timestamp: new Date().toISOString(),
    });
  }

  subscribeOrder(orderCode, handler) {
    const channel = `order:${orderCode}`;
    this.activeStreams += 1;
    this.emitter.on(channel, handler);
    return () => {
      this.activeStreams = Math.max(0, this.activeStreams - 1);
      this.emitter.off(channel, handler);
    };
  }

  subscribeOps(handler) {
    this.activeStreams += 1;
    this.emitter.on('ops:update', handler);
    return () => {
      this.activeStreams = Math.max(0, this.activeStreams - 1);
      this.emitter.off('ops:update', handler);
    };
  }

  getStats() {
    return {
      adapter: 'in-memory-event-hub (redis-ready)',
      activeStreams: this.activeStreams,
    };
  }
}

export const eventHub = new RealtimeEventHub();
