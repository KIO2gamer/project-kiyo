const { z } = require("zod");

const environmentSchema = z.object({
    DISCORD_TOKEN: z.string().min(1, "DISCORD_TOKEN is required"),
    CLIENTID: z.string().min(1, "CLIENTID is required").optional(),
    DISCORD_CLIENT_ID: z.string().min(1).optional(),
    MONGODB_URL: z.string().min(1, "MONGODB_URL is required"),
    GUILDID: z.string().optional().default(""),
    DISCORD_CLIENT_SECRET: z.string().min(1).optional(),
    DISCORD_REDIRECT_URI: z.string().url().optional(),
    OAUTH_STATE_SECRET: z.string().min(1).optional(),
    USE_LOCAL_OAUTH: z.enum(["true", "false"]).default("false"),
    OAUTH2_PORT: z.coerce.number().int().positive().default(3000),
    NODE_ENV: z.enum(["development", "test", "production"]).default("production"),
});

function loadConfig(environment = process.env) {
    const parsed = environmentSchema.safeParse(environment);

    if (!parsed.success) {
        const details = parsed.error.issues
            .map((issue) => `${issue.path.join(".") || "environment"}: ${issue.message}`)
            .join("; ");
        throw new Error(`Invalid environment configuration: ${details}`);
    }

    const values = parsed.data;
    const clientId = values.DISCORD_CLIENT_ID || values.CLIENTID;

    if (!clientId) {
        throw new Error("Invalid environment configuration: CLIENTID or DISCORD_CLIENT_ID is required");
    }

    return {
        discord: {
            token: values.DISCORD_TOKEN,
            clientId,
            guildIds: values.GUILDID
                .split(",")
                .map((guildId) => guildId.trim())
                .filter(Boolean),
        },
        database: {
            mongoUri: values.MONGODB_URL,
        },
        oauth: {
            clientId: values.DISCORD_CLIENT_ID || clientId,
            clientSecret: values.DISCORD_CLIENT_SECRET,
            redirectUri: values.DISCORD_REDIRECT_URI,
            stateSecret: values.OAUTH_STATE_SECRET,
            useLocal: values.USE_LOCAL_OAUTH === "true",
            port: values.OAUTH2_PORT,
        },
        environment: values.NODE_ENV,
        presence: {
            activity: {
                name: "with Discord.js",
                type: "Playing",
            },
            status: "online",
        },
    };
}

module.exports = {
    environmentSchema,
    loadConfig,
};
