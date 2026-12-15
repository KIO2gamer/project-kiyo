const test = require("node:test");
const assert = require("node:assert/strict");
const { loadConfig } = require("../src/app/config");

const validEnvironment = {
    DISCORD_TOKEN: "token",
    CLIENTID: "client-id",
    MONGODB_URL: "mongodb://localhost:27017/project-kiyo",
};

test("loadConfig normalizes Discord and guild configuration", () => {
    const config = loadConfig({
        ...validEnvironment,
        GUILDID: "guild-one, guild-two,",
        USE_LOCAL_OAUTH: "true",
        OAUTH2_PORT: "3001",
        NODE_ENV: "test",
    });

    assert.deepEqual(config.discord.guildIds, ["guild-one", "guild-two"]);
    assert.equal(config.discord.clientId, "client-id");
    assert.equal(config.oauth.useLocal, true);
    assert.equal(config.oauth.port, 3001);
    assert.equal(config.environment, "test");
});

test("loadConfig accepts the OAuth client ID as the Discord client ID fallback", () => {
    const config = loadConfig({
        DISCORD_TOKEN: "token",
        DISCORD_CLIENT_ID: "oauth-client-id",
        MONGODB_URL: "mongodb://localhost:27017/project-kiyo",
    });

    assert.equal(config.discord.clientId, "oauth-client-id");
});

test("loadConfig fails with actionable required-variable errors", () => {
    assert.throws(
        () => loadConfig({}),
        /DISCORD_TOKEN is required.*MONGODB_URL is required.*CLIENTID or DISCORD_CLIENT_ID is required/,
    );
});
