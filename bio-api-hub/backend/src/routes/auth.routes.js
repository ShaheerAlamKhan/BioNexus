const express = require('express');
const { body, validationResult } = require('express-validator');
const authService = require('../services/auth.service');
const authMiddleware = require('../middleware/auth.middleware');
const { asyncHandler } = require('../middleware/error.middleware');

const router = express.Router();

router.post('/register',
  [
    body('email').isEmail(),
    body('password').isLength({ min: 8 }),
    body('name').optional().isString()
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { email, password, name } = req.body;
    const user = await authService.register({ email, password, name });
    res.json({ success: true, user: { id: user.id, email: user.email, name: user.name, roles: user.roles } });
  })
);

router.post('/login',
  [
    body('email').isEmail(),
    body('password').notEmpty()
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { email, password } = req.body;
    const { token, user } = await authService.login({ email, password });
    res.json({ success: true, token, user: { id: user.id, email: user.email, name: user.name, roles: user.roles } });
  })
);

router.get('/me', authMiddleware.required, asyncHandler(async (req, res) => {
  const user = await authService.getById(req.user.id);
  res.json({ success: true, user: { id: user.id, email: user.email, name: user.name, roles: user.roles } });
}));

module.exports = router;


