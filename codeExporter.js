/**
 * backend/utils/codeExporter.js
 * Génère le code Discord.js complet à partir de la config d'un bot
 */

function generateBotCode(bot) {
  const files = {};
  const prefix = bot.config?.prefix || '!';
  const modules = bot.modules || [];

  // ── package.json ───────────────────────────────────────
  files['package.json'] = JSON.stringify({
    name:    bot.name.toLowerCase().replace(/\s+/g, '-') + '-bot',
    version: '1.0.0',
    description: `Bot Discord "${bot.name}" généré par BotForge`,
    main:    'index.js',
    scripts: { start: 'node index.js' },
    dependencies: {
      'discord.js': '^14.14.1',
      '@discordjs/voice': '^0.17.0',
      'dotenv': '^16.4.1',
    },
  }, null, 2);

  // ── .env ──────────────────────────────────────────────
  files['.env'] = `# ⚠️ Ne jamais partager ce fichier !
DISCORD_TOKEN=COLLE_TON_TOKEN_ICI
CLIENT_ID=${bot.client_id || 'TON_CLIENT_ID'}
PREFIX=${prefix}
`;

  // ── .gitignore ─────────────────────────────────────────
  files['.gitignore'] = `.env\nnode_modules/\n*.log\n`;

  // ── index.js ───────────────────────────────────────────
  files['index.js'] = generateIndexJs(bot, modules, prefix);

  // ── handlers/ ─────────────────────────────────────────
  files['handlers/commandHandler.js'] = generateCommandHandler(modules, prefix);
  files['handlers/reactionHandler.js'] = generateReactionHandler(modules);
  files['handlers/moderationHandler.js'] = generateModerationHandler(modules, prefix);

  // ── README.md ──────────────────────────────────────────
  files['README.md'] = generateReadme(bot, modules, prefix);

  return files;
}

// ── index.js ─────────────────────────────────────────────
function generateIndexJs(bot, modules, prefix) {
  const hasMusic = modules.some(m => m.type === 'music' && m.enabled);
  return `/**
 * ${bot.name} — Bot Discord
 * Généré automatiquement par BotForge
 * https://botforge.app
 */
require('dotenv').config();
const {
  Client, GatewayIntentBits, Partials,
  Collection, Events,
} = require('discord.js');

const commandHandler   = require('./handlers/commandHandler');
const reactionHandler  = require('./handlers/reactionHandler');
const moderationHandler = require('./handlers/moderationHandler');

// ── Client configuration ─────────────────────────────────
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildVoiceStates,
  ],
  partials: [Partials.Message, Partials.Channel],
});

client.commands = new Collection();

// ── Ready ─────────────────────────────────────────────────
client.once(Events.ClientReady, c => {
  console.log(\`✅ Connecté en tant que \${c.user.tag}\`);
  c.user.setActivity('Géré par BotForge', { type: 0 });
});

// ── Message Create ─────────────────────────────────────────
client.on(Events.MessageCreate, async message => {
  if (message.author.bot) return;

  // Traitement des commandes
  await commandHandler(client, message, '${prefix}');

  // Réactions automatiques
  await reactionHandler(client, message);
});

// ── Guild Member Add ───────────────────────────────────────
client.on(Events.GuildMemberAdd, async member => {
  await moderationHandler.onMemberJoin(client, member);
});

// ── Gestion des erreurs ────────────────────────────────────
client.on('error', err => console.error('[Client Error]', err));
process.on('unhandledRejection', err => console.error('[Unhandled Rejection]', err));

// ── Connexion ─────────────────────────────────────────────
client.login(process.env.DISCORD_TOKEN).catch(err => {
  console.error('❌ Impossible de se connecter:', err.message);
  process.exit(1);
});
`;
}

// ── commandHandler.js ─────────────────────────────────────
function generateCommandHandler(modules, prefix) {
  const cmdModule = modules.find(m => m.type === 'commands' && m.enabled);
  const commands  = cmdModule?.commands || [];

  const cmdCases = commands.map(cmd => `
  // ── Commande: ${cmd.trigger} ──
  if (command === '${cmd.trigger}') {
    const response = \`${cmd.response}\`
      .replace(/{user}/g,   message.author.username)
      .replace(/{server}/g, message.guild?.name || 'Serveur')
      .replace(/{time}/g,   new Date().toLocaleTimeString('fr-FR'));
    return message.reply(response);
  }`).join('\n');

  return `/**
 * handlers/commandHandler.js — Gestion des commandes texte
 */
module.exports = async function commandHandler(client, message, prefix) {
  if (!message.content.startsWith(prefix)) return;

  const args    = message.content.slice(prefix.length).trim().split(/\\s+/);
  const command = args.shift().toLowerCase();

  ${cmdCases || '  // Aucune commande configurée'}

  // Commande help générique
  if (command === 'help') {
    const cmds = [${commands.map(c => `'${prefix}${c.trigger}'`).join(', ')}];
    return message.reply('📋 **Commandes disponibles :**\\n' + cmds.join('\\n'));
  }
};
`;
}

