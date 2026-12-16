const mongoose = require("mongoose");

const moderationLogSchema = new mongoose.Schema({
    guildId: { type: String, required: true, index: true },
    logNumber: { type: Number, required: false },
    duration: { type: Number, required: false },
    expiresAt: { type: Date, required: false, index: true },
    unbanned: { type: Boolean, default: false },
    action: { type: String, required: true },
    moderator: { type: String, required: true },
    user: { type: String, required: true },
    reason: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
});

moderationLogSchema.index({ guildId: 1, logNumber: 1 }, { unique: true });

// Auto-increment logNumber per guild (Mongoose 9 compatible async pre-save)
moderationLogSchema.pre("save", async function () {
    if (this.isNew && this.logNumber == null) {
        const highestLog = await this.constructor
            .findOne({ guildId: this.guildId })
            .sort("-logNumber");
        this.logNumber = highestLog && highestLog.logNumber ? highestLog.logNumber + 1 : 1;
    }
});

module.exports = mongoose.model("moderationLogs", moderationLogSchema);
