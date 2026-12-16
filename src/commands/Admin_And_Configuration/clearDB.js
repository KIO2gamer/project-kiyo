const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    MessageFlags,
    PermissionFlagsBits,
    SlashCommandBuilder,
} = require("discord.js");
const mongoose = require("mongoose");
const { handleError } = require("./../../utils/errorHandler");
const { invalidateGuildSettings, invalidateAutoModConfig } = require("./../../utils/guildCache");

module.exports = {
    cooldown: 30,
    data: new SlashCommandBuilder()
        .setName("clear_db")
        .setDescription("⚠️ DANGER: Wipes stored bot data for this server (or entire DB for bot owner).")
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .setDMPermission(false)
        .addStringOption((option) =>
            option
                .setName("scope")
                .setDescription("Data scope to wipe (defaults to current server only)")
                .setRequired(false)
                .addChoices(
                    { name: "Current Server Only", value: "server" },
                    { name: "Entire Database (Bot Owner Only)", value: "all" },
                ),
        ),
    description_full:
        "Wipes stored database records for the current server (requires Server Administrator), or drops all database collections across all servers (strictly restricted to the configured BOT_OWNER_ID).",
    usage: "/clear_db [scope:server|all]",
    examples: ["/clear_db", "/clear_db scope:server", "/clear_db scope:all"],

    async execute(interaction) {
        if (!interaction.inGuild()) {
            return interaction.reply({
                content: "❌ This command can only be used inside a server.",
                flags: MessageFlags.Ephemeral,
            });
        }

        if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
            return interaction.reply({
                content: "❌ You do not have permission to use this command.",
                flags: MessageFlags.Ephemeral,
            });
        }

        const scope = interaction.options.getString("scope") || "server";
        const ownerId = process.env.BOT_OWNER_ID || process.env.OWNER_ID;

        if (scope === "all" && (!ownerId || interaction.user.id !== ownerId)) {
            return interaction.reply({
                content:
                    "❌ Only the configured bot owner (`BOT_OWNER_ID`) can wipe the entire database. Use `/clear_db scope:server` to clear only this server's data.",
                flags: MessageFlags.Ephemeral,
            });
        }

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId("clear_db_confirm")
                .setLabel(scope === "all" ? "Confirm Full DB Wipe" : "Confirm Server Data Wipe")
                .setStyle(ButtonStyle.Danger),
            new ButtonBuilder()
                .setCustomId("clear_db_cancel")
                .setLabel("Cancel")
                .setStyle(ButtonStyle.Secondary),
        );

        const warningText =
            scope === "all"
                ? "⚠️ **EXTREME DANGER**: This will permanently drop **ALL collections across ALL servers** in MongoDB. Confirm within 30 seconds to proceed."
                : `⚠️ **DANGER**: This will permanently delete **all stored bot data for ${interaction.guild.name}**. Confirm within 30 seconds to proceed.`;

        const reply = await interaction.reply({
            content: warningText,
            components: [row],
            flags: MessageFlags.Ephemeral,
        });

        try {
            const confirmation = await reply
                .awaitMessageComponent({
                    filter: (i) => i.user.id === interaction.user.id,
                    time: 30000,
                })
                .catch(() => null);

            if (!confirmation) {
                await interaction.editReply({
                    content: "❌ Confirmation timed out. Database wipe cancelled.",
                    components: [],
                });
                return;
            }

            if (confirmation.customId !== "clear_db_confirm") {
                await confirmation.update({
                    content: "❌ Database wipe cancelled.",
                    components: [],
                });
                return;
            }

            await confirmation.deferUpdate();

            const collections = await mongoose.connection.db.collections();
            const guildId = interaction.guild.id;

            if (scope === "all") {
                for (const collection of collections) {
                    await collection.drop();
                }
                invalidateGuildSettings(guildId);
                invalidateAutoModConfig(guildId);
                await interaction.editReply({
                    content: "✅ Entire database has been wiped.",
                    components: [],
                });
            } else {
                let deletedDocs = 0;
                for (const collection of collections) {
                    const result = await collection.deleteMany({ guildId });
                    deletedDocs += result.deletedCount || 0;
                }
                invalidateGuildSettings(guildId);
                invalidateAutoModConfig(guildId);
                await interaction.editReply({
                    content: `✅ Cleared **${deletedDocs}** database record(s) for **${interaction.guild.name}**.`,
                    components: [],
                });
            }
        } catch (error) {
            await handleError(
                interaction,
                error,
                "DATABASE",
                "An error occurred while clearing database records.",
            );
        }
    },
};
