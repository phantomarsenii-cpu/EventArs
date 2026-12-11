import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';

const GOOGLE_JWKS = 'https://www.googleapis.com/oauth2/v3/certs';
const sets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export interface GoogleUser { sub: string; email?: string; name?: string; nonce?: string }

/** Проверка ID-токена Google: подпись Google, наш client id, срок действия. */
export async function verifyGoogle(token: string, clientId: string, jwksUrl = GOOGLE_JWKS): Promise<GoogleUser> {
  if (!clientId) throw new Error('GOOGLE_CLIENT_ID is not set');
  let set = sets.get(jwksUrl);
  if (!set) { set = createRemoteJWKSet(new URL(jwksUrl)); sets.set(jwksUrl, set); }
  const { payload } = await jwtVerify(token, set, {
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience: clientId,
    algorithms: ['RS256'],
  });
  const p = payload as JWTPayload & { email?: string; name?: string; nonce?: string };
  if (!p.sub) throw new Error('no sub');
  return { sub: p.sub, email: p.email, name: p.name, nonce: p.nonce };
}
