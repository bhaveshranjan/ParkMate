import { loadEnvironment } from './environment.js';

describe('loadEnvironment', () => {
  it('loads development defaults', () => {
    expect(loadEnvironment({})).toEqual({
      nodeEnv: 'development',
      port: 3001,
      frontendOrigins: ['http://localhost:3000'],
    });
  });

  it('supports multiple frontend origins', () => {
    expect(
      loadEnvironment({
        FRONTEND_ORIGIN: 'http://localhost:3000, https://parkmate.example',
      }).frontendOrigins,
    ).toEqual(['http://localhost:3000', 'https://parkmate.example']);
  });

  it('fails closed for incomplete production configuration', () => {
    expect(() => loadEnvironment({ NODE_ENV: 'production' })).toThrow(
      'Missing production environment variables: DATABASE_URL, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, JWT_SECRET',
    );
  });

  it('refuses a production server with no JWT signing key', () => {
    expect(() =>
      loadEnvironment({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://localhost/test',
        STRIPE_SECRET_KEY: 'sk_test_example',
        STRIPE_WEBHOOK_SECRET: 'whsec_example',
      }),
    ).toThrow('Missing production environment variables: JWT_SECRET');
  });

  it('accepts restricted Stripe keys', () => {
    expect(
      loadEnvironment({
        STRIPE_SECRET_KEY: 'rk_test_example',
        STRIPE_WEBHOOK_SECRET: 'whsec_example',
      }).nodeEnv,
    ).toBe('development');
  });
});
