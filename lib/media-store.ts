export type EventMediaRecord = {
  id: string;
  eventId: string;
  name: string;
  type: string;
  size: number;
  createdAt: string;
  blob: Blob;
  storagePath?: string;
};

const DB_NAME = "eei_event_center_media_v1";
const STORE_NAME = "media";

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB tidak tersedia di browser ini."));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("eventId", "eventId", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Gagal membuka media store."));
  });
}

export async function saveEventMedia(record: EventMediaRecord): Promise<void> {
  const db = await openMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Gagal menyimpan media."));
    tx.onabort = () => reject(tx.error || new Error("Penyimpanan media dibatalkan."));
  });
  db.close();
}

export async function listEventMedia(eventId: string): Promise<Omit<EventMediaRecord, "blob">[]> {
  const db = await openMediaDb();
  const records = await new Promise<EventMediaRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const request = tx.objectStore(STORE_NAME).index("eventId").getAll(eventId);
    request.onsuccess = () => resolve(request.result as EventMediaRecord[]);
    request.onerror = () => reject(request.error || new Error("Gagal membaca daftar media."));
  });
  db.close();
  return records
    .map(({ blob: _blob, ...metadata }) => metadata)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getEventMedia(id: string): Promise<EventMediaRecord | null> {
  const db = await openMediaDb();
  const record = await new Promise<EventMediaRecord | undefined>((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(id);
    request.onsuccess = () => resolve(request.result as EventMediaRecord | undefined);
    request.onerror = () => reject(request.error || new Error("Gagal mengambil media."));
  });
  db.close();
  return record || null;
}

export async function deleteEventMedia(id: string): Promise<void> {
  const db = await openMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Gagal menghapus media."));
  });
  db.close();
}
