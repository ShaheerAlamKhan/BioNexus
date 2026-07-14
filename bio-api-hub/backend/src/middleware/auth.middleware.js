const jwt = require('jsonwebtoken');
const winston = require('winston');

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  defaultMeta: { service: 'auth-middleware' }
});

/**
 * Verify JWT token
 */
const verifyToken = (token) => {
  try {
    return jwt.verify(token, process.env.JWT_SECRET || 'default-secret');
  } catch (error) {
    logger.warn('Invalid token', { error: error.message });
    return null;
  }
};

/**
 * Extract token from request
 */
const extractToken = (req) => {
  // Check Authorization header
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7);
  }

  // Check query parameter
  if (req.query.token) {
    return req.query.token;
  }

  // Check cookies
  if (req.cookies && req.cookies.token) {
    return req.cookies.token;
  }

  return null;
};

/**
 * Required authentication middleware
 */
const required = (req, res, next) => {
  const token = extractToken(req);

  if (!token) {
    return res.status(401).json({
      error: 'Authentication required',
      message: 'No token provided'
    });
  }

  const decoded = verifyToken(token);
  if (!decoded) {
    return res.status(401).json({
      error: 'Authentication failed',
      message: 'Invalid or expired token'
    });
  }

  // Attach user info to request
  req.user = decoded;
  logger.info('Authenticated request', { 
    userId: decoded.id, 
    path: req.path 
  });

  next();
};

/**
 * Optional authentication middleware
 */
const optional = (req, res, next) => {
  const token = extractToken(req);

  if (token) {
    const decoded = verifyToken(token);
    if (decoded) {
      req.user = decoded;
      logger.info('Authenticated request (optional)', { 
        userId: decoded.id, 
        path: req.path 
      });
    }
  }

  next();
};

/**
 * Generate JWT token
 */
const generateToken = (payload, expiresIn = process.env.JWT_EXPIRY || '7d') => {
  return jwt.sign(
    payload,
    process.env.JWT_SECRET || 'default-secret',
    { expiresIn }
  );
};

/**
 * Role-based access control middleware
 */
const requireRole = (roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required',
        message: 'User not authenticated'
      });
    }

    const requiredRoles = Array.isArray(roles) ? roles : [roles];
    const userRoles = req.user.roles || [];
    const hasRole = requiredRoles.some(role => userRoles.includes(role));

    if (!hasRole) {
      logger.warn('Access denied - insufficient role', {
        userId: req.user.id,
        userRoles,
         requiredRoles,
        path: req.path
      });

      return res.status(403).json({
        error: 'Access denied',
        message: 'Insufficient permissions'
      });
    }

    next();
  };
};

/**
 * API Key authentication middleware
 */
const apiKey = (req, res, next) => {
  const apiKey = req.headers['x-api-key'] || req.query.apiKey;

  if (!apiKey) {
    return res.status(401).json({
      error: 'Authentication required',
      message: 'API key not provided'
    });
  }

  // In a real application, validate against database
  // For now, check against environment variable
  const validApiKeys = (process.env.VALID_API_KEYS || '').split(',');
  
  if (!validApiKeys.includes(apiKey)) {
    logger.warn('Invalid API key attempt', { 
      apiKey: apiKey.substring(0, 8) + '...',
      path: req.path,
      ip: req.ip
    });

    return res.status(401).json({
      error: 'Authentication failed',
      message: 'Invalid API key'
    });
  }

  // Attach API key info to request
  req.apiKey = {
    key: apiKey,
    type: 'api-key'
  };

  logger.info('API key authenticated request', { 
    path: req.path,
    apiKeyPrefix: apiKey.substring(0, 8) + '...'
  });

  next();
};

module.exports = {
  required,
  optional,
  generateToken,
  requireRole,
  apiKey,
  verifyToken
}; 