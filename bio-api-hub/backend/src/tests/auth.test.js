const request = require('supertest');
const { app } = require('../app');
const { initializeDatabase, getDB, closeDatabase } = require('../utils/database');

describe('Auth routes', () => {
  beforeAll(async () => {
    await initializeDatabase();
    // Clean users table
    const db = getDB();
    await db('users').del();
  });

  afterAll(async () => {
    await closeDatabase();
  });

  it('registers and logs in a user', async () => {
    const email = `user${Date.now()}@test.com`;

    const reg = await request(app)
      .post('/api/v1/auth/register')
      .send({ email, password: 'password123', name: 'Test User' })
      .expect(200);

    expect(reg.body.success).toBe(true);
    expect(reg.body.user.email).toBe(email);

    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'password123' })
      .expect(200);

    expect(login.body.success).toBe(true);
    expect(login.body.token).toBeTruthy();

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login.body.token}`)
      .expect(200);

    expect(me.body.success).toBe(true);
    expect(me.body.user.email).toBe(email);
  });
});


