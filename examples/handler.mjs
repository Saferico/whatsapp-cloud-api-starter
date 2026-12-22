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

/**
 * The WhatsApp Flows endpoint, for a Flow that books a showroom visit. Meta calls it
 * when the Flow opens (INIT), when the customer goes back (BACK) and when a screen is
 * submitted (data_exchange). Return the next screen and its data. Try it locally with:
 *
 *   curl -s -X POST localhost:3000/mock/flow -H 'content-type: application/json' \
 *     -d '{"action":"data_exchange","screen":"PICK_DAY","data":{"day":"2027-01-09"}}'
 *
 * The screen names and fields here are this example's; yours come from your Flow JSON.
 */
const OPEN_DAYS = ['2027-01-09', '2027-01-10', '2027-01-11'];
const SLOTS = { '2027-01-09': ['11:00', '14:00'], '2027-01-10': ['12:00'], '2027-01-11': ['10:00', '16:00'] };

export async function onFlow({ action, screen, data, flowToken }) {
  if (action === 'INIT' || action === 'BACK') {
    return { screen: 'PICK_DAY', data: { days: OPEN_DAYS.map((id) => ({ id, title: id })) } };
  }
  if (screen === 'PICK_DAY') {
    const slots = SLOTS[data.day] ?? [];
    if (!slots.length) return { screen: 'PICK_DAY', data: { days: OPEN_DAYS.map((id) => ({ id, title: id })), error_message: 'That day is full, pick another.' } };
    return { screen: 'PICK_TIME', data: { day: data.day, slots: slots.map((id) => ({ id, title: id })) } };
  }
  if (screen === 'PICK_TIME') {
    // Ending the Flow from the endpoint: Meta closes it and sends these params back to
    // your webhook as the flow's response, next to the flow_token.
    return {
      screen: 'SUCCESS',
      data: { extension_message_response: { params: { flow_token: flowToken, visit_day: data.day, visit_time: data.time } } },
    };
  }
  return { screen: 'PICK_DAY', data: { days: OPEN_DAYS.map((id) => ({ id, title: id })) } };
}
