/**
 * The app's memory: which message ids were answered, each customer's 24-hour window,
 * who opted out, the delivery status of every message sent, and a small session per
 * customer for your own code. In memory by default; with a path it is also written to
 * one JSON file, atomically (a temp file, then a rename), so a restart forgets nothing.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const LIMITS = { seen: 10000, windows: 10000, optOuts: 100000, statuses: 5000, sessions: 10000, handoffs: 10000, contacts: 100000 };
const NAMES = Object.keys(LIMITS);

// Later statuses never go back: a "delivered" that arrives after "read" is ignored.
const STATUS_RANK = { accepted: 0, sent: 1, delivered: 2, read: 3, played: 4 };

export function createStore({ path = '', saveDelayMs = 200, sessionTtlMs = 24 * 60 * 60 * 1000, handoffTtlMs = 12 * 60 * 60 * 1000 } = {}) {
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

    recordSent(messageId, { to, kind, from = '' }) {
      if (!messageId) return;
      put('statuses', messageId, { id: messageId, to, kind, ...(from ? { from } : {}), status: 'accepted', at: new Date().toISOString(), history: [] });
    },

    /**
     * Who has written to you: their name, when they first and last wrote, which of your
     * numbers they last wrote to, how many messages, and the tags rules or your team gave them.
     */
    seeContact(waId, { name = '', number = '' } = {}) {
      const now = new Date().toISOString();
      const current = maps.contacts.get(waId) ?? { waId, name: '', firstSeen: now, messages: 0, tags: [] };
      put('contacts', waId, { ...current, name: name || current.name, lastSeen: now, lastNumber: number || current.lastNumber || '', messages: current.messages + 1 });
      return maps.contacts.get(waId);
    },

    /** Adds and removes tags on a contact; a tag is lowercase letters, digits, - and _, up to 40 characters. */
    tagContact(waId, { add = [], remove = [] } = {}) {
      const clean = (list) => [...new Set((Array.isArray(list) ? list : [list]).map((tag) => String(tag).trim().toLowerCase()).filter((tag) => /^[\p{L}\p{N}_-]{1,40}$/u.test(tag)))];
      const now = new Date().toISOString();
      const current = maps.contacts.get(waId) ?? { waId, name: '', firstSeen: now, lastSeen: '', lastNumber: '', messages: 0, tags: [] };
      const drop = new Set(clean(remove));
      const tags = [...new Set([...current.tags, ...clean(add)])].filter((tag) => !drop.has(tag)).slice(0, 50);
      put('contacts', waId, { ...current, tags });
      return maps.contacts.get(waId);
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

    /**
     * Hands a conversation to a person: the bot stays quiet for that customer until
     * resume(), or until handoffTtlMs passes with no word from the team.
     */
    handoff(waId, { reason = '' } = {}) {
      const current = maps.handoffs.get(waId);
      const now = new Date().toISOString();
      const entry = current ?? { waId, since: now, reason, messages: [], unread: 0 };
      put('handoffs', waId, { ...entry, reason: entry.reason || reason, updatedAt: Date.now() });
      return maps.handoffs.get(waId);
    },

    /** The open handoff for a customer, or null. One that ran past its time is closed here. */
    handoffOf(waId) {
      const entry = maps.handoffs.get(waId);
      if (!entry) return null;
      if (Date.now() - entry.updatedAt > handoffTtlMs) {
        maps.handoffs.delete(waId);
        touch();
        return null;
      }
      return entry;
    },

    /** Keeps the last 30 lines of a handed-off conversation, so a person can read it before answering. */
    noteHandoff(waId, line, { fromTeam = false } = {}) {
      const entry = maps.handoffs.get(waId);
      if (!entry) return;
      entry.messages = [...entry.messages, { at: new Date().toISOString(), ...line }].slice(-30);
      if (fromTeam) {
        entry.unread = 0;
        entry.updatedAt = Date.now();
      } else if (line.from === 'customer') {
        entry.unread += 1;
      }
      put('handoffs', waId, entry);
    },

    resume(waId) {
      const had = maps.handoffs.delete(waId);
      if (had) touch();
      return had;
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
