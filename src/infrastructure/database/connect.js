const mongoose = require("mongoose");
const Logger = require("../../utils/logger");

async function connectDatabase(mongoUri) {
    if (!mongoUri) {
        throw new Error("MongoDB connection URI is required");
    }

    Logger.log("DATABASE", "Connecting to MongoDB...");
    try {
        await mongoose.connect(mongoUri);
        Logger.success("Connected to MongoDB");
    } catch (error) {
        Logger.error(`MongoDB connection failed: ${error.message}`);
        throw error;
    }
}

async function closeDatabase() {
    if (mongoose.connection.readyState !== 0) {
        await mongoose.connection.close();
    }
}

module.exports = {
    connectDatabase,
    closeDatabase,
};
