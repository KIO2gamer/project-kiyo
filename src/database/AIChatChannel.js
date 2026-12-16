const mongoose = require("mongoose");

const aiChatChannelSchema = new mongoose.Schema({
    guildId: {
        type: String,
        required: true,
        unique: true,
    },
    channelId: {
        type: String,
        required: true,
    },
    enabled: {
        type: Boolean,
        default: true,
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

// Update the updatedAt field on save (Mongoose 9 compatible)
aiChatChannelSchema.pre("save", function () {
    this.updatedAt = Date.now();
});

module.exports = mongoose.model("AIChatChannel", aiChatChannelSchema);
