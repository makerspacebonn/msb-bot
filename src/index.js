import spaceStateInfo from './handlers/spaceState/SpaceStateInfo'

const { Client, Events, GatewayIntentBits, Partials } = require('discord.js');
const { join } = require('path')
const { TrashService, icsTrashRepository, RealDateService } = require('./Services/TrashService')
const { DiscordHandler } = require('./DiscordHandler/DiscordHandler')
import {migrate} from 'drizzle-orm/node-postgres/migrator';
import * as schema from "./db/schema";
import pino from 'pino'
import { createDb } from './db/client';
import { drizzle } from 'drizzle-orm/node-postgres';
import { TrashDiscordService } from './Services/trashDiscordService'
import { installProcessHandlers, ProcessShutdown } from './Services/shutdown'

import { SpaceStateService } from './handlers/spaceState/services/spaceStateService'

const config = require('../msb.config.json')

// check environment variables
// check config
// migrate DB
// initialize services
// - logger
// - trashService
// - trashDiscordService
// - discordHandler
// initialize client
// start client


// Runs on every start, so a new image brings its own schema changes.
// Already applied migrations are skipped (tracked in makerspace_bot.migrations).
async function migrateDB() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set")
  }
  logger.info("migrating database")
  const db = drizzle(process.env.DATABASE_URL, {schema})
  try {
    await migrate(db, {
      migrationsFolder: __dirname + "/db/migrations/",
      migrationsTable: "migrations",
      migrationsSchema: "makerspace_bot"
    });
  } finally {
    await db.$client.end()
  }
  logger.info("migration done")
}

const logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'production' ? 'info' : 'trace'),
  transport: {
    target: 'pino-pretty',
    options: {
      colorize: true
    }
  }
})


try {
  await migrateDB();
} catch (e) {
  // Do not connect to Discord with a schema the code does not expect.
  logger.fatal({ err: e }, "database migration failed")
  process.exit(1)
}

// Create a new client instance
const client = new Client({
  // Ask Discord only for what the bot uses (BACKLOG #27, docs/discord-access.md).
  intents: [
    GatewayIntentBits.Guilds, // guild, channel and role cache; slash commands
    GatewayIntentBits.GuildMembers, // privileged: welcome flow (member add / role update)
    GatewayIntentBits.DirectMessages, // DM message events (text of DMs needs no MessageContent)
  ],
  'partials': [Partials.Channel]
});



const discordHandler = new DiscordHandler({
  client,
  handlerPath: join(__dirname, '/handlers/'),
  registerCommands: true,
  config,
  logger
})


const realDateService = new RealDateService()
const trashRepository = new icsTrashRepository(__dirname + '/muell.ics', realDateService)
const trashService = new TrashService(trashRepository, realDateService)

//discordHandler.decorate(config);

discordHandler.addService('dateService', realDateService)
discordHandler.addService('trashService', trashService)
discordHandler.addService('config', config)
discordHandler.addService('logger', logger)
discordHandler.addService('spaceStateService', new SpaceStateService())
discordHandler.addService('db', createDb(process.env.DATABASE_URL))

// SIGTERM (docker stop) and SIGINT shut down every Shutdownable service and handler (S5.1).
const shutdown = new ProcessShutdown(logger, () => discordHandler.shutdown())
installProcessHandlers(process, shutdown, logger)

try {
  discordHandler.start()
} catch {
  // start() already logged the structured failure via the project
  // logger; suppress the noisy stack-trace dump and exit cleanly so
  // the bot definitely does not connect to Discord.
  process.exit(1)
}

client.on(Events.ClientReady, () => {
  console.log('client ready')
  logger.info('Client Ready! ---------------------');
  const trashDiscordService = new TrashDiscordService(client, trashService, logger)
  logger.debug("discord trash service registered")
  discordHandler.addService('trashDiscordService', trashDiscordService)

  const guilds = client.guilds.cache.map(guild => guild);
  for (const guildInfo of guilds) {
    // console.log(guildInfo.id, guildInfo.name)
    // console.log(guildInfo.members.me.permissions.serialize())
  }
  logger.info(`Logged in as ${client.user.tag}!`);
});

client.login(process.env.DISCORD_BOT_TOKEN).catch(err => {
  // Without Discord the bot can do nothing: stop with an error, so a restart policy notices.
  logger.fatal({ err }, 'discord login failed')
  void shutdown.run('discord login failed', 1)
});
