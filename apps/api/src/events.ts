export type RealtimeEvent = {
  type: string;
  at: string;
  data: Record<string, unknown>;
};

type Subscriber = (event: RealtimeEvent) => void;

const subscribers = new Set<Subscriber>();

export function subscribe(fn: Subscriber): () => void {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}

export function publish(type: string, data: Record<string, unknown> = {}): void {
  const event: RealtimeEvent = { type, at: new Date().toISOString(), data };
  for (const fn of subscribers) {
    try {
      fn(event);
    } catch {
      // ผู้รับหลุด — ไม่ให้กระทบผู้รับอื่น
    }
  }
}

export function subscriberCount(): number {
  return subscribers.size;
}
