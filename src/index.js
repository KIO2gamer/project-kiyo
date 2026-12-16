require("dotenv").config();
const path = require("path");
const {
    REST,
    Routes,
    Client,
    Collection,
    GatewayIntentBits,
    Partials,
} = require("discord.js");
const { Player } = require("discord-player");
const Logger = require("./utils/logger");
require("./utils/slowBufferCompat");

const CommandPermissions = require("./database/commandPermissions");
const OAuth2Handler = require("./features/youtube-subscriber-roles/utils/oauth2Handler");
const StatsTracker = require("./utils/statsTracker");
const StatusRotator = require("./utils/statusRotator");
const CommandRegistry = require("./utils/commandRegistry");
const CommandExecutor = require("./utils/commandExecutor");
const CommandMonitor = require("./utils/commandMonitor");
const CommandCache = require("./utils/commandCache");
const { loadConfig } = require("./app/config");
const { connectDatabase, closeDatabase } = require("./infrastructure/database/connect");
const loadEventHandlers = require("./discord/events/loader");
const loadCommandModules = require("./discord/commands/loader");

const config = loadConfig();

// Client-related functions
/**
 * Creates and configures a new Discord.js client
 * @returns {Client} Configured Discord client
 */
function createClient() {
    const client = new Client({
        intents: [
            GatewayIntentBits.Guilds,
            GatewayIntentBits.GuildMessages,
            GatewayIntentBits.MessageContent,
            GatewayIntentBits.GuildMembers,
            GatewayIntentBits.GuildVoiceStates,
            GatewayIntentBits.GuildModeration,
            GatewayIntentBits.GuildMessageReactions,
        ],
        partials: [
            Partials.Message,
            Partials.Channel,
            Partials.Reaction,
            Partials.GuildMember,
            Partials.User,
        ],
    });

    // Initialize collections and new command management systems
    client.commands = new Collection();
    client.commandRegistry = new CommandRegistry();
    client.commandCache = new CommandCache(5 * 60 * 1000); // 5-minute TTL
    client.cooldowns = new Collection();
    client.categories = new Collection();
    client.guildCommandPermissions = new Map();

    // Initialize music player
    const player = new Player(client, {
        ytdlOptions: {
            quality: "highestaudio",
            highWaterMark: 1 << 25,
        },
    });

    // Load extractors using the discord-player v6 API
    player.extractors
        .loadDefault()
        .then((result) => {
            if (!result?.success) {
                const message = result?.error?.message || "Unknown error";
                Logger.error(`Failed to load music extractors: ${message}`);
            }
        })
        .catch((error) => {
            Logger.error(`Failed to load music extractors: ${error.message}`);
        });

    return client;
}

/**
 * Loads command files from the specified directory
 * @param {Client} client Discord client
 * @param {string} commandsPath Path to the commands directory
 */
function loadCommands(client, commandsPath) {
    return loadCommandModules(client, commandsPath);
}

/**
 * Loads event handlers from the specified directory
 * @param {Client} client Discord client
 * @param {string} eventsPath Path to the events directory
 */
function loadEvents(client, eventsPath) {
    return loadEventHandlers(client, eventsPath);
}

// Deploy commands to Discord API (guild-scoped when GUILDID is set, global otherwise)
const deployCommands = async (client) => {
    Logger.log("DEPLOY", "Deploying commands...");
    const commands = client.commandRegistry.toJSON();

    const rest = new REST({ version: "10" }).setToken(config.discord.token);
    try {
        if (config.discord.guildIds.length > 0) {
            // Clear global commands when using guild-scoped deployment to avoid duplicate slash commands
            await rest.put(Routes.applicationCommands(config.discord.clientId), {
                body: [],
            });

            for (const guildId of config.discord.guildIds) {
                try {
                    const result = await rest.put(
                        Routes.applicationGuildCommands(config.discord.clientId, guildId),
                        { body: commands },
                    );
                    Logger.success(
                        `Successfully deployed ${result.length} commands to guild ${guildId}`,
                    );
                } catch (error) {
                    Logger.error(`Failed to deploy commands to guild ${guildId}: ${error}`);
                }
            }
        } else {
            const result = await rest.put(Routes.applicationCommands(config.discord.clientId), {
                body: commands,
            });
            Logger.success(`Successfully deployed ${result.length} global application commands`);
        }
    } catch (error) {
        Logger.error(`Command deployment failed: ${error}`);
    }
};

