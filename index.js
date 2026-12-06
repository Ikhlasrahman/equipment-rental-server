import express from "express";
import cors from "cors";
import { connectDB, collections } from "./db.js";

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