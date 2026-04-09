/**
 * backend/routes/auth.js
 * Discord OAuth2 + reCAPTCHA verification
 */
const express  = require('express');
const passport = require('passport');
const axios    = require('axios');
const router   = express.Router();

// ── reCAPTCHA verify ──────────────────────────────────────
router.post('/verify-recaptcha', async (req, res) => {
  const { token } = req.body;
  if (!token) return res.status(400).json({ success: false, error: 'Token manquant' });

  try {
    const { data } = await axios.post(
      'https://www.google.com/recaptcha/api/siteverify',
      null,
      {
        params: {
          secret:   process.env.RECAPTCHA_SECRET_KEY,
          response: token,
          remoteip: req.ip,
        },
      }
    );

    if (!data.success) {
      return res.status(400).json({ success: false, error: 'reCAPTCHA invalide' });
    }

    // Marquer la session comme vérifiée
    req.session.recaptchaVerified = true;
    req.session.recaptchaAt       = Date.now();
    res.json({ success: true });
  } catch (err) {
    console.error('[reCAPTCHA]', err.message);
    res.status(500).json({ success: false, error: 'Erreur serveur reCAPTCHA' });
  }
});

// ── Discord OAuth login ────────────────────────────────────
router.get('/discord',
  (req, res, next) => {
    // Vérifier que reCAPTCHA a été validé (dans les 10 min)
    const verified = req.session.recaptchaVerified;
    const age      = Date.now() - (req.session.recaptchaAt || 0);
    if (!verified || age > 10 * 60 * 1000) {
      return res.redirect('/?error=recaptcha_required');
    }
    next();
  },
  passport.authenticate('discord', { scope: ['identify', 'email'] })
);

// ── Discord OAuth callback ────────────────────────────────
router.get('/discord/callback',
  passport.authenticate('discord', {
    failureRedirect: '/?error=auth_failed',
    failureMessage:  true,
  }),
  (req, res) => {
    // Succès : aller au dashboard
    res.redirect('/dashboard');
  }
);

// ── Logout ────────────────────────────────────────────────
router.get('/logout', (req, res, next) => {
  req.logout(err => {
    if (err) return next(err);
    req.session.destroy();
    res.redirect('/');
  });
});

// ── Session status ─────────────────────────────────────────
router.get('/me', (req, res) => {
  if (!req.isAuthenticated()) return res.status(401).json({ authenticated: false });
  const { discord_id, username, discriminator, avatar, email } = req.user;
  res.json({
    authenticated: true,
    user: { discord_id, username, discriminator, avatar, email },
  });
});

module.exports = router;
