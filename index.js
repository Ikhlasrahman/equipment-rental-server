import express from "express";
import cors from "cors";
import { connectDB, collections } from "./db.js";
import { verifyToken } from "./middlewares/verifyToken.js";
import {
  verifyRenter,
  verifyOwner,
  verifyAdmin,
  verifyAnyRole,
} from "./middlewares/verifyRole.js";
import equipmentRoutes from "./routes/equipment.js";

const app = express();
const port = process.env.PORT || 5001;

// Middleware: runs on every request, in this order
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
app.use(express.json());

// Health-check route
app.get("/", (req, res) => {
  res.send({ message: "Equipment Rental server is running" });
});

// Temporary test route: proves we can read from the database
app.get("/test-db", async (req, res) => {
  const count = await collections.equipment.countDocuments();
  res.send({ equipmentCount: count });
});

// Any logged-in user: who am I?
app.get("/users/me", verifyToken, verifyAnyRole, (req, res) => {
  res.send(req.user);
});

// Route groups: every path in equipment.js starts with /equipment
app.use("/equipment", equipmentRoutes);

// Temporary role tests (we delete these in Phase 5)
app.get("/test/renter", verifyToken, verifyRenter, (req, res) => res.send({ ok: "renter", user: req.user }));
app.get("/test/owner", verifyToken, verifyOwner, (req, res) => res.send({ ok: "owner", user: req.user }));
app.get("/test/admin", verifyToken, verifyAdmin, (req, res) => res.send({ ok: "admin", user: req.user }));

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