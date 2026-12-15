const test = require("node:test");
const assert = require("node:assert/strict");
const CommandRegistry = require("../src/utils/commandRegistry");

function command(name, aliases = []) {
    return {
        data: {
            name,
            toJSON: () => ({ name }),
        },
        aliases,
        execute: async () => {},
    };
}

test("registry resolves commands and aliases", () => {
    const registry = new CommandRegistry();
    registry.register(command("ping", ["p"]), "utility");

    assert.equal(registry.get("ping").data.name, "ping");
    assert.equal(registry.get("p").data.name, "ping");
    assert.deepEqual(registry.getCommandsByCategory("utility"), ["ping"]);
});

test("registry rejects duplicate names and aliases", () => {
    const registry = new CommandRegistry();
    registry.register(command("ping", ["p"]), "utility");

    assert.throws(() => registry.register(command("ping"), "utility"), /Duplicate command name/);
    assert.throws(() => registry.register(command("pong", ["p"]), "utility"), /Duplicate command alias/);
});

test("registry replacement leaves the previous set intact when validation fails", () => {
    const registry = new CommandRegistry();
    registry.register(command("ping"), "utility");

    assert.throws(
        () => registry.replace([command("new-command"), { data: {}, execute: null }]),
        /data\.name and an execute function/,
    );
    assert.equal(registry.get("ping").data.name, "ping");
    assert.equal(registry.get("new-command"), null);
});

test("registry replacement swaps a valid command set", () => {
    const registry = new CommandRegistry();
    registry.register(command("ping"), "utility");

    registry.replace([{ command: command("pong"), category: "fun" }]);

    assert.equal(registry.get("ping"), null);
    assert.equal(registry.get("pong").data.name, "pong");
    assert.deepEqual(registry.toJSON(), [{ name: "pong" }]);
});