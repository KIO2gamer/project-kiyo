const express = require("express");
const axios = require("axios");
const path = require("path");
const crypto = require("crypto");
const TempOAuth2Storage = require("../database/tempOAuth2Storage");
const Logger = require("../../../utils/logger");
const { logError } = require("../../../utils/errorHandler");

function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

class OAuth2Handler {
    constructor() {
        this.app = express();
        this.server = null;
        this.setupRoutes();
    }

    setupRoutes() {
        // Serve static files for the callback page
        this.app.use(express.static(path.join(__dirname, "../public")));

        // OAuth2 callback route
        this.app.get("/callback", async (req, res) => {
            const { code, state, error } = req.query;

            if (error) {
                return res
                    .status(400)
                    .send(
                        this.renderErrorPage(
                            `There was an error during authorization: ${escapeHtml(error)}`,
                        ),
                    );
            }

            if (!code || !state) {
                return res
                    .status(400)
                    .send(this.renderErrorPage("Missing required parameters. Please try again."));
            }

            try {
                const statePayload = this.verifyState(state);
                if (!statePayload) {
                    return res.status(400).send(this.renderErrorPage("Invalid or expired state."));
                }

                // Exchange code for access token
                const tokenResponse = await axios.post(
                    "https://discord.com/api/oauth2/token",
                    new URLSearchParams({
                        client_id: process.env.DISCORD_CLIENT_ID || process.env.CLIENTID,
                        client_secret: process.env.DISCORD_CLIENT_SECRET,
                        grant_type: "authorization_code",
                        code: String(code),
                        redirect_uri: process.env.DISCORD_REDIRECT_URI,
                    }),
                    {
                        headers: {
                            "Content-Type": "application/x-www-form-urlencoded",
                        },
                    },
                );

                const { access_token, refresh_token, expires_in } = tokenResponse.data;

                // Get user info to get the user ID
                const userResponse = await axios.get("https://discord.com/api/users/@me", {
                    headers: {
                        Authorization: `Bearer ${access_token}`,
                    },
                });

                const userId = userResponse.data.id;

                // Cross-check state user with OAuth user to prevent misuse
                if (userId !== statePayload.userId) {
                    return res
                        .status(400)
                        .send(this.renderErrorPage("State/user mismatch. Please retry the flow."));
                }

                // Get user's connections
                const connectionsResponse = await axios.get(
                    "https://discord.com/api/users/@me/connections",
                    {
                        headers: {
                            Authorization: `Bearer ${access_token}`,
                        },
                    },
                );

                const connections = connectionsResponse.data;
                const youtubeConnection = connections.find((conn) => conn.type === "youtube");

                // Store the access token temporarily
                const expiresAt = new Date(Date.now() + expires_in * 1000);
                await TempOAuth2Storage.findOneAndUpdate(
                    { userId, guildId: statePayload.guildId },
                    {
                        userId,
                        guildId: statePayload.guildId,
                        accessToken: access_token,
                        refreshToken: refresh_token,
                        expiresAt,
                    },
                    { upsert: true, new: true },
                );

                if (youtubeConnection) {
                    const safeChannelName = escapeHtml(youtubeConnection.name);
                    res.send(`
                        <html>
                            <head>
                                <title>Authorization Successful</title>
                                <style>
                                    body { font-family: Arial, sans-serif; text-align: center; padding: 50px; }
                                    .success { color: #00ff00; }
                                    .info { color: #0066cc; }
                                </style>
                            </head>
                            <body>
                                <h1 class="success">✅ Authorization Successful!</h1>
                                <p class="info">YouTube channel found: <strong>${safeChannelName}</strong></p>
                                <p>You can now close this window and click "I've Already Authorized" in Discord to complete the verification process.</p>
                            </body>
                        </html>
                    `);
                } else {
                    res.send(`
                        <html>
                            <head>
                                <title>No YouTube Connection</title>
                                <style>
                                    body { font-family: Arial, sans-serif; text-align: center; padding: 50px; }
                                    .warning { color: #ffa500; }
                                </style>
                            </head>
                            <body>
                                <h1 class="warning">⚠️ No YouTube Connection Found</h1>
                                <p>Authorization was successful, but no YouTube channel is connected to your Discord account.</p>
                                <p>Please connect your YouTube channel in Discord Settings → Connections and try again.</p>
                            </body>
                        </html>
                    `);
                }
            } catch (error) {
                logError("OAuth2 callback error", error, { category: "API" });
                res.send(`
                    <html>
                        <head>
                            <title>Server Error</title>
                            <style>
                                body { font-family: Arial, sans-serif; text-align: center; padding: 50px; }
                                .error { color: #ff0000; }
                            </style>
                        </head>
                        <body>
                            <h1 class="error">❌ Server Error</h1>
                            <p>An error occurred while processing your authorization. Please try again.</p>
                        </body>
                    </html>
                `);
            }
        });

        // Health check route
        this.app.get("/health", (req, res) => {
            res.json({ status: "OK", timestamp: new Date().toISOString() });
        });
    }

    start(port = 3000) {
        return new Promise((resolve, reject) => {
            this.server = this.app.listen(port, (err) => {
                if (err) {
                    reject(err);
                } else {
                    Logger.success(`OAuth2 callback server running on port ${port}`);
                    resolve();
                }
            });
        });
    }

    stop() {
        return new Promise((resolve) => {
            if (this.server) {
                this.server.close(() => {
                    Logger.log("INFO", "OAuth2 callback server stopped");
                    resolve();
                });
            } else {
                resolve();
            }
        });
    }

    renderErrorPage(message) {
        return `
            <html>
                <head>
                    <title>Authorization Error</title>
                    <style>
                        body { font-family: Arial, sans-serif; text-align: center; padding: 50px; }
                        .error { color: #ff0000; }
                    </style>
                </head>
                <body>
                    <h1 class="error">Authorization Error</h1>
                    <p>${escapeHtml(message)}</p>
                    <p>You can close this window and try again.</p>
                </body>
            </html>
        `;
    }

    verifyState(state) {
        try {
            if (!state || typeof state !== "string") return null;
            const secret = process.env.OAUTH_STATE_SECRET || process.env.DISCORD_CLIENT_SECRET;
            if (!secret) return null;

            const parts = state.split(".");
            if (parts.length !== 2) return null;
            const [payloadB64, signature] = parts;
            if (!payloadB64 || !signature) return null;

            const expectedSig = crypto
                .createHmac("sha256", secret)
                .update(payloadB64)
                .digest("base64url");

            const sigBuf = Buffer.from(signature, "utf8");
            const expectedBuf = Buffer.from(expectedSig, "utf8");
            if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
                return null;
            }

            const payloadJson = Buffer.from(payloadB64, "base64url").toString("utf8");
            const payload = JSON.parse(payloadJson);

            if (
                !payload ||
                typeof payload.userId !== "string" ||
                typeof payload.guildId !== "string" ||
                typeof payload.iat !== "number"
            ) {
                return null;
            }

            // Expire after 15 minutes (allow 60s clock skew)
            const age = Date.now() - payload.iat;
            if (age < -60000 || age > 15 * 60 * 1000) return null;

            return payload;
        } catch (error) {
            Logger.error(`State verification failed: ${error.message}`);
            return null;
        }
    }
}

module.exports = OAuth2Handler;
