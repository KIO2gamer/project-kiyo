const { z } = require("zod");

const emptyToUndefined = (value) =>
    typeof value === "string" && value.trim() === "" ? undefined : value;

const optionalNonEmptyString = () =>
    z.preprocess(emptyToUndefined, z.string().trim().min(1).optional());

const optionalUrlString = () =>
    z.preprocess(emptyToUndefined, z.string().trim().url().optional());

const environmentSchema = z
    .object({
        DISCORD_TOKEN: z
            .string({ required_error: "DISCORD_TOKEN is required" })
            .trim()
            .min(1, "DISCORD_TOKEN is required"),
        CLIENTID: optionalNonEmptyString(),
        DISCORD_CLIENT_ID: optionalNonEmptyString(),
        MONGODB_URL: z
            .string({ required_error: "MONGODB_URL is required" })
            .trim()
            .min(1, "MONGODB_URL is required"),
        GUILDID: z.string().optional().default(""),
        BOT_OWNER_ID: optionalNonEmptyString(),
        OWNER_ID: optionalNonEmptyString(),
        DISCORD_CLIENT_SECRET: optionalNonEmptyString(),
        DISCORD_REDIRECT_URI: optionalUrlString(),
        OAUTH_STATE_SECRET: optionalNonEmptyString(),
        USE_LOCAL_OAUTH: z.preprocess(
            (val) => (val === undefined || val === "" ? "false" : String(val).toLowerCase()),
            z.enum(["true", "false"]),
        ),
        OAUTH2_PORT: z.preprocess(
            (val) => (val === undefined || val === "" ? 3000 : val),
            z.coerce.number().int().positive(),
        ),
        NODE_ENV: z.preprocess(
            (val) => (val === undefined || val === "" ? "production" : val),
            z.enum(["development", "test", "production"]),
        ),
    })
    .superRefine((values, ctx) => {
        if (!values.DISCORD_CLIENT_ID && !values.CLIENTID) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["CLIENTID"],
                message: "CLIENTID or DISCORD_CLIENT_ID is required",
            });
        }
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

    return {
        discord: {
            token: values.DISCORD_TOKEN,
            clientId,
            ownerId: values.BOT_OWNER_ID || values.OWNER_ID || null,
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
