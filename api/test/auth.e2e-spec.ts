import request from 'supertest';
import { E2eTestContext, setupE2eApp } from './utils/e2e-setup';

describe('Auth E2E', () => {
  let ctx: E2eTestContext;

  beforeAll(async () => {
    ctx = await setupE2eApp();
  });

  afterAll(async () => {
    await ctx.connection.dropDatabase();
    await ctx.connection.close();
    await ctx.app.close();
  });

  it('registers, logs in, and fetches the current user', async () => {
    const suffix = Date.now().toString(36);
    const credentials = {
      username: `happy-auth-${suffix}`,
      displayName: 'Happy Auth',
      email: `happy-auth-${suffix}@example.com`,
      password: 'password123',
    };

    const registerResponse = await request(ctx.app.getHttpServer())
      .post('/auth/register')
      .send(credentials)
      .expect(201);

    expect(registerResponse.body).toHaveProperty('accessToken');
    expect(registerResponse.body.user.username).toBe(credentials.username);

    const loginResponse = await request(ctx.app.getHttpServer())
      .post('/auth/login')
      .send({ username: credentials.username, password: credentials.password })
      .expect(200);

    expect(loginResponse.body).toHaveProperty('accessToken');
    expect(loginResponse.body.user.email).toBe(credentials.email);

    const token = loginResponse.body.accessToken;

    await request(ctx.app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.username).toBe(credentials.username);
        expect(res.body.email).toBe(credentials.email);
      });
  });

  it('returns 401 when logging in with a wrong password', async () => {
    const suffix = Date.now().toString(36);
    const credentials = {
      username: `negative-auth-${suffix}`,
      displayName: 'Negative Auth',
      email: `negative-auth-${suffix}@example.com`,
      password: 'password123',
    };

    await request(ctx.app.getHttpServer())
      .post('/auth/register')
      .send(credentials)
      .expect(201);

    await request(ctx.app.getHttpServer())
      .post('/auth/login')
      .send({ username: credentials.username, password: 'wrong-password' })
      .expect(401);
  });

  it('returns 409 when registering twice with the same username', async () => {
    const suffix = Date.now().toString(36);
    const duplicate = {
      username: `duplicate-auth-${suffix}`,
      displayName: 'Duplicate Auth',
      email: `duplicate-auth-${suffix}@example.com`,
      password: 'password123',
    };

    await request(ctx.app.getHttpServer())
      .post('/auth/register')
      .send(duplicate)
      .expect(201);

    await request(ctx.app.getHttpServer())
      .post('/auth/register')
      .send(duplicate)
      .expect(409);
  });

  it('protects /auth/me when no token is present', async () => {
    await request(ctx.app.getHttpServer()).get('/auth/me').expect(401);
  });

  it('protects /auth/me when the token is invalid', async () => {
    await request(ctx.app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', 'Bearer invalid.token')
      .expect(401);
  });
});
