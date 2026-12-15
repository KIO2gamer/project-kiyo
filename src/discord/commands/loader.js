const fs = require("fs");
const path = require("path");
const Logger = require("../../utils/logger");

function loadCommands(client, commandsPath) {
    Logger.log("COMMANDS", "Loading commands...");

    if (!fs.existsSync(commandsPath)) {
        Logger.warn(`Commands directory not found: ${commandsPath}`);
        return 0;
    }

    const commandFolders = fs
        .readdirSync(commandsPath)
        .filter((folder) => fs.statSync(path.join(commandsPath, folder)).isDirectory())
        .sort();
    let commandCount = 0;
    const emptyFolders = [];

    for (const folder of commandFolders) {
        const folderPath = path.join(commandsPath, folder);
        const categoryConfigPath = path.join(folderPath, "_category.json");

        if (fs.existsSync(categoryConfigPath)) {
            try {
                const categoryConfig = JSON.parse(fs.readFileSync(categoryConfigPath, "utf8"));
                client.categories.set(folder.toLowerCase(), categoryConfig);
            } catch (error) {
                Logger.error(`Failed to load category config for ${folder}: ${error.message}`);
            }
        }

        const commandFiles = fs
            .readdirSync(folderPath)
            .filter((file) => file.endsWith(".js"))
            .sort();

        if (commandFiles.length === 0) {
            emptyFolders.push(folder);
            Logger.warn(`Empty command folder detected: ${folder}`);
            continue;
        }

        for (const file of commandFiles) {
            const filePath = path.join(folderPath, file);

            try {
                const command = require(filePath);
                if (command.disabled === true) continue;
                if (!command?.data?.name || typeof command.execute !== "function") {
                    throw new Error("Command must provide data.name and an execute function");
                }

                command.category = folder.toLowerCase();
                command.filePath = filePath;
                client.commandRegistry.register(command, command.category);
                client.commands.set(command.data.name, command);
                commandCount++;
            } catch (error) {
                Logger.error(`Failed to load command ${filePath}: ${error.message}`);
            }
        }
    }

    if (emptyFolders.length > 0) {
        Logger.warn(
            `Found ${emptyFolders.length} empty command folders: ${emptyFolders.join(", ")}`,
        );
    }

    Logger.success(
        `Loaded ${commandCount} commands from ${commandFolders.length - emptyFolders.length} active categories`,
    );
    return commandCount;
}

module.exports = loadCommands;
