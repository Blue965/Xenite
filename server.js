/**
 * backend/server.js — Serveur Express principal
 * BotForge — Discord Bot Builder No-Code
 */
require('dotenv').config();

const express        = require('express');
const session        = require('express-session');
const passport       = require('passport');
const DiscordStrategy = require('passport-discord').Strategy;
const helmet         = require('helmet');
const cors           = require('cors');
const rateLimit      = require('express-rate-limit');
const path           = require('path');
const { User }       = require('./models/database');

const app  = express();
const PORT = process.env.PORT || 3000;

// ── Passport : Discord Strategy ───────────────────────────
passport.use(new DiscordStrategy(
  {
    clientID:     process.env.DISCORD_CLIENT_ID,
    clientSecret: process.env.DISCORD_CLIENT_SECRET,
    callbackURL:  process.env.DISCORD_CALLBACK_URL,
    scope:        ['identify', 'email'],
  },
  async (accessToken, refreshToken, profile, done) => {
    try {
      const user = User.upsert(profile, { accessToken, refreshToken });
      return done(null, user);
    } catch (err) {
      return done(err, null);
    }
  }
));

passport.serializeUser((user, done) => done(null, user.discord_id));
passport.deserializeUser((discordId, done) => {
  const user = User.findById(discordId);
  done(null, user || false);
});

// ── Security middlewares ───────────────────────────────────
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc:  ["'self'", "'unsafe-inline'", 'https://www.google.com', 'https://www.gstatic.com', 'https://cdn.jsdelivr.net'],
      styleSrc:   ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdn.jsdelivr.net'],
      fontSrc:    ["'self'", 'https://fonts.gstatic.com', 'https://cdn.jsdelivr.net'],
      frameSrc:   ["'self'", 'https://www.google.com'],
      imgSrc:     ["'self'", 'data:', 'https://cdn.discordapp.com', 'https://media.discordapp.net'],
      connectSrc: ["'self'"],
    },
  },
}));

app.use(cors({ origin: process.env.APP_URL || 'http://localhost:3000', credentials: true }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// Session
app.use(session({
  secret:            process.env.SESSION_SECRET || 'dev_secret_change_in_prod',
  resave:            false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure:   process.env.NODE_ENV === 'production',
    maxAge:   7 * 24 * 60 * 60 * 1000, // 7 jours
    sameSite: 'lax',
  },
}));

app.use(passport.initialize());
app.use(passport.session());

// Rate limiting
app.use('/auth', rateLimit({ windowMs: 15 * 60 * 1000, max: 30 }));
app.use('/api',  rateLimit({ windowMs: 60 * 1000,       max: 100 }));

// ── Static files ───────────────────────────────────────────
app.use(express.static(path.join(__dirname, '..', 'frontend')));

// ── Routes ─────────────────────────────────────────────────
app.use('/auth', require('./routes/auth'));
app.use('/api/bots', require('./routes/bots'));

// ── Page routes ────────────────────────────────────────────
const sendPage = (page) => (req, res) =>
  res.sendFile(path.join(__dirname, '..', 'frontend', 'pages', page));

app.get('/',          sendPage('login.html'));
app.get('/dashboard', requireAuth, sendPage('dashboard.html'));
app.get('/editor/:id', requireAuth, sendPage('editor.html'));

// ── Config publique ────────────────────────────────────────
app.get('/config.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript');
  res.send(`window.APP_CONFIG = {
    recaptchaSiteKey: ${JSON.stringify(process.env.RECAPTCHA_SITE_KEY || '')},
    discordLoginUrl:  '/auth/discord',
  };`);
});

// ── Health ─────────────────────────────────────────────────
app.get('/health', (req, res) => res.json({ ok: true, uptime: process.uptime() }));

// ── Auth guard ─────────────────────────────────────────────
function requireAuth(req, res, next) {
  if (req.isAuthenticated()) return next();
  res.redirect('/?error=login_required');
}

// ── 404 / Error ────────────────────────────────────────────
app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => {
  console.error('[Error]', err.message);
  res.status(err.status || 500).json({ error: err.message || 'Erreur serveur' });
});

// ── Start ──────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`
  ╔══════════════════════════════════════╗
  ║  🤖 BotForge — Discord Bot Builder  ║
  ║  http://localhost:${PORT}               ║
  ╚══════════════════════════════════════╝
  `);
});

module.exports = app;
