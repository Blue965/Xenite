/**
 * backend/routes/bots.js
 * CRUD bots, modules, export
 */
const express  = require('express');
const axios    = require('axios');
const archiver = require('archiver');
const { Bot }  = require('../models/database');
const { generateBotCode } = require('../utils/codeExporter');
const router   = express.Router();

// ── Auth middleware ────────────────────────────────────────
function requireAuth(req, res, next) {
  if (req.isAuthenticated()) return next();
  res.status(401).json({ error: 'Non authentifié' });
}
router.use(requireAuth);

// ── GET /bots — liste des bots de l'utilisateur ───────────
router.get('/', (req, res) => {
  try {
    const bots = Bot.findAllByOwner(req.user.discord_id);
    res.json({ bots });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /bots/add — ajouter un bot via token ──────────────
router.post('/add', async (req, res) => {
  const { token } = req.body;
  if (!token || typeof token !== 'string' || token.length < 50) {
    return res.status(400).json({ error: 'Token Discord invalide' });
  }

  try {
    // Valider le token en appelant l'API Discord
    const { data: botInfo } = await axios.get('https://discord.com/api/v10/users/@me', {
      headers: { Authorization: `Bot ${token}` },
      timeout: 8000,
    });

    // Vérifier que c'est bien un bot
    if (!botInfo.bot) {
      return res.status(400).json({ error: 'Ce token n\'appartient pas à un bot' });
    }

    const avatar = botInfo.avatar
      ? `https://cdn.discordapp.com/avatars/${botInfo.id}/${botInfo.avatar}.png`
      : null;

    const bot = Bot.create({
      ownerId:  req.user.discord_id,
      name:     botInfo.username,
      avatar,
      token,
      clientId: botInfo.id,
    });

    res.status(201).json({ success: true, bot });
  } catch (err) {
    if (err.response?.status === 401) {
      return res.status(400).json({ error: 'Token Discord invalide ou expiré' });
    }
    console.error('[Bot Add]', err.message);
    res.status(500).json({ error: 'Erreur lors de la validation du token' });
  }
});

// ── GET /bots/:id — détail d'un bot ───────────────────────
router.get('/:id', (req, res) => {
  const bot = Bot.findOne(req.params.id, req.user.discord_id);
  if (!bot) return res.status(404).json({ error: 'Bot non trouvé' });
  // Ne pas exposer le token
  const { token: _, token_enc: __, ...safe } = bot;
  res.json({ bot: safe });
});

// ── PUT /bots/:id/modules — sauvegarder les modules ───────
router.put('/:id/modules', (req, res) => {
  const { modules, config } = req.body;
  if (!Array.isArray(modules)) {
    return res.status(400).json({ error: 'modules doit être un tableau' });
  }

  const bot = Bot.findOne(req.params.id, req.user.discord_id);
  if (!bot) return res.status(404).json({ error: 'Bot non trouvé' });

  try {
    Bot.updateModules(req.params.id, req.user.discord_id, modules, config || {});
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── DELETE /bots/:id — supprimer un bot ───────────────────
router.delete('/:id', (req, res) => {
  const bot = Bot.findOne(req.params.id, req.user.discord_id);
  if (!bot) return res.status(404).json({ error: 'Bot non trouvé' });

  Bot.delete(req.params.id, req.user.discord_id);
  res.json({ success: true });
});

// ── POST /bots/:id/export — générer le code Discord.js ────
router.post('/:id/export', async (req, res) => {
  const bot = Bot.findOne(req.params.id, req.user.discord_id);
  if (!bot) return res.status(404).json({ error: 'Bot non trouvé' });

  try {
    const { format } = req.body; // 'zip' | 'json'
    const files = generateBotCode(bot);

    if (format === 'json') {
      return res.json({ success: true, files });
    }

    // ZIP
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${bot.name.replace(/\s+/g, '_')}_bot.zip"`);

    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.pipe(res);

    for (const [filename, content] of Object.entries(files)) {
      archive.append(content, { name: filename });
    }

    await archive.finalize();
  } catch (err) {
    console.error('[Export]', err.message);
    if (!res.headersSent) res.status(500).json({ error: err.message });
  }
});

// ── POST /bots/:id/test — simulation live ─────────────────
router.post('/:id/test', async (req, res) => {
  const bot = Bot.findOne(req.params.id, req.user.discord_id);
  if (!bot) return res.status(404).json({ error: 'Bot non trouvé' });

  const { message, variables } = req.body;
  const results = [];

  for (const mod of bot.modules) {
    if (!mod.enabled) continue;

    if (mod.type === 'commands') {
      for (const cmd of (mod.commands || [])) {
        const prefix = bot.config?.prefix || '!';
        if (message?.startsWith(prefix + cmd.trigger)) {
          results.push({
            module:   'Commandes',
            matched:  cmd.trigger,
            response: resolveVars(cmd.response, variables || {}),
          });
        }
      }
    }

    if (mod.type === 'reactions') {
      for (const rule of (mod.rules || [])) {
        if (message?.toLowerCase().includes(rule.keyword.toLowerCase())) {
          results.push({
            module:   'Réactions',
            matched:  rule.keyword,
            response: resolveVars(rule.response, variables || {}),
          });
        }
      }
    }
  }

  if (results.length === 0) {
    results.push({ module: 'Système', matched: null, response: 'Aucune commande correspondante.' });
  }

  res.json({ success: true, results });
});

// ── Helpers ────────────────────────────────────────────────
function resolveVars(text, vars) {
  return (text || '')
    .replace(/\{user\}/g,   vars.user   || '@User')
    .replace(/\{server\}/g, vars.server || 'Mon Serveur')
    .replace(/\{time\}/g,   new Date().toLocaleTimeString('fr-FR'));
}

module.exports = router;