// Setup graceful shutdown
const setupGracefulShutdown = (client) => {
    let isShuttingDown = false;

    const shutdown = async (signal) => {
        if (isShuttingDown) return;
        isShuttingDown = true;

        Logger.log("BOT", `Received ${signal}. Shutting down gracefully...`);

        // Stop status rotator
        if (client.statusRotator) {
            client.statusRotator.stop();
        }

        // Stop OAuth2 server if running
        if (client.oauth2Handler) {
            await client.oauth2Handler.stop();
        }

        // Flush buffered stats before closing database
        if (client.statsTracker) {
            await client.statsTracker.flushBatches();
        }

        await closeDatabase();
        client.destroy();
        process.exit(0);
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
};

// Load per-guild command permissions into an isolated guildId:commandName cache
async function loadCommandPermissions(client) {
    try {
        const permissions = await CommandPermissions.find({});
        client.guildCommandPermissions.clear();

        let loadedCount = 0;
        for (const permDoc of permissions) {
            if (!permDoc.guildId || !permDoc.commandName) continue;
            if (!client.commands.has(permDoc.commandName)) continue;

            const key = `${permDoc.guildId}:${permDoc.commandName}`;
            client.guildCommandPermissions.set(key, {
                roles: new Map(permDoc.permissions?.roles || []),
                users: new Map(permDoc.permissions?.users || []),
            });
            loadedCount++;
        }
        Logger.log("COMMANDS", `Loaded guild permissions for ${loadedCount} command entries`);
    } catch (error) {
        Logger.error("Error loading command permissions:", error);
    }
}

// Initialize the bot
const initializeBot = async () => {
    try {
        // Startup banner
        console.log("\n");
        Logger.startupBox("🚀 Project Kiyo Discord Bot");
        console.log("\n");

        // System information
        Logger.table(
            {
                "Node Version": process.version,
                "Discord.js": require("discord.js").version,
                Environment: config.environment,
                Platform: process.platform,
                PID: process.pid,
            },
            "📊 System Information",
        );
        console.log("\n");

        Logger.log("BOT", "Initializing bot components...", "info");

        // Create client
        Logger.log("BOT", "→ Creating Discord client...", "info");
        const client = createClient();
        Logger.success("✓ Discord client created");

        // Connect to database
        Logger.log("DATABASE", "→ Connecting to MongoDB...", "info");
        await connectDatabase(config.database.mongoUri);

        // Start OAuth2 callback server if configured for local development
        Logger.log("BOT", "→ Checking OAuth2 configuration...", "info");
        if (
            config.oauth.clientId &&
            config.oauth.clientSecret &&
            config.oauth.redirectUri &&
            config.oauth.useLocal
        ) {
            const oauth2Handler = new OAuth2Handler();
            const port = config.oauth.port;
            try {
                await oauth2Handler.start(port);
                Logger.success(`✓ OAuth2 callback server started on port ${port}`);

                // Store oauth2Handler for graceful shutdown
                client.oauth2Handler = oauth2Handler;
            } catch (error) {
                Logger.warn(`✗ Failed to start OAuth2 server: ${error.message}`);
            }
        } else if (
            config.oauth.clientId && config.oauth.clientSecret && config.oauth.redirectUri
        ) {
            Logger.success("✓ OAuth2 configured for external callback service (Netlify)");
        } else {
            Logger.warn("⚠ OAuth2 not configured - YouTube subscriber roles will not work");
        }

        // Load commands and events
        Logger.log("BOT", "→ Loading commands and events...", "info");
        loadCommands(client, path.join(__dirname, "./commands"));
        loadEvents(client, path.join(__dirname, "./events"));

        // Load command permissions
        Logger.log("BOT", "→ Loading command permissions...", "info");
        await loadCommandPermissions(client);

        // Deploy commands
        Logger.log("DEPLOY", "→ Deploying slash commands...", "info");
        await deployCommands(client);
        console.log("");

        // Login
        Logger.log("BOT", "→ Logging in to Discord...", "info");
        await client.login(config.discord.token);

        // Make sure client is fully initialized before continuing
        if (!client.user) {
            throw new Error("Client failed to initialize properly after login");
        }
        Logger.success(`✓ Logged in as ${client.user.tag}`);
        console.log("");

        // Initialize and start status rotator
        Logger.log("BOT", "→ Starting status rotator...", "info");
        client.statusRotator = new StatusRotator(client);
        client.statusRotator.start(60000); // Rotate every 60 seconds
        Logger.success("✓ Status rotator initialized");

        // Configure logger with Discord client
        Logger.setDiscordClient(client);

        // Initialize stats tracker
        Logger.log("BOT", "→ Initializing stats tracker...", "info");
        client.statsTracker = new StatsTracker(client);
        Logger.success("✓ Stats tracker initialized");

        // Initialize command monitor
        Logger.log("BOT", "→ Initializing command monitor...", "info");
        client.commandMonitor = new CommandMonitor(client.commandRegistry);
        Logger.success("✓ Command monitor initialized");

        // Periodic cooldown cleanup (every 5 minutes)
        setInterval(
            () => {
                const before = client.cooldowns.size;
                CommandExecutor.cleanupCooldowns(client);
                const after = client.cooldowns.size;
                if (before !== after) {
                    Logger.log("CLEANUP", `Cleaned up ${before - after} expired cooldowns`);
                }
            },
            5 * 60 * 1000,
        ).unref();

        // Periodic cache cleanup (every 10 minutes)
        setInterval(
            () => {
                const removed = client.commandCache.cleanup();
                if (removed > 0) {
                    Logger.log("CLEANUP", `Cleaned up ${removed} expired cache entries`);
                }
            },
            10 * 60 * 1000,
        ).unref();

        // Setup graceful shutdown
        setupGracefulShutdown(client);

        // Success summary
        console.log("");
        Logger.startupBox("✓ Bot Successfully Started!");
        console.log("\n");
        Logger.table(
            {
                "Bot User": client.user.tag,
                "Bot ID": client.user.id,
                Servers: client.guilds.cache.size.toString(),
                Commands: client.commands.size.toString(),
                Channels: client.channels.cache.size.toString(),
                Users: client.users.cache.size.toString(),
                "Registry Size": client.commandRegistry.size.toString(),
            },
            "📈 Bot Statistics",
        );
        console.log("\n");
        Logger.success("🎉 Project Kiyo is now online and ready!");
        console.log("\n");

        return client;
    } catch (error) {
        Logger.error(`Failed to start the bot: ${error.message}`);
        process.exit(1);
    }
};

// Start the bot
(async () => {
    await initializeBot();
})();
