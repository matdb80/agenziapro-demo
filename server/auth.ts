import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'

export type VerifiedIdentity = { issuer: string; subject: string }

export function createAuthenticator(baseUrl: string, key?: JWTVerifyGetKey) {
  const url = new URL(baseUrl)
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('URL Auth non valido')
  const issuer = url.origin
  const keys = key ?? createRemoteJWKSet(new URL(baseUrl.replace(/\/$/, '') + '/.well-known/jwks.json'))
  return async (header: string): Promise<VerifiedIdentity | null> => {
    const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(header)
    if (!match || match[1].length > 8192) return null
    try {
      const { payload } = await jwtVerify(match[1], keys, {
        issuer, audience: issuer, algorithms: ['EdDSA'], requiredClaims: ['iss','aud','sub','exp','iat'], maxTokenAge: '15m',
      })
      if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 512) return null
      return { issuer, subject: payload.sub }
    } catch { return null }
  }
}
