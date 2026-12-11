import crypto from 'node:crypto';
import express from 'express';
import {
  CognitoIdentityProviderClient,
  ConfirmForgotPasswordCommand,
  ConfirmSignUpCommand,
  ForgotPasswordCommand,
  GlobalSignOutCommand,
  InitiateAuthCommand,
  ResendConfirmationCodeCommand,
  SignUpCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { SimpleJwksCache } from 'aws-jwt-verify/jwk';
import { SimpleFetcher } from 'aws-jwt-verify/https';
import { config, isCognitoConfigured } from './config.mjs';
import { ensureUserProfile, getUserProfileAndSaved } from './db.mjs';

const COOKIE_ID = 'ss_id_token';
const COOKIE_ACCESS = 'ss_access_token';
const COOKIE_REFRESH = 'ss_refresh_token';

const cognitoClient = isCognitoConfigured()
  ? new CognitoIdentityProviderClient({ region: config.awsRegion })
  : null;

const jwksCache = isCognitoConfigured()
  ? new SimpleJwksCache({
      fetcher: new SimpleFetcher({
        defaultRequestOptions: { responseTimeout: 15000 },
      }),
    })
  : null;

const idTokenVerifier = isCognitoConfigured()
  ? CognitoJwtVerifier.create(
      {
        userPoolId: config.cognitoUserPoolId,
        tokenUse: 'id',
        clientId: config.cognitoClientId,
      },
      { jwksCache }
    )
  : null;

if (idTokenVerifier) {
  idTokenVerifier.hydrate().catch((err) => {
    console.warn('[Auth] JWKS pre-warm note:', err?.message || err);
  });
}

/**
 * Compute Cognito SECRET_HASH only when an App Client Secret is configured.
 */
function computeSecretHash(username) {
  if (!config.cognitoClientSecret) return undefined;
  return crypto
    .createHmac('sha256', config.cognitoClientSecret)
    .update(`${username}${config.cognitoClientId}`)
    .digest('base64');
}

function isHttpsRequest(req) {
  return req.secure || req.headers['x-forwarded-proto'] === 'https';
}

function setAuthCookies(req, res, authResult) {
  const secure = isHttpsRequest(req);
  const baseOpts = {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
  };

  if (authResult.IdToken) {
    res.cookie(COOKIE_ID, authResult.IdToken, {
      ...baseOpts,
      maxAge: (authResult.ExpiresIn || 3600) * 1000,
    });
  }
  if (authResult.AccessToken) {
    res.cookie(COOKIE_ACCESS, authResult.AccessToken, {
      ...baseOpts,
      maxAge: (authResult.ExpiresIn || 3600) * 1000,
    });
  }
  if (authResult.RefreshToken) {
    res.cookie(COOKIE_REFRESH, authResult.RefreshToken, {
      ...baseOpts,
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
  }
}

function clearAuthCookies(req, res) {
  const secure = isHttpsRequest(req);
  const opts = { httpOnly: true, secure, sameSite: 'lax', path: '/' };
  res.clearCookie(COOKIE_ID, opts);
  res.clearCookie(COOKIE_ACCESS, opts);
  res.clearCookie(COOKIE_REFRESH, opts);
}

/**
 * Verify the caller's Cognito session from HttpOnly cookies, silently refreshing if needed.
 */
async function authenticateRequest(req, res) {
  if (!cognitoClient || !idTokenVerifier) {
    return null;
  }

  const idToken = req.cookies?.[COOKIE_ID];
  if (idToken) {
    try {
      const payload = await idTokenVerifier.verify(idToken);
      return {
        userId: payload.sub,
        email: String(payload.email || ''),
        fullName: String(payload.name || payload['cognito:username'] || 'Citizen'),
      };
    } catch {
      // Token expired or invalid; fall through to refresh token attempt
    }
  }

  const refreshToken = req.cookies?.[COOKIE_REFRESH];
  if (!refreshToken) {
    return null;
  }

  try {
    const authParams = { REFRESH_TOKEN: refreshToken };
    if (config.cognitoClientSecret && idToken) {
      try {
        const [, payloadB64] = idToken.split('.');
        const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
        const username = decoded['cognito:username'] || decoded.sub;
        if (username) {
          authParams.SECRET_HASH = computeSecretHash(username);
        }
      } catch {
        // ignore decode error
      }
    }
    const refreshed = await cognitoClient.send(
      new InitiateAuthCommand({
        AuthFlow: 'REFRESH_TOKEN_AUTH',
        ClientId: config.cognitoClientId,
        AuthParameters: authParams,
      })
    );
    const result = refreshed.AuthenticationResult;
    if (!result?.IdToken) {
      return null;
    }
    setAuthCookies(req, res, result);
    const payload = await idTokenVerifier.verify(result.IdToken);
    return {
      userId: payload.sub,
      email: String(payload.email || ''),
      fullName: String(payload.name || payload['cognito:username'] || 'Citizen'),
    };
  } catch {
    clearAuthCookies(req, res);
    return null;
  }
}

export async function requireAuth(req, res, next) {
  if (!isCognitoConfigured()) {
    return res.status(503).json({
      error: 'AWS Cognito is not configured on this server.',
      code: 'COGNITO_NOT_CONFIGURED',
    });
  }

  const user = await authenticateRequest(req, res);
  if (!user) {
    return res.status(401).json({
      error: 'Authentication required. Please sign in again.',
      code: 'UNAUTHORIZED',
    });
  }

  req.user = user;
  return next();
}

function mapCognitoError(err) {
  const name = err?.name || '';
  const message = err?.message || 'Authentication request failed.';

  switch (name) {
    case 'UsernameExistsException':
      return {
        status: 409,
        code: 'EMAIL_EXISTS',
        error: 'An account with this email is already registered. Please sign in.',
      };
    case 'UserNotConfirmedException':
      return {
        status: 403,
        code: 'USER_NOT_CONFIRMED',
        error: 'Please verify your email with the 6-digit OTP code before signing in.',
      };
    case 'NotAuthorizedException':
      return {
        status: 401,
        code: 'INVALID_CREDENTIALS',
        error: 'Incorrect email or password. Please verify your credentials and try again.',
      };
    case 'UserNotFoundException':
      return {
        status: 404,
        code: 'USER_NOT_FOUND',
        error: 'No account found with this email. Please sign up to create your citizen profile.',
      };
    case 'CodeMismatchException':
      return {
        status: 400,
        code: 'INVALID_OTP',
        error: 'Invalid verification code. Please check the 6-digit code in your email.',
      };
    case 'ExpiredCodeException':
      return {
        status: 400,
        code: 'EXPIRED_OTP',
        error: 'Verification code has expired. Please request a new code.',
      };
    case 'InvalidPasswordException':
      return {
        status: 400,
        code: 'INVALID_PASSWORD',
        error: message,
      };
    case 'TooManyRequestsException':
    case 'LimitExceededException':
      return {
        status: 429,
        code: 'RATE_LIMITED',
        error: 'Too many attempts. Please wait a moment and try again.',
      };
    default:
      return {
        status: 400,
        code: name || 'AUTH_ERROR',
        error: message,
      };
  }
}

export function createAuthRouter() {
  const router = express.Router();

  router.use((req, res, next) => {
    if (!isCognitoConfigured()) {
      return res.status(503).json({
        error: 'AWS Cognito is not configured. Set COGNITO_USER_POOL_ID and COGNITO_CLIENT_ID.',
        code: 'COGNITO_NOT_CONFIGURED',
      });
    }
    return next();
  });

  // Restore active session
  router.get('/session', async (req, res) => {
    try {
      const authUser = await authenticateRequest(req, res);
      if (!authUser) {
        return res.json({ authenticated: false, user: null, savedSchemes: [] });
      }
      const { profile, savedSchemes } = await ensureUserProfile(authUser.userId, {
        email: authUser.email,
        fullName: authUser.fullName,
      });
      return res.json({ authenticated: true, user: profile, savedSchemes });
    } catch (err) {
      console.error('[Auth] /session error:', err);
      return res.status(500).json({ error: 'Failed to load session.' });
    }
  });

  // Sign up with Cognito (triggers real email OTP verification)
  router.post('/signup', async (req, res) => {
    const email = String(req.body?.email || '').toLowerCase().trim();
    const password = String(req.body?.password || '');
    const fullName = String(req.body?.fullName || '').trim();

    if (!email || !password || !fullName) {
      return res.status(400).json({ error: 'Full name, email, and password are required.' });
    }

    try {
      const result = await cognitoClient.send(
        new SignUpCommand({
          ClientId: config.cognitoClientId,
          SecretHash: computeSecretHash(email),
          Username: email,
          Password: password,
          UserAttributes: [
            { Name: 'email', Value: email },
            { Name: 'name', Value: fullName },
          ],
        })
      );

      return res.json({
        needsVerification: !result.UserConfirmed,
        userSub: result.UserSub,
        email,
      });
    } catch (err) {
      const mapped = mapCognitoError(err);
      return res.status(mapped.status).json(mapped);
    }
  });

  // Confirm email OTP, sign in immediately, and create DynamoDB profile
  router.post('/confirm', async (req, res) => {
    const email = String(req.body?.email || '').toLowerCase().trim();
    const code = String(req.body?.code || '').trim();
    const password = String(req.body?.password || '');
    const fullName = String(req.body?.fullName || 'Citizen').trim();
    const selectedCategory = String(req.body?.selectedCategory || 'farmer').trim();

    if (!email || !code) {
      return res.status(400).json({ error: 'Email and verification code are required.' });
    }

    try {
      await cognitoClient.send(
        new ConfirmSignUpCommand({
          ClientId: config.cognitoClientId,
          SecretHash: computeSecretHash(email),
          Username: email,
          ConfirmationCode: code,
        })
      );

      if (!password) {
        return res.json({ confirmed: true, signedIn: false });
      }

      const authParams = {
        USERNAME: email,
        PASSWORD: password,
      };
      const secretHash = computeSecretHash(email);
      if (secretHash) authParams.SECRET_HASH = secretHash;

      const loginRes = await cognitoClient.send(
        new InitiateAuthCommand({
          AuthFlow: 'USER_PASSWORD_AUTH',
          ClientId: config.cognitoClientId,
          AuthParameters: authParams,
        })
      );

      const authResult = loginRes.AuthenticationResult;
      if (!authResult?.IdToken) {
        return res.json({ confirmed: true, signedIn: false });
      }

      setAuthCookies(req, res, authResult);
      const payload = await idTokenVerifier.verify(authResult.IdToken);

      const { profile, savedSchemes } = await ensureUserProfile(payload.sub, {
        email,
        fullName,
        selectedCategory,
        answers: { category: selectedCategory },
        hasCompletedQuestionnaire: false,
      });

      return res.json({
        confirmed: true,
        signedIn: true,
        user: profile,
        savedSchemes,
      });
    } catch (err) {
      const mapped = mapCognitoError(err);
      return res.status(mapped.status).json(mapped);
    }
  });

  // Resend verification OTP
  router.post('/resend-code', async (req, res) => {
    const email = String(req.body?.email || '').toLowerCase().trim();
    if (!email) {
      return res.status(400).json({ error: 'Email is required.' });
    }

    try {
      await cognitoClient.send(
        new ResendConfirmationCodeCommand({
          ClientId: config.cognitoClientId,
          SecretHash: computeSecretHash(email),
          Username: email,
        })
      );
      return res.json({ sent: true });
    } catch (err) {
      const mapped = mapCognitoError(err);
      return res.status(mapped.status).json(mapped);
    }
  });

  // Sign in with email + password
  router.post('/login', async (req, res) => {
    const email = String(req.body?.email || '').toLowerCase().trim();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    try {
      const authParams = {
        USERNAME: email,
        PASSWORD: password,
      };
      const secretHash = computeSecretHash(email);
      if (secretHash) authParams.SECRET_HASH = secretHash;

      const loginRes = await cognitoClient.send(
        new InitiateAuthCommand({
          AuthFlow: 'USER_PASSWORD_AUTH',
          ClientId: config.cognitoClientId,
          AuthParameters: authParams,
        })
      );

      const authResult = loginRes.AuthenticationResult;
      if (!authResult?.IdToken) {
        return res.status(401).json({ error: 'Authentication challenge required or failed.' });
      }

      setAuthCookies(req, res, authResult);
      const payload = await idTokenVerifier.verify(authResult.IdToken);

      const existing = await getUserProfileAndSaved(payload.sub);
      if (existing.profile) {
        return res.json({
          user: existing.profile,
          savedSchemes: existing.savedSchemes,
        });
      }

      const created = await ensureUserProfile(payload.sub, {
        email: String(payload.email || email),
        fullName: String(payload.name || 'Citizen'),
      });
      return res.json({
        user: created.profile,
        savedSchemes: created.savedSchemes,
      });
    } catch (err) {
      const mapped = mapCognitoError(err);
      return res.status(mapped.status).json(mapped);
    }
  });

  // Trigger forgot-password email OTP
  router.post('/forgot-password', async (req, res) => {
    const email = String(req.body?.email || '').toLowerCase().trim();
    if (!email) {
      return res.status(400).json({ error: 'Registered email address is required.' });
    }

    try {
      await cognitoClient.send(
        new ForgotPasswordCommand({
          ClientId: config.cognitoClientId,
          SecretHash: computeSecretHash(email),
          Username: email,
        })
      );
      return res.json({ sent: true });
    } catch (err) {
      const mapped = mapCognitoError(err);
      return res.status(mapped.status).json(mapped);
    }
  });

  // Complete forgot-password reset with OTP + new password
  router.post('/confirm-forgot-password', async (req, res) => {
    const email = String(req.body?.email || '').toLowerCase().trim();
    const code = String(req.body?.code || '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (!email || !code || !newPassword) {
      return res.status(400).json({ error: 'Email, verification code, and new password are required.' });
    }

    try {
      await cognitoClient.send(
        new ConfirmForgotPasswordCommand({
          ClientId: config.cognitoClientId,
          SecretHash: computeSecretHash(email),
          Username: email,
          ConfirmationCode: code,
          Password: newPassword,
        })
      );
      return res.json({ reset: true });
    } catch (err) {
      const mapped = mapCognitoError(err);
      return res.status(mapped.status).json(mapped);
    }
  });

  // Sign out globally and clear HttpOnly cookies
  router.post('/logout', async (req, res) => {
    const accessToken = req.cookies?.[COOKIE_ACCESS];
    if (accessToken && cognitoClient) {
      try {
        await cognitoClient.send(new GlobalSignOutCommand({ AccessToken: accessToken }));
      } catch {
        // Ignore expired token errors on logout
      }
    }
    clearAuthCookies(req, res);
    return res.json({ loggedOut: true });
  });

  return router;
}
