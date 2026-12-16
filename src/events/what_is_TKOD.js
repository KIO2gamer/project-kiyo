const { Events } = require("discord.js");

module.exports = {
    name: Events.MessageCreate,
    /**
     * Executes the event when a message containing 'tkod' is detected.
     * Sends a message to the channel with the meaning of 'TKOD'.
     *
     * @param {Object} message - The message object from the Discord API.
     * @param {string} message.content - The content of the message.
     * @param {Object} message.author - The author of the message.
     * @param {boolean} message.author.bot - Indicates if the author is a bot.
     * @param {Object} message.channel - The channel where the message was sent.
     * @returns {Promise<void>} - A promise that resolves when the message is sent.
     */
    async execute(message) {
        if (message.author.bot || !message.guild) return;
        // Only trigger if TKOD_GUILD_ID is explicitly configured for that server
        const targetGuildId = process.env.TKOD_GUILD_ID;
        if (!targetGuildId || message.guild.id !== targetGuildId) return;

        const msg = message.content.toLowerCase();
        if (msg.includes("tkod")) {
            await message.channel.send("**T**he\n**K**IO2gamer\n**O**fficial\n**D**iscord");
        }
    },
};
