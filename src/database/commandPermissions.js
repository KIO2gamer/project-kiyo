const mongoose = require("mongoose");

const commandPermissionsSchema = new mongoose.Schema({
    commandName: {
        type: String,
        required: true,
    },
    guildId: {
        type: String,
        required: true,
        index: true,
    },
    permissions: {
        roles: {
            type: Map,
            of: Boolean,
            default: () => new Map(),
        },
        users: {
            type: Map,
            of: Boolean,
            default: () => new Map(),
        },
    },
    createdAt: {
        type: Date,
        default: Date.now,
    },
    updatedAt: {
        type: Date,
        default: Date.now,
    },
});

commandPermissionsSchema.index({ guildId: 1, commandName: 1 }, { unique: true });

// Update the updatedAt field on save (Mongoose 9 compatible)
commandPermissionsSchema.pre("save", function () {
    this.updatedAt = Date.now();
});

module.exports = mongoose.model("CommandPermissions", commandPermissionsSchema);
