"use client";

/** Keeps the uploaded PDF in this browser (IndexedDB) for the proof panel. The server deletes its copy. */
const DB = "tenderlens";
const STORE = "pdfs";
const KEEP = 5;
const session = new Map<string, Blob>();

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** A chosen file is only a link to the disk, and stops working when it is moved or changed. So keep a copy. */
export async function savePdf(hash: string, chosen: Blob): Promise<void> {
  const file = new Blob([await chosen.arrayBuffer()], { type: "application/pdf" });
  session.set(hash, file);
  try {
    const db = await open();
    const store = db.transaction(STORE, "readwrite").objectStore(STORE);
    await done(store.put({ file, at: Date.now() }, hash));
    const [keys, values] = await Promise.all([done(store.getAllKeys()), done(store.getAll() as IDBRequest<{ at: number }[]>)]);
    const old = keys.map((key, i) => ({ key, at: values[i].at })).sort((a, b) => b.at - a.at).slice(KEEP);
    await Promise.all(old.map(({ key }) => done(store.delete(key))));
    db.close();
  } catch {
    // Private windows can refuse IndexedDB; the copy in memory lasts for this visit.
  }
}

export async function deletePdf(hash: string): Promise<void> {
  session.delete(hash);
  try {
    const db = await open();
    await done(db.transaction(STORE, "readwrite").objectStore(STORE).delete(hash));
    db.close();
  } catch {
    // Nothing was stored if IndexedDB isn't available.
  }
}

const isReadable = (file: Blob) => file.slice(0, 1).arrayBuffer().then(({ byteLength }) => byteLength > 0, () => false);

export async function loadPdf(hash: string): Promise<Blob | undefined> {
  if (session.has(hash)) return session.get(hash);
  try {
    const db = await open();
    const row = (await done(db.transaction(STORE).objectStore(STORE).get(hash))) as { file: Blob } | undefined;
    db.close();
    return row && (await isReadable(row.file)) ? row.file : undefined;
  } catch {
    return undefined;
  }
}
