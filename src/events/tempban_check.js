const { Events } = require("discord.js");
const moderationLogs = require("../database/moderationLogs");
const Logger = require("../utils/logger");

// Schedule tempban unbans within a 24-hour lookahead window to stay well under Node's 32-bit setTimeout limit
const SCHEDULE_HORIZON_MS = 24 * 60 * 60 * 1000;
const scheduledTempBans = new Set();

function scheduleTempUnban(client, logEntry) {
    if (!logEntry?.expiresAt || logEntry.unbanned) return;

    const id = logEntry._id.toString();
    if (scheduledTempBans.has(id)) return;

    const timeLeft = new Date(logEntry.expiresAt).getTime() - Date.now();
    // Leave far-future tempbans in MongoDB; the hourly sweep will schedule them once within 24h
    if (timeLeft > SCHEDULE_HORIZON_MS) return;

    const executeUnban = async () => {
        scheduledTempBans.delete(id);
        try {
            const guild =
                client.guilds.cache.get(logEntry.guildId) ||
                (await client.guilds.fetch(logEntry.guildId).catch(() => null));

            if (guild) {
                await guild.members
                    .unban(logEntry.user, "Temporary ban expired")
                    .catch((err) => {
                        // Discord error 10026 = Unknown Ban (already manually unbanned)
                        if (err?.code !== 10026) {
                            throw err;
                        }
                    });
            }

            await moderationLogs.findByIdAndUpdate(logEntry._id, { unbanned: true });
        } catch (error) {
            Logger.error(`Failed to process expired tempban (${id}):`, error);
        }
    };

    scheduledTempBans.add(id);
    if (timeLeft > 0) {
        setTimeout(executeUnban, timeLeft).unref();
    } else {
        executeUnban();
    }
}

async function scheduleUpcomingTempBans(client) {
    try {
        const horizon = new Date(Date.now() + SCHEDULE_HORIZON_MS);
        const dueBans = await moderationLogs.find({
            action: { $in: ["tempban", "temp_ban"] },
            unbanned: { $ne: true },
            expiresAt: { $ne: null, $lte: horizon },
        });

        for (const entry of dueBans) {
            scheduleTempUnban(client, entry);
        }
    } catch (error) {
        Logger.error("Error in tempban schedule sweep:", error);
    }
}

module.exports = {
    name: Events.ClientReady,
    once: true,
    async execute(client) {
        await scheduleUpcomingTempBans(client);
        setInterval(() => scheduleUpcomingTempBans(client), 60 * 60 * 1000).unref();
    },
    scheduleTempUnban,
};
