const mongoose = require("mongoose");

const custom_commands_schema = new mongoose.Schema({
    guildId: { type: String, required: true, index: true },
    name: { type: String, required: true },
    message: { type: String, required: true },
    alias_name: { type: String },
});

custom_commands_schema.index({ guildId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model("custom_commands", custom_commands_schema);
