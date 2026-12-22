/**
 * An example of your own code next to the rules. Run it with:
 *
 *   WA_HANDLER=examples/handler.mjs npm run mock
 *
 * onMessage runs before the rules for every new message. Return a reply object (or an
 * array of them) to send, null to send nothing, or undefined to let the rules answer.
 * The reply objects are the same ones the rules file and POST /api/messages take.
 */
export async function onMessage(message, { download, log }) {
  // A photo or a document: fetch it from Meta, check it, and say what arrived.
  if (message.media) {
    const file = await download();
    log({ direction: 'system', kind: 'media', text: `downloaded ${file.size} bytes of ${file.mimeType}, sha256 ${file.sha256.slice(0, 12)}…` });
    return [
      { kind: 'reaction', messageId: message.id, emoji: '👍' },
      {
        kind: 'text',
        text: `Got your ${message.media.kind} (${Math.max(1, Math.round(file.size / 1024))} KB). A person will look at it.`,
        replyTo: message.id,
      },
    ];
  }

  // A shared location: answer with the nearest branch, as a pin they can open.
  if (message.location) {
    return {
      kind: 'location',
      latitude: 31.2156,
      longitude: 29.9553,
      name: 'Nile Home, Smouha',
      address: 'Fawzi Moaz St, Alexandria',
    };
  }

  // Everything else goes to config/rules.json.
  return undefined;
}
