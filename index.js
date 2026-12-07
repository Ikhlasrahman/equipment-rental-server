import express from "express";
import cors from "cors";
import cron from "node-cron";
import { collections, connectDB } from "./db.js";
import { verifyToken } from "./middlewares/verifyToken.js";
import { verifyAnyRole } from "./middlewares/verifyRole.js";
import equipmentRoutes from "./routes/equipment.js";
import adminRoutes from "./routes/admin.js";
import favoriteRoutes from "./routes/favorites.js";
import bookingRoutes from "./routes/bookings.js";
import paymentRoutes, { webhookHandler } from "./routes/payments.js";
import ownerRoutes from "./routes/owner.js";
import { completeEndedBookings } from "./utils/bookings.js";

const app = express();
const port = process.env.PORT || 5001;

// Middleware: runs on every request, in this order
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));

// The Stripe webhook needs the raw body, so it goes BEFORE express.json()
app.post("/payments/webhook", ...webhookHandler);

app.use(express.json());

// Health-check route
app.get("/", (req, res) => {
  res.send({ message: "Equipment Rental server is running" });
});

// PUBLIC: platform numbers for the home page
app.get("/stats", async (req, res) => {
  const [equipment, owners, customers, rentals] = await Promise.all([
    collections.equipment.countDocuments({ status: "approved" }),
    collections.users.countDocuments({ role: "owner" }),
    collections.users.countDocuments({ role: "customer" }),
    collections.bookings.countDocuments({ paymentStatus: "paid" }),
  ]);
  res.send({ equipment, owners, customers, rentals });
});

// Any logged-in user: who am I?
app.get("/users/me", verifyToken, verifyAnyRole, (req, res) => {
  res.send(req.user);
});

// Scheduled job: Vercel Cron calls this once a day with "Authorization: Bearer <CRON_SECRET>"
app.get("/cron/complete-bookings", async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).send({ message: "Unauthorized" });
  }
  res.send({ completed: await completeEndedBookings() });
});

// Route groups: every path in equipment.js starts with /equipment, and so on
app.use("/equipment", equipmentRoutes);
app.use("/favorites", favoriteRoutes);
app.use("/bookings", bookingRoutes);
app.use("/payments", paymentRoutes);
app.use("/owner", ownerRoutes);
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
      // node-cron: every hour, mark paid bookings whose end date has passed as "completed"
      cron.schedule("0 * * * *", () => {
        completeEndedBookings().then((count) => count && console.log(`⏰ Completed ${count} booking(s)`));
      });
    })
    .catch((error) => {
      console.error("❌ MongoDB connection failed:", error.message);
      process.exit(1);
    });
}

// Vercel imports this to handle requests
export default app;