// ── reactionHandler.js ────────────────────────────────────
function generateReactionHandler(modules) {
  const reactMod = modules.find(m => m.type === 'reactions' && m.enabled);
  const rules    = reactMod?.rules || [];

  const rulesCode = rules.map((rule, i) => `
  // Règle ${i + 1}: "${rule.keyword}"
  if (lower.includes('${rule.keyword.toLowerCase()}')) {
    const response = \`${rule.response}\`
      .replace(/{user}/g,   message.author.username)
      .replace(/{server}/g, message.guild?.name || 'Serveur')
      .replace(/{time}/g,   new Date().toLocaleTimeString('fr-FR'));
    ${rule.emoji ? `await message.react('${rule.emoji}');` : ''}
    return message.reply(response);
  }`).join('\n');

  return `/**
 * handlers/reactionHandler.js — Réactions automatiques
 */
module.exports = async function reactionHandler(client, message) {
  const lower = message.content.toLowerCase();
  ${rulesCode || '  // Aucune réaction configurée'}
};
`;
}

// ── moderationHandler.js ──────────────────────────────────
function generateModerationHandler(modules, prefix) {
  const modModule = modules.find(m => m.type === 'moderation' && m.enabled);
  const cfg       = modModule?.config || {};

  return `/**
 * handlers/moderationHandler.js — Modération
 */
module.exports = {
  async handleCommand(client, message, command, args) {
    const member = message.member;
    if (!member?.permissions.has('ModerateMembers')) {
      return message.reply('❌ Permission insuffisante.');
    }

    const target = message.mentions.members?.first();

    if (command === 'kick' && target) {
      await target.kick(args.slice(1).join(' ') || 'Aucune raison');
      return message.reply(\`✅ \${target.user.tag} a été expulsé.\`);
    }

    if (command === 'ban' && target) {
      await target.ban({ reason: args.slice(1).join(' ') || 'Aucune raison' });
      return message.reply(\`✅ \${target.user.tag} a été banni.\`);
    }

    if (command === 'mute' && target) {
      const duration = parseInt(args[1]) || 10;
      await target.timeout(duration * 60 * 1000, args.slice(2).join(' ') || 'Aucune raison');
      return message.reply(\`✅ \${target.user.tag} est muté pour \${duration} minutes.\`);
    }

    if (command === 'clear') {
      const count = Math.min(parseInt(args[0]) || 5, 100);
      await message.channel.bulkDelete(count, true);
      return message.reply(\`✅ \${count} messages supprimés.\`).then(m => setTimeout(() => m.delete(), 3000));
    }
  },

  async onMemberJoin(client, member) {
    ${cfg.welcomeChannel ? `
    const ch = member.guild.channels.cache.find(c => c.name === '${cfg.welcomeChannel}');
    if (ch) ch.send(\`👋 Bienvenue <@\${member.id}> sur **\${member.guild.name}** !\`);
    ` : '    // Pas de canal de bienvenue configuré'}
  },
};
`;
}

// ── README.md ─────────────────────────────────────────────
function generateReadme(bot, modules, prefix) {
  const enabledMods = modules.filter(m => m.enabled).map(m => `- ✅ ${m.name || m.type}`).join('\n');
  return `# ${bot.name} — Bot Discord

> Généré par **BotForge** — https://botforge.app

## 🚀 Installation

\`\`\`bash
npm install
\`\`\`

## ⚙️ Configuration

1. Copie \`.env.example\` → \`.env\`
2. Remplis \`DISCORD_TOKEN\` avec le token de ton bot
3. Lance : \`npm start\`

## 📋 Modules activés

${enabledMods || '- Aucun module activé'}

## 💬 Commandes

| Commande | Description |
|----------|-------------|
| \`${prefix}help\` | Liste les commandes disponibles |

## 🔗 Liens utiles

- [Discord Developer Portal](https://discord.com/developers/applications)
- [discord.js Documentation](https://discord.js.org)

---
*Généré le ${new Date().toLocaleDateString('fr-FR')} par BotForge*
`;
}

module.exports = { generateBotCode };
