import request from 'supertest';
import { E2eTestContext, setupE2eApp } from './utils/e2e-setup';

describe('Messages E2E', () => {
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
    const payload = {
      username,
      displayName: username,
      email,
      password: 'password123',
    };

    const response = await request(ctx.app.getHttpServer())
      .post('/auth/register')
      .send(payload)
      .expect(201);

    return response.body;
  };

  it('creates messages and walks through cursor pagination', async () => {
    const sender = await registerUser(
      'alice-messages',
      'alice-msg@example.com',
    );
    const recipient = await registerUser('bob-messages', 'bob-msg@example.com');

    const token = sender.accessToken;

    const conversation = await request(ctx.app.getHttpServer())
      .post('/conversations')
      .set('Authorization', `Bearer ${token}`)
      .send({ participantId: recipient.user.id })
      .expect(201);

    const conversationId = conversation.body.id;

    const sendMessage = (content: string) =>
      request(ctx.app.getHttpServer())
        .post(`/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${token}`)
        .send({ content })
        .expect(201);

    await sendMessage('first message');
    await sendMessage('second message');
    await sendMessage('third message');

    const firstPage = await request(ctx.app.getHttpServer())
      .get(`/conversations/${conversationId}/messages`)
      .set('Authorization', `Bearer ${token}`)
      .query({ limit: 2 })
      .expect(200);

    expect(Array.isArray(firstPage.body.items)).toBe(true);
    expect(firstPage.body.items).toHaveLength(2);
    expect(firstPage.body.items.map((item: any) => item.content)).toEqual([
      'second message',
      'third message',
    ]);
    expect(firstPage.body.hasMore).toBe(true);
    expect(typeof firstPage.body.nextCursor).toBe('string');

    const nextCursor = firstPage.body.nextCursor;

    const secondPage = await request(ctx.app.getHttpServer())
      .get(`/conversations/${conversationId}/messages`)
      .set('Authorization', `Bearer ${token}`)
      .query({ cursor: nextCursor })
      .expect(200);

    expect(secondPage.body.items).toHaveLength(1);
    expect(secondPage.body.items[0].content).toBe('first message');
    expect(secondPage.body.hasMore).toBe(false);
    expect(secondPage.body.nextCursor).toBeUndefined();
  });

  it('prevents reading history without authentication', async () => {
    await request(ctx.app.getHttpServer())
      .get('/conversations/any/messages')
      .expect(401);
  });
});
