/**
 * The app's memory: which message ids were answered, each customer's 24-hour window,
 * who opted out, the delivery status of every message sent, and a small session per
 * customer for your own code. In memory by default; with a path it is also written to
 * one JSON file, atomically (a temp file, then a rename), so a restart forgets nothing.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const LIMITS = { seen: 10000, windows: 10000, optOuts: 100000, statuses: 5000, sessions: 10000 };
const NAMES = Object.keys(LIMITS);

// Later statuses never go back: a "delivered" that arrives after "read" is ignored.
const STATUS_RANK = { accepted: 0, sent: 1, delivered: 2, read: 3, played: 4 };

export function createStore({ path = '', saveDelayMs = 200, sessionTtlMs = 24 * 60 * 60 * 1000 } = {}) {
  const maps = Object.fromEntries(NAMES.map((name) => [name, new Map()]));
  let timer = null;
  let dirty = false;

  if (path) {
    try {
      const saved = JSON.parse(readFileSync(path, 'utf8'));
      for (const name of NAMES) {
        if (Array.isArray(saved?.[name])) for (const [key, value] of saved[name]) maps[name].set(String(key), value);
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw new Error(`WA_STATE_FILE ${path} cannot be read: ${error.message}`);
    }
  }

  function cap(name) {
    const map = maps[name];
    while (map.size > LIMITS[name]) map.delete(map.keys().next().value);
  }

  function flush() {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!path || !dirty) return;
    dirty = false;
    const data = { version: 1, savedAt: new Date().toISOString(), ...Object.fromEntries(NAMES.map((name) => [name, [...maps[name]]])) };
    mkdirSync(dirname(path), { recursive: true });
    const temp = `${path}.${process.pid}.tmp`;
    writeFileSync(temp, JSON.stringify(data), { mode: 0o600 });
    renameSync(temp, path);
  }

  function touch() {
    dirty = true;
    if (!path || timer) return;
    timer = setTimeout(flush, saveDelayMs);
    timer.unref?.();
  }

  /** Sets a key and moves it to the end, so the oldest entries are the first to go. */
  function put(name, key, value) {
    maps[name].delete(key);
    maps[name].set(key, value);
    cap(name);
    touch();
  }

  return {
    ...maps,
    touch,
    flush,

    recordSent(messageId, { to, kind }) {
      if (!messageId) return;
      put('statuses', messageId, { id: messageId, to, kind, status: 'accepted', at: new Date().toISOString(), history: [] });
    },

    /** Applies a delivery status from the webhook. Unknown ids are kept too: Meta may know messages this process did not send. */
    recordStatus({ id, status, recipient, timestamp, error }) {
      if (!id || !status) return null;
      const now = timestamp ? new Date(timestamp * 1000).toISOString() : new Date().toISOString();
      const current = maps.statuses.get(id) ?? { id, to: recipient ?? '', kind: '', status: 'accepted', at: now, history: [] };
      const next = { ...current, history: [...(current.history ?? []), { status, at: now }].slice(-10) };
      const forward = status === 'failed' || (STATUS_RANK[status] ?? 0) >= (STATUS_RANK[current.status] ?? 0) || current.status === 'failed';
      if (forward && current.status !== 'failed') {
        next.status = status;
        next.at = now;
      }
      if (error) next.error = error;
      put('statuses', id, next);
      return next;
    },

    optOut(waId, keyword) {
      put('optOuts', waId, { at: new Date().toISOString(), keyword });
    },

    optIn(waId) {
      if (maps.optOuts.delete(waId)) touch();
    },

    /** The session object for one customer. Change it in place; it is saved after your handler returns. */
    session(waId) {
      const entry = maps.sessions.get(waId);
      if (entry && Date.now() - entry.updatedAt <= sessionTtlMs) return entry.data;
      return {};
    },

    saveSession(waId, data) {
      if (!data || typeof data !== 'object' || !Object.keys(data).length) {
        if (maps.sessions.delete(waId)) touch();
        return;
      }
      put('sessions', waId, { data, updatedAt: Date.now() });
    },
  };
}
