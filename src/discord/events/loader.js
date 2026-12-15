const fs = require("fs");
const path = require("path");
const Logger = require("../../utils/logger");

function loadEvents(client, eventsPath) {
    Logger.log("EVENTS", "Loading events...");

    if (!fs.existsSync(eventsPath)) {
        Logger.warn(`Events directory not found: ${eventsPath}`);
        return 0;
    }

    const eventFiles = fs
        .readdirSync(eventsPath)
        .filter((file) => file.endsWith(".js"))
        .sort();
    let eventCount = 0;

    for (const file of eventFiles) {
        const filePath = path.join(eventsPath, file);

        try {
            const event = require(filePath);
            if (!event?.name || typeof event.execute !== "function") {
                throw new Error("Event must provide name and an execute function");
            }

            const handler = (...args) => event.execute(...args);
            if (event.once) {
                client.once(event.name, handler);
            } else {
                client.on(event.name, handler);
            }
            eventCount++;
        } catch (error) {
            Logger.error(`Failed to load event ${filePath}: ${error.message}`);
        }
    }

    Logger.success(`Loaded ${eventCount} events`);
    return eventCount;
}

module.exports = loadEvents;
