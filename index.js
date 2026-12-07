import express from "express";
import cors from "cors";
import { connectDB } from "./db.js";
import { verifyToken } from "./middlewares/verifyToken.js";
import { verifyAnyRole } from "./middlewares/verifyRole.js";
import equipmentRoutes from "./routes/equipment.js";
import adminRoutes from "./routes/admin.js";

const app = express();
const port = process.env.PORT || 5001;

// Middleware: runs on every request, in this order
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
app.use(express.json());

// Health-check route
app.get("/", (req, res) => {
  res.send({ message: "Equipment Rental server is running" });
});

// Any logged-in user: who am I?
app.get("/users/me", verifyToken, verifyAnyRole, (req, res) => {
  res.send(req.user);
});

// Route groups: every path in equipment.js starts with /equipment, and so on
app.use("/equipment", equipmentRoutes);
app.use("/admin", adminRoutes);

// No route matched: answer with JSON instead of Express's HTML page
app.use((req, res) => {
  res.status(404).send({ message: `Not found: ${req.method} ${req.path}` });
});

// Something threw an error: log it, answer with JSON
app.use((error, req, res, next) => {
  console.error(error);
  res.status(error.status || 500).send({ message: error.expose ? error.message : "Server error" });
});

// Local development: connect to the database, then listen on a port.
// On Vercel, the VERCEL variable is set and Vercel runs the exported app itself.
if (!process.env.VERCEL) {
  connectDB()
    .then(() => {
      app.listen(port, () => {
        console.log(`Server listening on http://localhost:${port}`);
      });
    })
    .catch((error) => {
      console.error("❌ MongoDB connection failed:", error.message);
      process.exit(1);
    });
}

// Vercel imports this to handle requests
export default app;
