import mongoose from 'mongoose';

/**
 * One-time Google sign-in codes, exchanged for tokens via POST /auth/oauth/exchange.
 * Kept in Mongo (not process memory) so any backend instance can redeem them.
 * `challenge` (sha256 of the app's verifier) binds an app code to the app that
 * started the sign-in; web codes have none.
 */
const oauthCodeSchema = new mongoose.Schema({
  codeHash: { type: String, required: true, unique: true },
  userId: { type: String, required: true },
  accessToken: { type: String, required: true },
  refreshToken: { type: String, required: true },
  challenge: { type: String, default: null },
  expiresAt: { type: Date, required: true },
});

// Mongo removes expired codes; exchange also filters on expiresAt because the TTL sweep runs once a minute.
oauthCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const OAuthCode = mongoose.model('OAuthCode', oauthCodeSchema);
