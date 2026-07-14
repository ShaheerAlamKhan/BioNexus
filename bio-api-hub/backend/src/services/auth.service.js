const bcrypt = require('bcryptjs');
const { getDB } = require('../utils/database');
const { generateToken } = require('../middleware/auth.middleware');

class AuthService {
  async register({ email, password, name }) {
    const db = getDB();
    const existing = await db('users').where({ email }).first();
    if (existing) {
      const error = new Error('Email already registered');
      error.status = 409;
      throw error;
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const [user] = await db('users')
      .insert({ email, password_hash: passwordHash, name, roles: [] })
      .returning(['id', 'email', 'name', 'roles']);
    return user;
  }

  async login({ email, password }) {
    const db = getDB();
    const user = await db('users').where({ email }).first();
    if (!user) {
      const error = new Error('Invalid credentials');
      error.status = 401;
      throw error;
    }
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      const error = new Error('Invalid credentials');
      error.status = 401;
      throw error;
    }
    const token = generateToken({ id: user.id, email: user.email, roles: user.roles || [] });
    return { token, user };
  }

  async getById(id) {
    const db = getDB();
    return db('users').where({ id }).first();
  }
}

module.exports = new AuthService();


