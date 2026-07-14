const knex = require('knex');
const winston = require('winston');

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  defaultMeta: { service: 'database' }
});

let db = null;

const initializeDatabase = async () => {
  try {
    const config = {
      client: 'pg',
      connection: process.env.DATABASE_URL || {
        host: process.env.DB_HOST || 'localhost',
        port: process.env.DB_PORT || 5432,
        user: process.env.DB_USER || 'bioapi',
        password: process.env.DB_PASSWORD || 'bioapi123',
        database: process.env.DB_NAME || 'bioapi_hub'
      },
      pool: {
        min: parseInt(process.env.DATABASE_POOL_MIN) || 2,
        max: parseInt(process.env.DATABASE_POOL_MAX) || 10
      },
      migrations: {
        directory: './migrations'
      },
      seeds: {
        directory: './seeds'
      }
    };

    db = knex(config);

    // Test database connection
    await db.raw('SELECT 1');
    logger.info('Database connection established');

    // Run migrations
    await runMigrations();

    return db;
  } catch (error) {
    logger.error('Failed to initialize database', error);
    throw error;
  }
};

const runMigrations = async () => {
  try {
    const migrations = await db.migrate.latest();
    if (migrations[1].length > 0) {
      logger.info(`Ran ${migrations[1].length} migrations:`, migrations[1]);
    } else {
      logger.info('Database is up to date');
    }
  } catch (error) {
    logger.error('Migration failed', error);
    throw error;
  }
};

const getDB = () => {
  if (!db) {
    throw new Error('Database not initialized. Call initializeDatabase() first.');
  }
  return db;
};

const closeDatabase = async () => {
  if (db) {
    await db.destroy();
    db = null;
    logger.info('Database connection closed');
  }
};

module.exports = {
  initializeDatabase,
  getDB,
  closeDatabase
}; 