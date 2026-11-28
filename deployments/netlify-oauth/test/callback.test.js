const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const test = require("node:test");
const { escapeHtml, handler, verifyState } = require("../netlify/functions/callback");

const secret = "test-oauth-state-secret";
const now = Date.now();

function createState(payload) {
    const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const signature = crypto
        .createHmac("sha256", secret)
        .update(encodedPayload)
        .digest("base64url");
    return `${encodedPayload}.${signature}`;
}

test("accepts a signed, current state token", () => {
    const payload = { userId: "123", guildId: "456", iat: now };
    assert.deepEqual(verifyState(createState(payload), secret, now), payload);
});

test("rejects malformed or tampered state tokens", () => {
    const validState = createState({ userId: "123", guildId: "456", iat: now });
    const [payload, signature] = validState.split(".");

    assert.equal(verifyState("not-a-state", secret, now), null);
    assert.equal(verifyState(`${payload}.${signature.slice(0, -1)}x`, secret, now), null);
    assert.equal(verifyState(validState, "", now), null);
});

test("rejects expired, future-dated, and incomplete state payloads", () => {
    assert.equal(
        verifyState(
            createState({ userId: "123", guildId: "456", iat: now - 900_001 }),
            secret,
            now,
        ),
        null,
    );
    assert.equal(
        verifyState(createState({ userId: "123", guildId: "456", iat: now + 60_001 }), secret, now),
        null,
    );
    assert.equal(verifyState(createState({ userId: "123", iat: now }), secret, now), null);
});

test("rejects the callback before making external requests when state is invalid", async () => {
    const response = await handler({
        httpMethod: "GET",
        queryStringParameters: { code: "authorization-code", state: "invalid" },
    });

    assert.equal(response.statusCode, 400);
});

test("escapes callback-provided HTML", () => {
    assert.equal(
        escapeHtml(`<script title="x">&'`),
        "&lt;script title=&quot;x&quot;&gt;&amp;&#39;",
    );
});

test("escapes Discord's OAuth error in the response page", async () => {
    const response = await handler({
        httpMethod: "GET",
        queryStringParameters: { error: '<script>alert("x")</script>' },
    });

    assert.equal(response.statusCode, 400);
    assert.doesNotMatch(response.body, /<script>/);
    assert.match(response.body, /&lt;script&gt;/);
});
