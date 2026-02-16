/**
 * Server Entry Point
 * Minimal entry point that bootstraps the application
 */

import { createApp, startServer } from "./src/app.js";

const app = createApp();
startServer(app);
