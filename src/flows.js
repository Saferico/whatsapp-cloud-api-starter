/**
 * The WhatsApp Flows data endpoint: the URL Meta calls while a customer moves through a
 * Flow that needs your data (free slots, prices, a lookup). Every request is signed with
 * your app secret and encrypted to your RSA key; every answer is encrypted back.
 *
 * The scheme, from Meta's "Implement endpoints for Flows" guide (data_api_version 3.0):
 *   - encrypted_aes_key: a 128-bit AES key, RSA-OAEP with SHA-256 (and SHA-256 for MGF1)
 *   - encrypted_flow_data: AES-128-GCM, the 16-byte tag at the end, IV = initial_vector
 *   - the answer: AES-128-GCM with the same key and the IV with every byte XORed with 0xFF,
 *     tag appended, base64, as text/plain
 *   - 421 when the body cannot be decrypted (Meta re-fetches the public key and retries),
 *     432 when the signature is wrong, 427 when the flow token is no longer valid
 */
import { constants, createCipheriv, createDecipheriv, createPrivateKey, generateKeyPairSync, privateDecrypt, publicEncrypt, randomBytes } from 'node:crypto';

export class FlowError extends Error {
  constructor(status, message, body = null) {
    super(message);
    this.name = 'FlowError';
    this.status = status;
    this.body = body;
  }
}

/** Throw this from your onFlow to tell Meta the flow token is used up or unknown (HTTP 427). */
export class FlowTokenError extends FlowError {
  constructor(message = 'this flow token is no longer valid') {
    super(427, message, { error_msg: message });
    this.name = 'FlowTokenError';
  }
}

const b64 = (value, where) => {
  if (typeof value !== 'string' || !value || !/^[A-Za-z0-9+/=\r\n]+$/.test(value)) throw new FlowError(421, `${where} is not base64`);
  return Buffer.from(value, 'base64');
};

export function loadPrivateKey(pem, passphrase) {
  try {
    return createPrivateKey(passphrase ? { key: pem, passphrase } : pem);
  } catch (error) {
    throw new FlowError(500, `the flow private key cannot be read: ${error.message}`);
  }
}

/** Decrypts one request. Returns the request JSON and what the answer must be encrypted with. */
export function decryptRequest(body, privateKey) {
  if (!body || typeof body !== 'object') throw new FlowError(421, 'the body is not an encrypted flow request');
  const encryptedKey = b64(body.encrypted_aes_key, 'encrypted_aes_key');
  const encryptedData = b64(body.encrypted_flow_data, 'encrypted_flow_data');
  const iv = b64(body.initial_vector, 'initial_vector');
  if (iv.length !== 16) throw new FlowError(421, 'initial_vector must be 16 bytes');
  if (encryptedData.length <= 16) throw new FlowError(421, 'encrypted_flow_data is too short to hold a tag');

  let aesKey;
  try {
    aesKey = privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, encryptedKey);
  } catch {
    throw new FlowError(421, 'the AES key does not decrypt with this private key');
  }
  if (aesKey.length !== 16) throw new FlowError(421, 'the AES key is not 128 bits');

  let plain;
  try {
    const decipher = createDecipheriv('aes-128-gcm', aesKey, iv);
    decipher.setAuthTag(encryptedData.subarray(-16));
    plain = Buffer.concat([decipher.update(encryptedData.subarray(0, -16)), decipher.final()]);
  } catch {
    throw new FlowError(421, 'the flow data does not decrypt: wrong key or tampered data');
  }

  let request;
  try {
    request = JSON.parse(plain.toString('utf8'));
  } catch {
    throw new FlowError(421, 'the decrypted flow data is not JSON');
  }
  return { request, aesKey, iv };
}

export function flipIv(iv) {
  return Buffer.from(iv.map((byte) => byte ^ 0xff));
}

/** Encrypts one answer the way Meta expects it: same key, flipped IV, tag appended, base64. */
export function encryptResponse(response, aesKey, iv) {
  const cipher = createCipheriv('aes-128-gcm', aesKey, flipIv(iv));
  const data = Buffer.concat([cipher.update(JSON.stringify(response), 'utf8'), cipher.final(), cipher.getAuthTag()]);
  return data.toString('base64');
}

/**
 * Handles one decrypted request. onFlow(request) receives { action, screen, data,
 * flowToken, version } for INIT, BACK and data_exchange, and returns the next screen:
 * { screen: 'NAME', data: { ... } }. Health checks and error notifications are answered
 * here, so your code only sees real customer steps.
 */
export async function answerFlowRequest(request, onFlow) {
  if (request?.action === 'ping') return { data: { status: 'active' } };
  if (request?.data && typeof request.data === 'object' && request.data.error !== undefined) {
    return { data: { acknowledged: true } };
  }
  if (!['INIT', 'BACK', 'data_exchange'].includes(request?.action)) {
    throw new FlowError(400, `unknown flow action ${JSON.stringify(request?.action)}`);
  }
  if (!onFlow) throw new FlowError(500, 'no onFlow handler is configured for this flow endpoint');
  const answer = await onFlow({
    version: request.version,
    action: request.action,
    screen: request.screen ?? '',
    data: request.data ?? {},
    flowToken: request.flow_token ?? '',
  });
  if (!answer || typeof answer !== 'object' || Array.isArray(answer)) {
    throw new FlowError(500, 'onFlow must return an object like { screen: "NAME", data: {} }');
  }
  return answer;
}

/** A 2048-bit RSA key pair, the size Meta requires, as PEM strings. */
export function generateFlowKeys({ passphrase } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: passphrase
      ? { type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase }
      : { type: 'pkcs8', format: 'pem' },
  });
  return { publicKey, privateKey };
}

/**
 * What Meta does on its side, for tests and the mock: encrypt a request to a public key.
 * Returns the body to POST and the key and IV that decrypt the answer.
 */
export function encryptRequestForTest(request, publicKey) {
  const aesKey = randomBytes(16);
  const iv = randomBytes(16);
  const cipher = createCipheriv('aes-128-gcm', aesKey, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(request), 'utf8'), cipher.final(), cipher.getAuthTag()]);
  return {
    body: {
      encrypted_flow_data: data.toString('base64'),
      encrypted_aes_key: publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, aesKey).toString('base64'),
      initial_vector: iv.toString('base64'),
    },
    aesKey,
    iv,
  };
}

/** The other half of encryptRequestForTest: read an encrypted answer. */
export function decryptResponseForTest(text, aesKey, iv) {
  const data = Buffer.from(text, 'base64');
  const decipher = createDecipheriv('aes-128-gcm', aesKey, flipIv(iv));
  decipher.setAuthTag(data.subarray(-16));
  return JSON.parse(Buffer.concat([decipher.update(data.subarray(0, -16)), decipher.final()]).toString('utf8'));
}
