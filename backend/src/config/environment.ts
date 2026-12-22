export interface AppEnvironment {
  nodeEnv: string;
  port: number;
  frontendOrigins: string[];
}

export function loadEnvironment(
  env: NodeJS.ProcessEnv = process.env,
): AppEnvironment {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const port = Number(env.PORT ?? 3001);
  const frontendOrigins = (env.FRONTEND_ORIGIN ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const feeBps = Number(env.PLATFORM_FEE_BPS || 500);
  const provider = env.PAYMENT_PROVIDER ?? 'stripe';
  if (!['stripe', 'cashfree_sandbox'].includes(provider))
    throw new Error('Unsupported payment provider');
  if (
    provider === 'cashfree_sandbox' &&
    (!env.CASHFREE_APP_ID?.trim() || !env.CASHFREE_SECRET_KEY?.trim())
  ) {
    throw new Error('Cashfree sandbox credentials required');
  }

  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }

  if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps > 10_000) {
    throw new Error('PLATFORM_FEE_BPS must be an integer between 0 and 10000');
  }

  if (!frontendOrigins.length) {
    throw new Error('FRONTEND_ORIGIN must contain at least one origin');
  }

  if (nodeEnv === 'production') {
    const required =
      provider === 'stripe'
        ? [
            'DATABASE_URL',
            'STRIPE_SECRET_KEY',
            'STRIPE_WEBHOOK_SECRET',
            'JWT_SECRET',
          ]
        : ['DATABASE_URL', 'JWT_SECRET'];
    const missing = required.filter((key) => !env[key]?.trim());
    if (missing.length) {
      throw new Error(
        `Missing production environment variables: ${missing.join(', ')}`,
      );
    }

    if (env.JWT_SECRET === 'parkmate-development-secret-change-me') {
      throw new Error('Production requires a unique JWT_SECRET');
    }
    if (frontendOrigins.includes('*')) {
      throw new Error('FRONTEND_ORIGIN cannot be * in production');
    }
  }

  if (
    env.STRIPE_SECRET_KEY &&
    !/^(sk|rk)_(test|live)_/.test(env.STRIPE_SECRET_KEY)
  ) {
    throw new Error(
      'STRIPE_SECRET_KEY must be a Stripe secret or restricted key',
    );
  }

  if (
    env.STRIPE_WEBHOOK_SECRET &&
    !env.STRIPE_WEBHOOK_SECRET.startsWith('whsec_')
  ) {
    throw new Error('STRIPE_WEBHOOK_SECRET must start with whsec_');
  }

  return { nodeEnv, port, frontendOrigins };
}
