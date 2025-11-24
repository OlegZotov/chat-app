import request from 'supertest';
import { E2eTestContext, setupE2eApp } from './utils/e2e-setup';

describe('Conversations E2E', () => {
  let ctx: E2eTestContext;

  beforeAll(async () => {
    ctx = await setupE2eApp();
  });

  afterAll(async () => {
    await ctx.connection.dropDatabase();
    await ctx.connection.close();
    await ctx.app.close();
  });

  const registerUser = async (username: string, email: string) => {
    const suffix = Math.random().toString(36).slice(2, 8);
    const generatedUsername = `${username}-${suffix}`;
    const generatedEmail = (() => {
      const [local, domain] = email.split('@');
      return `${local}-${suffix}@${domain}`;
    })();

    const payload = {
      username: generatedUsername,
      displayName: username,
      email: generatedEmail,
      password: 'password123',
    };

    const response = await request(ctx.app.getHttpServer())
      .post('/auth/register')
      .send(payload)
      .expect(201);

    return response.body;
  };

  it('allows creating and fetching a one-on-one conversation', async () => {
    const firstUser = await registerUser(
      'conversation-a',
      'conv-a@example.com',
    );
    const secondUser = await registerUser(
      'conversation-b',
      'conv-b@example.com',
    );

    const login = await request(ctx.app.getHttpServer())
      .post('/auth/login')
      .send({ username: firstUser.user.username, password: 'password123' })
      .expect(200);

    const token = login.body.accessToken;

    const created = await request(ctx.app.getHttpServer())
      .post('/conversations')
      .set('Authorization', `Bearer ${token}`)
      .send({ participantId: secondUser.user.id })
      .expect(201);

    expect(created.body.participants).toHaveLength(2);

    const list = await request(ctx.app.getHttpServer())
      .get('/conversations')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(list.body).toHaveLength(1);
    expect(list.body[0].id).toBe(created.body.id);

    const detail = await request(ctx.app.getHttpServer())
      .get(`/conversations/${created.body.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(detail.body.id).toBe(created.body.id);
  });

  it('rejects fetching conversations without authentication', async () => {
    await request(ctx.app.getHttpServer()).get('/conversations').expect(401);
  });

  it('rejects creating a conversation without authentication', async () => {
    await request(ctx.app.getHttpServer())
      .post('/conversations')
      .send({ participantId: 'random' })
      .expect(401);
  });

  it('prevents fetching a conversation when the user is not a participant', async () => {
    const firstUser = await registerUser(
      'conversation-c',
      'conv-c@example.com',
    );
    const secondUser = await registerUser(
      'conversation-d',
      'conv-d@example.com',
    );
    const outsider = await registerUser('conversation-e', 'conv-e@example.com');

    const login = await request(ctx.app.getHttpServer())
      .post('/auth/login')
      .send({ username: firstUser.user.username, password: 'password123' })
      .expect(200);

    const token = login.body.accessToken;

    const created = await request(ctx.app.getHttpServer())
      .post('/conversations')
      .set('Authorization', `Bearer ${token}`)
      .send({ participantId: secondUser.user.id })
      .expect(201);

    const secondLogin = await request(ctx.app.getHttpServer())
      .post('/auth/login')
      .send({ username: secondUser.user.username, password: 'password123' })
      .expect(200);

    await request(ctx.app.getHttpServer())
      .get(`/conversations/${created.body.id}`)
      .set('Authorization', `Bearer ${secondLogin.body.accessToken}`)
      .expect(200);

    const outsiderLogin = await request(ctx.app.getHttpServer())
      .post('/auth/login')
      .send({ username: outsider.user.username, password: 'password123' })
      .expect(200);

    await request(ctx.app.getHttpServer())
      .get(`/conversations/${created.body.id}`)
      .set('Authorization', `Bearer ${outsiderLogin.body.accessToken}`)
      .expect(403);
  });

  it('returns the same conversation when creating twice', async () => {
    const firstUser = await registerUser(
      'conversation-e',
      'conv-e@example.com',
    );
    const secondUser = await registerUser(
      'conversation-f',
      'conv-f@example.com',
    );

    const login = await request(ctx.app.getHttpServer())
      .post('/auth/login')
      .send({ username: firstUser.user.username, password: 'password123' })
      .expect(200);

    const token = login.body.accessToken;

    const firstCreation = await request(ctx.app.getHttpServer())
      .post('/conversations')
      .set('Authorization', `Bearer ${token}`)
      .send({ participantId: secondUser.user.id })
      .expect(201);

    const secondCreation = await request(ctx.app.getHttpServer())
      .post('/conversations')
      .set('Authorization', `Bearer ${token}`)
      .send({ participantId: secondUser.user.id })
      .expect(201);

    expect(secondCreation.body.id).toBe(firstCreation.body.id);
  });
});
