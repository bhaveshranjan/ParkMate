import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DateTime } from 'luxon';
import { AppModule } from './../src/app.module.js';
import { DatabaseService } from './../src/database/database.service.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;
  let database: DatabaseService | undefined;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    database = app.get(DatabaseService);
  });

  it('/api (GET)', () => {
    return request(app.getHttpServer())
      .get('/api')
      .expect(200)
      .expect('Hello World!');
  });

  it('/api/health (GET)', () => {
    return request(app.getHttpServer())
      .get('/api/health')
      .expect(200)
      .expect({ status: 'ok', database: 'up' });
  });

  it('supports protected host listing creation and publishing', async () => {
    const host = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: `phase2-test-host-${Date.now()}@example.com`,
        password: 'host-password-123',
        displayName: 'Phase 2 Host',
        role: 'HOST',
      })
      .expect(201);

    const token = host.body.accessToken;
    const created = await request(app.getHttpServer())
      .post('/api/spaces')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Phase 2 Apartment Space',
        description: 'A test apartment parking space',
        spaceType: 'APARTMENT',
        addressLine1: '1 Test Street',
        city: 'Berlin',
        postalCode: '10115',
        countryCode: 'DE',
        timezone: 'Europe/Berlin',
        latitude: 52.52,
        longitude: 13.405,
        hourlyRateMinor: 500,
      })
      .expect(201);

    const spaceId = created.body.id;
    await request(app.getHttpServer())
      .get(`/api/spaces/${spaceId}`)
      .expect(404);

    await request(app.getHttpServer())
      .post(`/api/spaces/${spaceId}/publish`)
      .set('Authorization', `Bearer ${token}`)
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/spaces/${spaceId}`)
      .expect(200)
      .expect(({ body }) => {
        expect(body.spaceType).toBe('APARTMENT');
        expect(body.status).toBe('PUBLISHED');
      });
  });

  it('prevents drivers from creating listings', async () => {
    const driver = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: `phase2-test-driver-${Date.now()}@example.com`,
        password: 'driver-password-123',
        displayName: 'Phase 2 Driver',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/spaces')
      .set('Authorization', `Bearer ${driver.body.accessToken}`)
      .send({
        name: 'Should Not Be Created',
        spaceType: 'OFFICE',
        addressLine1: '1 Test Street',
        city: 'Berlin',
        postalCode: '10115',
        countryCode: 'DE',
        timezone: 'Europe/Berlin',
        latitude: 52.52,
        longitude: 13.405,
        hourlyRateMinor: 500,
      })
      .expect(403);
  });

  it('creates idempotent holds, blocks overlaps, and restores time after cancellation', async () => {
    const suffix = Date.now();
    const bookingStart = DateTime.now()
      .setZone('Europe/Berlin')
      .plus({ days: 1 })
      .startOf('day')
      .set({ hour: 10, minute: 0 });
    const bookingEnd = bookingStart.plus({ minutes: 20 });
    const host = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: `phase3-test-host-${suffix}@example.com`,
        password: 'host-password-123',
        displayName: 'Phase 3 Host',
        role: 'HOST',
      })
      .expect(201);
    const driver = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: `phase3-test-driver-${suffix}@example.com`,
        password: 'driver-password-123',
        displayName: 'Phase 3 Driver',
      })
      .expect(201);

    const created = await request(app.getHttpServer())
      .post('/api/spaces')
      .set('Authorization', `Bearer ${host.body.accessToken}`)
      .send({
        name: 'Phase 3 Office Space',
        spaceType: 'OFFICE',
        addressLine1: '2 Test Street',
        city: 'Berlin',
        postalCode: '10115',
        countryCode: 'DE',
        timezone: 'Europe/Berlin',
        latitude: 52.52,
        longitude: 13.405,
        hourlyRateMinor: 500,
      })
      .expect(201);
    const spaceId = created.body.id;

    await request(app.getHttpServer())
      .post(`/api/spaces/${spaceId}/publish`)
      .set('Authorization', `Bearer ${host.body.accessToken}`)
      .expect(201);
    await database!.query(
      `INSERT INTO availability_windows (parking_space_id, weekday, start_local, end_local)
       VALUES ($1, $2, '09:00', '17:00')`,
      [spaceId, bookingStart.weekday],
    );

    const firstHold = await request(app.getHttpServer())
      .post('/api/reservations/holds')
      .set('Authorization', `Bearer ${driver.body.accessToken}`)
      .set('Idempotency-Key', 'phase3-hold-1')
      .send({
        spaceId,
        startAt: bookingStart.toUTC().toISO()!,
        endAt: bookingEnd.toUTC().toISO()!,
      })
      .expect(201);

    expect(firstHold.body.status).toBe('CONFIRMED');
    expect(firstHold.body.priceMinor).toBe(0);

    const retry = await request(app.getHttpServer())
      .post('/api/reservations/holds')
      .set('Authorization', `Bearer ${driver.body.accessToken}`)
      .set('Idempotency-Key', 'phase3-hold-1')
      .send({
        spaceId,
        startAt: bookingStart.toUTC().toISO()!,
        endAt: bookingEnd.toUTC().toISO()!,
      })
      .expect(201);
    expect(retry.body.id).toBe(firstHold.body.id);

    await request(app.getHttpServer())
      .post(`/api/reservations/${firstHold.body.id}/payment-intent`)
      .set('Authorization', `Bearer ${driver.body.accessToken}`)
      .expect(409);

    await request(app.getHttpServer())
      .post('/api/reservations/holds')
      .set('Authorization', `Bearer ${driver.body.accessToken}`)
      .send({
        spaceId,
        startAt: bookingStart.plus({ minutes: 10 }).toUTC().toISO()!,
        endAt: bookingEnd.plus({ minutes: 10 }).toUTC().toISO()!,
      })
      .expect(409);

    await request(app.getHttpServer())
      .post(`/api/reservations/${firstHold.body.id}/cancel`)
      .set('Authorization', `Bearer ${driver.body.accessToken}`)
      .expect(201)
      .expect(({ body }) => expect(body.status).toBe('CANCELLED'));

    await request(app.getHttpServer())
      .post('/api/reservations/holds')
      .set('Authorization', `Bearer ${driver.body.accessToken}`)
      .send({
        spaceId,
        startAt: bookingStart.plus({ minutes: 10 }).toUTC().toISO()!,
        endAt: bookingEnd.plus({ minutes: 10 }).toUTC().toISO()!,
      })
      .expect(201);
  });

  afterEach(async () => {
    if (database) {
      await database.query(`
      DELETE FROM reservations
      WHERE driver_id IN (SELECT id FROM users WHERE email LIKE 'phase%-test-%')
         OR parking_space_id IN (
           SELECT id FROM parking_spaces
           WHERE owner_id IN (SELECT id FROM users WHERE email LIKE 'phase%-test-%')
         )
      `);
      await database.query(`
      DELETE FROM parking_spaces
      WHERE owner_id IN (SELECT id FROM users WHERE email LIKE 'phase%-test-%')
      `);
      await database.query("DELETE FROM users WHERE email LIKE 'phase%-test-%'");
    }
    await app.close();
  });
});
