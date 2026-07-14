const rateLimit = require('express-rate-limit');
const winston = require('winston');

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  defaultMeta: { service: 'rate-limit' }
});

/**
 * Default rate limiter
 */
const defaultLimiter = rateLimit({
  windowMs: parseInt(process.env.API_RATE_WINDOW_MS) || 15 * 60 * 1000, // 15 minutes
  max: parseInt(process.env.API_RATE_LIMIT) || 100, // limit each IP to 100 requests per windowMs
  message: {
    error: 'Too many requests',
    message: 'Please try again later',
    retryAfter: 900 // seconds
  },
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers
  handler: (req, res) => {
    logger.warn('Rate limit exceeded', {
      ip: req.ip,
      path: req.path,
      userId: req.user?.id
    });
    res.status(429).json({
      error: 'Too many requests',
      message: 'Rate limit exceeded. Please try again later.',
      retryAfter: 900
    });
  }
});

/**
 * Strict rate limiter for sensitive endpoints
 */
const strictLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 10, // limit each IP to 10 requests per windowMs
  skipSuccessfulRequests: false,
  message: {
    error: 'Too many requests',
    message: 'Rate limit exceeded for this endpoint',
    retryAfter: 300
  }
});

/**
 * Batch operation rate limiter
 */
const batchLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 20, // limit each IP to 20 batch requests per hour
  skipSuccessfulRequests: false,
  message: {
    error: 'Batch operation limit exceeded',
    message: 'Too many batch operations. Please try again later.',
    retryAfter: 3600
  }
});

/**
 * Create custom rate limiter
 */
const createLimiter = (options) => {
  return rateLimit({
    windowMs: options.windowMs || 15 * 60 * 1000,
    max: options.max || 100,
    message: options.message || {
      error: 'Too many requests',
      message: 'Please try again later'
    },
    ...options
  });
};

/**
 * Dynamic rate limiter based on user tier
 */
const dynamicLimiter = (req, res, next) => {
  // Determine rate limit based on user tier
  let maxRequests = 100; // default for anonymous users
  let windowMs = 15 * 60 * 1000; // 15 minutes

  if (req.user) {
    switch (req.user.tier) {
      case 'premium':
        maxRequests = 1000;
        windowMs = 15 * 60 * 1000;
        break;
      case 'pro':
        maxRequests = 500;
        windowMs = 15 * 60 * 1000;
        break;
      case 'basic':
        maxRequests = 200;
        windowMs = 15 * 60 * 1000;
        break;
      default:
        maxRequests = 150;
    }
  } else if (req.apiKey) {
    // API key users get higher limits
    maxRequests = 500;
    windowMs = 60 * 60 * 1000; // 1 hour
  }

  const limiter = createLimiter({
    windowMs,
    max: maxRequests,
    keyGenerator: (req) => {
      // Use user ID if authenticated, otherwise use IP
      if (req.user) return `user:${req.user.id}`;
      if (req.apiKey) return `apikey:${req.apiKey.key}`;
      return req.ip;
    },
    handler: (req, res) => {
      const identifier = req.user ? `user:${req.user.id}` : req.ip;
      logger.warn('Dynamic rate limit exceeded', {
        identifier,
        tier: req.user?.tier || 'anonymous',
        path: req.path
      });
      res.status(429).json({
        error: 'Rate limit exceeded',
        message: `You have exceeded the ${maxRequests} requests per ${windowMs / 1000 / 60} minutes limit`,
        limit: maxRequests,
        windowMs,
        retryAfter: windowMs / 1000
      });
    }
  });

  limiter(req, res, next);
};

/**
 * Skip rate limiting for certain conditions
 */
const skipRateLimit = (req) => {
  // Skip for health checks
  if (req.path === '/health') return true;
  
  // Skip for admin users
  if (req.user && req.user.roles && req.user.roles.includes('admin')) return true;
  
  // Skip for whitelisted IPs (if configured)
  const whitelistedIPs = (process.env.RATE_LIMIT_WHITELIST_IPS || '').split(',');
  if (whitelistedIPs.includes(req.ip)) return true;
  
  return false;
};

/**
 * Main rate limit middleware
 */
const rateLimitMiddleware = (req, res, next) => {
  if (skipRateLimit(req)) {
    return next();
  }
  
  // Use dynamic limiter by default
  dynamicLimiter(req, res, next);
};

module.exports = rateLimitMiddleware;
module.exports.strict = strictLimiter;
module.exports.batch = batchLimiter;
module.exports.createLimiter = createLimiter;
module.exports.default = defaultLimiter; 