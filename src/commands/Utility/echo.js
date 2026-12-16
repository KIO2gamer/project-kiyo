const {
    ChannelType,
    EmbedBuilder,
    MessageFlags,
    PermissionFlagsBits,
    SlashCommandBuilder,
} = require("discord.js");

const { handleError } = require("../../utils/errorHandler");

module.exports = {
    cooldown: 5,
    description_full:
        'Echoes the provided text back to you. Optionally, send the echo to a specific channel and choose whether to format it as an embed. Requires the "Manage Channels" permission to prevent misuse.',
    usage: "/echo <input:text_to_echo> <channel:channel> [embed:true/false]",
    examples: [
        '/echo input:"Hello there!" channel:#general',
        '/echo input:"Important announcement!" channel:#announcements embed:true',
    ],

    data: new SlashCommandBuilder()
        .setName("echo")
        .setDescription("Replies with your input!")
        .addStringOption((option) =>
            option
                .setName("input")
                .setDescription("The input to echo back")
                .setMaxLength(2000)
                .setRequired(true),
        )
        .addChannelOption((option) =>
            option
                .setName("channel")
                .setDescription("The channel to echo into")
                .addChannelTypes(ChannelType.GuildText)
                .setRequired(true),
        )
        .addBooleanOption((option) =>
            option.setName("embed").setDescription("Whether or not the echo should be embedded"),
        )
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
        .setDMPermission(false),

    async execute(interaction) {
        if (!interaction.inGuild()) {
            return interaction.reply({
                content: "❌ This command can only be used inside a server.",
                flags: MessageFlags.Ephemeral,
            });
        }

        const input = interaction.options.getString("input");
        const channel = interaction.options.getChannel("channel");
        const useEmbed = interaction.options.getBoolean("embed") || false;

        // Only allow @everyone/@here/role pings if the invoking member has MentionEveryone
        const canMentionEveryone = Boolean(
            interaction.memberPermissions?.has(PermissionFlagsBits.MentionEveryone),
        );
        const allowedMentions = canMentionEveryone
            ? { parse: ["users", "roles", "everyone"] }
            : { parse: ["users"] };

        // Check if the bot has permission to send messages in the target channel
        if (
            !channel
                .permissionsFor(interaction.guild.members.me)
                .has(PermissionFlagsBits.SendMessages)
        ) {
            return interaction.reply({
                content: `I don't have permission to send messages in ${channel}.`,
                flags: MessageFlags.Ephemeral,
            });
        }

        try {
            if (useEmbed) {
                const echoEmbed = new EmbedBuilder()
                    .setColor("#0099ff")
                    .setTitle(`Echoed by ${interaction.user.tag}`)
                    .setDescription(input)
                    .setTimestamp();

                await channel.send({ embeds: [echoEmbed], allowedMentions });
            } else {
                await channel.send({
                    content: `**Message:** ${input}\n*Echoed by: ${interaction.user.tag}*`,
                    allowedMentions,
                });
            }

            await interaction.reply({
                content: `Message echoed successfully in ${channel}.`,
                flags: MessageFlags.Ephemeral,
            });
        } catch (error) {
            await handleError(
                interaction,
                error,
                "COMMAND_EXECUTION",
                "There was an error trying to execute that command.",
            );
        }
    },
};
