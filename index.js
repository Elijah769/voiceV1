const { Client, GatewayIntentBits, PermissionsBitField, EmbedBuilder } = require("discord.js");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates
  ]
});

const PREFIX = "=";

// =======================
// Stockage
// =======================
const laisseMap = {}; // { guildId: { ownerId: [followers] } }
const bypassMap = {}; // { guildId: { users: [], roles: [] } }

// =======================
// Vérification bypass
// =======================
function hasBypass(member) {
  const guildBypass = bypassMap[member.guild.id];
  if (!guildBypass) return false;

  if (guildBypass.users.includes(member.id)) return true;
  return member.roles.cache.some(r => guildBypass.roles.includes(r.id));
}

// =======================
// Ready
// =======================
client.once("ready", () => {
  console.log(`Connecté en tant que ${client.user.tag}`);
});

// =======================
// Commandes
// =======================
client.on("messageCreate", async (message) => {
  if (!message.content.startsWith(PREFIX) || message.author.bot) return;

  const args = message.content.slice(PREFIX.length).trim().split(/ +/g);
  const command = args.shift().toLowerCase();
  const isBypass = hasBypass(message.member);

  // ===========================
  // =help
  // ===========================
  if (command === "help") {
    const helpEmbed = new EmbedBuilder()
      .setColor("#000000")
      .setTitle(" Commandes du bot")
      .setDescription("Voici toutes les commandes disponibles :")
      .addFields(
        { name: "=wakeup <nombre> @user", value: " Déplace l'utilisateur mentionné plusieurs fois entre les salons vocaux (réveil).\nExemple : `=wakeup 5 @CR`" },
        { name: "=laisse @user|@role", value: " Fait suivre automatiquement l'utilisateur ou les membres du rôle dès que vous changez de salon vocal.\nExemple : `=laisse @CR` ou `=laisse @Membres`" },
        { name: "=unlaisse @user|@role", value: " Supprime la laisse de l'utilisateur ou du rôle.\nExemple : `=unlaisse @CR`" },
        { name: "=bypass @user|@role", value: " *(Admin seulement)* Autorise un utilisateur ou un rôle à utiliser les commandes même sans permission.\nExemple : `=bypass @CR`" },
        { name: "=unbypass @user|@role", value: " *(Admin seulement)* Retire le bypass d'un utilisateur ou d'un rôle.\nExemple : `=unbypass @Admin`" },
        { name: "=help", value: "ℹ️ Affiche ce message d'aide." }
      )
      .setFooter({ text: " Les commandes laisse et wakeup nécessitent la permission Move Members." });

    return message.reply({ embeds: [helpEmbed] });
  }

  // ===========================
  // =wakeup <times> @user
  // ===========================
  if (command === "wakeup") {
    if (!isBypass && !message.member.permissions.has(PermissionsBitField.Flags.MoveMembers)) {
      return message.reply(" Tu n'as pas la permission de déplacer des membres.");
    }

    const times = parseInt(args[0]);
    const target = message.mentions.members.first();

    if (!times || !target) return message.reply("`=wakeup <nombre> @user`");
    if (!target.voice.channel) return message.reply(" L'utilisateur n'est pas en vocal.");

    const voiceChannels = message.guild.channels.cache.filter(ch => ch.type === 2);
    if (voiceChannels.size < 2) return message.reply(" Il faut au moins 2 salons vocaux.");

    const channelsArray = [...voiceChannels.values()];
    let currentIndex = 0;

    message.reply(` Réveil de ${target.user.username} (${times} fois)`);

    for (let i = 0; i < times; i++) {
      const channel = channelsArray[currentIndex % channelsArray.length];
      try {
        await target.voice.setChannel(channel);
      } catch (err) {
        console.error(err);
        return message.reply(" Impossible de déplacer l'utilisateur.");
      }
      currentIndex++;
      await new Promise(res => setTimeout(res, 800));
    }
    return;
  }

  // ===========================
  // =laisse
  // ===========================
  if (command === "laisse") {
    if (!args[0]) return message.reply(" `=laisse @user|@role`");

    if (!isBypass && !message.member.permissions.has(PermissionsBitField.Flags.MoveMembers)) {
      return message.reply(" Tu n'as pas la permission de déplacer des membres.");
    }

    if (!laisseMap[message.guild.id]) laisseMap[message.guild.id] = {};
    if (!laisseMap[message.guild.id][message.author.id]) laisseMap[message.guild.id][message.author.id] = [];

    let targets = [];
    if (message.mentions.members.size > 0) targets = message.mentions.members.map(m => m.id);
    else if (message.mentions.roles.size > 0) {
      const role = message.mentions.roles.first();
      targets = role.members.map(m => m.id);
    } else return message.reply(" Mentionnez un utilisateur ou un rôle.");

    targets.forEach(id => {
      if (!laisseMap[message.guild.id][message.author.id].includes(id)) {
        laisseMap[message.guild.id][message.author.id].push(id);
      }
    });

    return message.reply(` ${targets.length} personne(s) mises en laisse !`);
  }

  // ===========================
  // =unlaisse
  // ===========================
  if (command === "unlaisse") {
    if (!args[0]) return message.reply(" `=unlaisse @user|@role`");

    if (!laisseMap[message.guild.id] || !laisseMap[message.guild.id][message.author.id]) {
      return message.reply(" Vous n'avez aucune laisse active.");
    }

    let targets = [];
    if (message.mentions.members.size > 0) targets = message.mentions.members.map(m => m.id);
    else if (message.mentions.roles.size > 0) {
      const role = message.mentions.roles.first();
      targets = role.members.map(m => m.id);
    } else return message.reply(" Mentionnez un utilisateur ou un rôle.");

    laisseMap[message.guild.id][message.author.id] =
      laisseMap[message.guild.id][message.author.id].filter(id => !targets.includes(id));

    return message.reply(` Laisse retirée pour ${targets.length} personne(s) !`);
  }

  // ===========================
  // =bypass
  // ===========================
  if (command === "bypass") {
    if (!message.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return message.reply(" Seul un admin peut gérer le bypass.");
    }

    if (!bypassMap[message.guild.id]) bypassMap[message.guild.id] = { users: [], roles: [] };

    if (message.mentions.members.size > 0) {
      message.mentions.members.forEach(m => {
        if (!bypassMap[message.guild.id].users.includes(m.id)) bypassMap[message.guild.id].users.push(m.id);
      });
      return message.reply(" Utilisateur(s) ajouté(s) au bypass !");
    }

    if (message.mentions.roles.size > 0) {
      message.mentions.roles.forEach(r => {
        if (!bypassMap[message.guild.id].roles.includes(r.id)) bypassMap[message.guild.id].roles.push(r.id);
      });
      return message.reply(" Rôle(s) ajouté(s) au bypass !");
    }

    return message.reply(" Mentionnez un utilisateur ou un rôle.");
  }

  // ===========================
  // =unbypass
  // ===========================
  if (command === "unbypass") {
    if (!message.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return message.reply(" Seul un admin peut gérer le bypass.");
    }

    if (!bypassMap[message.guild.id]) return message.reply(" Aucun bypass enregistré.");

    if (message.mentions.members.size > 0) {
      message.mentions.members.forEach(m => {
        bypassMap[message.guild.id].users = bypassMap[message.guild.id].users.filter(id => id !== m.id);
      });
      return message.reply(" Utilisateur(s) retiré(s) du bypass !");
    }

    if (message.mentions.roles.size > 0) {
      message.mentions.roles.forEach(r => {
        bypassMap[message.guild.id].roles = bypassMap[message.guild.id].roles.filter(id => id !== r.id);
      });
      return message.reply(" Rôle(s) retiré(s) du bypass !");
    }

    return message.reply(" Mentionnez un utilisateur ou un rôle.");
  }
});

// ===========================
// Suivi automatique en vocal
// ===========================
client.on("voiceStateUpdate", async (oldState, newState) => {
  const guildId = newState.guild.id;
  const userId = newState.id;

  if (!laisseMap[guildId]) return;

  for (const [ownerId, followers] of Object.entries(laisseMap[guildId])) {
    if (ownerId === userId) {
      for (const followerId of followers) {
        const member = newState.guild.members.cache.get(followerId);
        if (!member) continue;

        try {
          if (newState.channel) await member.voice.setChannel(newState.channel);
          else await member.voice.disconnect();
        } catch (err) {
          console.error(`Impossible de déplacer ${member.user.tag}:`, err.message);
        }
      }
    }
  }
});

client.login("");
