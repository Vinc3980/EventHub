import { liveQuery, type Observable } from 'dexie';
import { db } from '../db/db';
import { id } from '../lib/ids';
import { EventCentre, type EventCentreStatus } from '../models';

function readString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export class EventCentreService {
  listActive(): Observable<EventCentre[]> {
    return liveQuery(async () => {
      const rows = await db.eventCentres.toArray();
      return rows
        .map((row) => EventCentre.fromMap(readString(row.id), row))
        .filter((c) => c.status === 'active')
        .sort((a, b) => a.name.localeCompare(b.name));
    });
  }

  async listAll(): Promise<EventCentre[]> {
    const rows = await db.eventCentres.toArray();
    return rows
      .map((row) => EventCentre.fromMap(readString(row.id), row))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async get(idValue: string): Promise<EventCentre | null> {
    const row = await db.eventCentres.get(idValue);
    return row ? EventCentre.fromMap(idValue, row) : null;
  }

  async save(input: {
    id?: string;
    name: string;
    region?: string;
    city?: string;
    address?: string;
    contactPhone?: string;
    status?: EventCentreStatus;
    lat?: number;
    lng?: number;
  }): Promise<string> {
    const centreId = input.id && input.id.trim().length > 0 ? input.id : id('ctr');
    const existing = await db.eventCentres.get(centreId);
    const createdAt = readString(existing?.createdAt) || new Date().toISOString();
    await db.eventCentres.put({
      id: centreId,
      name: input.name.trim(),
      region: (input.region ?? '').trim(),
      city: (input.city ?? '').trim(),
      address: (input.address ?? '').trim(),
      contactPhone: (input.contactPhone ?? '').trim(),
      status: input.status ?? 'active',
      lat: input.lat ?? null,
      lng: input.lng ?? null,
      createdAt,
    });
    return centreId;
  }

  async remove(idValue: string): Promise<void> {
    await db.eventCentres.delete(idValue);
  }
}
