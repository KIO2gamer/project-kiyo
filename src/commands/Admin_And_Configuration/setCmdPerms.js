const {
    EmbedBuilder,
    MessageFlags,
    PermissionFlagsBits,
    SlashCommandBuilder,
} = require("discord.js");

const { handleError } = require("../../utils/errorHandler");
const CommandPermissionsSchema = require("./../../database/commandPermissions");

module.exports = {
    cooldown: 15,
    data: new SlashCommandBuilder()
        .setName("set_cmd_perms")
        .setDescription("Set permissions for commands")
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .setDMPermission(false)
        .addStringOption((option) =>
            option
                .setName("command")
                .setDescription("The command to set permissions for")
                .setRequired(true)
                .setAutocomplete(true),
        )
        .addBooleanOption((option) =>
            option
                .setName("allowed")
                .setDescription("Whether to allow or deny the permission")
                .setRequired(true),
        )
        .addRoleOption((option) =>
            option
                .setName("role")
                .setDescription("The role to set permissions for")
                .setRequired(false),
        )
        .addUserOption((option) =>
            option
                .setName("user")
                .setDescription("The user to set permissions for")
                .setRequired(false),
        ),
    description_full:
        "Set custom permissions for commands, allowing or denying access for specific roles or users. These permissions are stored in the database and persist between bot restarts.",
    usage: "/set_cmd_perms <command> <allowed> [role] [user]",
    examples: [
        "/set_cmd_perms command:ping allowed:true role:@Moderator",
        "/set_cmd_perms command:kick allowed:false user:@JohnDoe",
        "/set_cmd_perms command:ban allowed:true role:@Admin",
    ],

    // Handle autocomplete for command names
    async autocomplete(interaction) {
        const focusedValue = interaction.options.getFocused().toLowerCase();
        const choices = Array.from(interaction.client.commands.keys());

        const filtered = choices.filter((choice) => choice.toLowerCase().includes(focusedValue));

        await interaction.respond(
            filtered.slice(0, 25).map((choice) => ({ name: choice, value: choice })),
        );
    },

    /**
     * Executes the setCmdPerms command to set permissions for a specific command.
     * Stores permissions in database for persistence between bot restarts.
     */
    async execute(interaction) {
        if (!interaction.inGuild()) {
            return interaction.reply({
                content: "❌ This command can only be used inside a server.",
                flags: MessageFlags.Ephemeral,
            });
        }

        try {
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            // Allow Server Administrators (for their own server) or the configured Bot Owner
            const ownerId = process.env.BOT_OWNER_ID || process.env.OWNER_ID;
            const isOwner = Boolean(ownerId && interaction.user.id === ownerId);
            const isGuildAdmin = Boolean(
                interaction.memberPermissions?.has(PermissionFlagsBits.Administrator),
            );

            if (!isOwner && !isGuildAdmin) {
                return await interaction.editReply({
                    content: "❌ You need the **Administrator** permission to manage command permissions for this server.",
                });
            }

            const commandName = interaction.options.getString("command").toLowerCase();
            const role = interaction.options.getRole("role");
            const user = interaction.options.getUser("user");
            const allowed = interaction.options.getBoolean("allowed");

            if (!role && !user) {
                return await interaction.editReply({
                    content: "You must specify either a role or user!",
                });
            }

            // Verify command exists
            const command = interaction.client.commands.get(commandName);
            if (!command) {
                return await interaction.editReply({
                    content: `Command "${commandName}" does not exist!`,
                });
            }

            // Find or create permissions document
            let permissionsDoc = await CommandPermissionsSchema.findOne({
                guildId: interaction.guild.id,
                commandName: commandName,
            });

            if (!permissionsDoc) {
                permissionsDoc = new CommandPermissionsSchema({
                    guildId: interaction.guild.id,
                    commandName: commandName,
                    permissions: {
                        roles: new Map(),
                        users: new Map(),
                    },
                });
            }

            // Update permissions
            if (role) {
                permissionsDoc.permissions.roles.set(role.id, allowed);
            }

            if (user) {
                permissionsDoc.permissions.users.set(user.id, allowed);
            }

            // Save to database
            await permissionsDoc.save();

            // Update guild-isolated in-memory permission cache for immediate effect
            if (!interaction.client.guildCommandPermissions) {
                interaction.client.guildCommandPermissions = new Map();
            }
            const cacheKey = `${interaction.guild.id}:${commandName}`;
            interaction.client.guildCommandPermissions.set(cacheKey, {
                roles: new Map(permissionsDoc.permissions.roles),
                users: new Map(permissionsDoc.permissions.users),
            });

            // Create success embed
            const embed = new EmbedBuilder()
                .setTitle("Command Permissions Updated")
                .setColor(allowed ? "#00FF00" : "#FF0000")
                .setDescription(
                    `Permissions for command \`${commandName}\` have been updated in the database.`,
                )
                .addFields([
                    {
                        name: "Target",
                        value: role
                            ? `Role: ${role.name} (${role.id})`
                            : `User: ${user.tag} (${user.id})`,
                        inline: true,
                    },
                    {
                        name: "Permission",
                        value: allowed ? "✅ Allowed" : "❌ Denied",
                        inline: true,
                    },
                ])
                .setFooter({
                    text: "Changes will persist after bot restart",
                    iconURL: interaction.client.user.displayAvatarURL(),
                })
                .setTimestamp();

            await interaction.editReply({ embeds: [embed] });
        } catch (error) {
            await handleError(
                interaction,
                error,
                error.name === "MongooseError" ? "DATABASE" : "COMMAND_EXECUTION",
                "An error occurred while setting command permissions.",
            );
        }
    },
};
