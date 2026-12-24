/**
 * Broadcasts: one approved template to a list of customers, each with their own values.
 * The list can be JSON or a CSV with a header row; the template's parameters use the
 * column names, as in "{{name}}" or "{{order}}". Before anything is sent the list is
 * checked: bad numbers, repeats and anyone who sent STOP are left out and counted.
 */

export class BroadcastError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BroadcastError';
    this.status = 400;
  }
}

export const BROADCAST_MAX = 10000;

/** A small RFC 4180 reader: quoted fields, doubled quotes, commas and newlines inside quotes, CRLF or LF. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const input = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"' && field === '') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (quoted) throw new BroadcastError('the CSV ends inside a quoted field');
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  const filled = rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  if (!filled.length) throw new BroadcastError('the CSV is empty');
  const header = filled[0].map((cell) => cell.trim());
  if (!header.includes('to')) throw new BroadcastError('the CSV needs a "to" column with the phone numbers');
  return filled.slice(1).map((cells) => Object.fromEntries(header.map((key, index) => [key, (cells[index] ?? '').trim()])));
}

/** "+20 100-123 4567" and "00201001234567" both become 201001234567; anything else is left as it is and fails the check. */
export function normalizeNumber(value) {
  const text = String(value ?? '').trim();
  const digits = text.replace(/[\s().-]/g, '').replace(/^\+/, '').replace(/^00/, '');
  return /^\d+$/.test(digits) ? digits : text;
}

const fill = (value, vars) => String(value).replace(/\{\{\s*([\w-]+)\s*\}\}/g, (whole, key) => (key in vars ? String(vars[key]) : whole));

/**
 * Turns the request into a plan: who gets the template with which values, and who is
 * left out and why. Nothing is sent here.
 */
export function planBroadcast(input, { isOptedOut = () => false } = {}) {
  if (!input || typeof input !== 'object') throw new BroadcastError('body must be a JSON object');
  const template = input.template;
  if (!template || typeof template.name !== 'string' || !template.name.trim()) {
    throw new BroadcastError('a broadcast needs template.name: only approved templates can start a conversation');
  }
  let recipients;
  if (typeof input.csv === 'string') recipients = parseCsv(input.csv);
  else if (Array.isArray(input.recipients)) recipients = input.recipients;
  else throw new BroadcastError('send "recipients" (a list of objects with "to") or "csv" (text with a "to" column)');
  if (!recipients.length) throw new BroadcastError('the list has nobody on it');
  if (recipients.length > BROADCAST_MAX) throw new BroadcastError(`a broadcast takes at most ${BROADCAST_MAX} recipients, got ${recipients.length}`);

  const seen = new Set();
  const send = [];
  const skipped = { invalid: [], duplicate: [], optedOut: [], missing: [] };
  for (const entry of recipients) {
    const vars = entry && typeof entry === 'object' ? entry : { to: entry };
    const to = normalizeNumber(vars.to);
    if (!/^\d{6,15}$/.test(to)) {
      skipped.invalid.push(String(vars.to ?? ''));
      continue;
    }
    if (seen.has(to)) {
      skipped.duplicate.push(to);
      continue;
    }
    seen.add(to);
    if (isOptedOut(to)) {
      skipped.optedOut.push(to);
      continue;
    }
    const bodyParams = (template.bodyParams ?? []).map((param) => fill(param, vars));
    const headerParams = (template.headerParams ?? []).map((param) => fill(param, vars));
    // A {{column}} that no column filled would go to Meta as literal braces; leave that customer out instead.
    if ([...bodyParams, ...headerParams].some((value) => /\{\{\s*[\w-]+\s*\}\}/.test(value) || value === '')) {
      skipped.missing.push(to);
      continue;
    }
    const buttons = (template.buttons ?? []).map((button) =>
      Object.fromEntries(Object.entries(button ?? {}).map(([key, value]) => [key, typeof value === 'string' ? fill(value, vars) : value]))
    );
    send.push({
      to,
      message: {
        kind: 'template',
        name: template.name.trim(),
        language: template.language ?? 'en_US',
        bodyParams,
        headerParams,
        ...(template.headerMedia ? { headerMedia: template.headerMedia } : {}),
        ...(buttons.length ? { buttons } : {}),
      },
    });
  }
  return { send, skipped, total: recipients.length };
}
