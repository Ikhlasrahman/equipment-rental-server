import { createRemoteJWKSet, jwtVerify } from "jose";

// The Next.js app (BetterAuth) signs the tokens, so it is also the "issuer".
const AUTH_URL = new URL(process.env.CLIENT_URL).origin;

// BetterAuth publishes its PUBLIC keys here. jose downloads them once,
// caches them, and refreshes them if BetterAuth rotates its keys.
const JWKS = createRemoteJWKSet(new URL("/api/auth/jwks", AUTH_URL));

export async function verifyToken(req, res, next) {
  // 1. Read the "Authorization: Bearer <token>" header
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).send({ message: "Unauthorized: no token" });
  }
  const token = authHeader.split(" ")[1];

  // 2. Check the signature, expiry, issuer and audience
  try {
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: AUTH_URL,
      audience: AUTH_URL,
    });
    req.decoded = payload; // { id, email, role, iat, exp, iss, aud, sub }
    next();
  } catch (error) {
    return res.status(401).send({ message: "Unauthorized: invalid or expired token" });
  }
}
