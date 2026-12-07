import { Router } from "express";
import { ObjectId } from "mongodb";
import { collections } from "../db.js";
import { verifyToken } from "../middlewares/verifyToken.js";
import { verifyAdmin } from "../middlewares/verifyRole.js";
import { STATUSES } from "../utils/equipment.js";
import { fillMonths, lastMonths, monthlyStages } from "../utils/analytics.js";
import { completeEndedBookings } from "../utils/bookings.js";

const ROLES = ["customer", "owner", "admin"];

const router = Router();

// Every route in this file is admin-only
router.use(verifyToken, verifyAdmin);

// GET /admin/equipment?status=pending: all equipment, optionally filtered by status
router.get("/equipment", async (req, res) => {
  const filter = STATUSES.includes(req.query.status) ? { status: req.query.status } : {};
  const items = await collections.equipment.find(filter).sort({ createdAt: -1 }).toArray();
  res.send(items);
});

// PATCH /admin/equipment/:id/status  body: { "status": "approved" | "rejected" | "pending" }
router.patch("/equipment/:id/status", async (req, res) => {
  const { status } = req.body ?? {};
  if (!STATUSES.includes(status)) {
    return res.status(400).send({ message: "status must be pending, approved or rejected" });
  }
  if (!ObjectId.isValid(req.params.id)) {
    return res.status(404).send({ message: "Equipment not found" });
  }

  const updated = await collections.equipment.findOneAndUpdate(
    { _id: new ObjectId(req.params.id) },
    { $set: { status, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!updated) return res.status(404).send({ message: "Equipment not found" });
  res.send(updated);
});

// ---------- Users ----------

// GET /admin/users: every registered user, newest first
router.get("/users", async (req, res) => {
  const users = await collections.users
    .find({}, { projection: { name: 1, email: 1, role: 1, image: 1, phone: 1, createdAt: 1 } })
    .sort({ createdAt: -1 })
    .toArray();
  res.send(users);
});

// PATCH /admin/users/:id/role  body: { role }
router.patch("/users/:id/role", async (req, res) => {
  const { role } = req.body ?? {};
  if (!ROLES.includes(role)) return res.status(400).send({ message: "role must be customer, owner or admin" });
  if (!ObjectId.isValid(req.params.id)) return res.status(404).send({ message: "User not found" });
  if (req.params.id === req.user.id) {
    return res.status(400).send({ message: "You can't change your own role" });
  }

  const updated = await collections.users.findOneAndUpdate(
    { _id: new ObjectId(req.params.id) },
    { $set: { role, updatedAt: new Date() } },
    { returnDocument: "after", projection: { name: 1, email: 1, role: 1 } },
  );
  if (!updated) return res.status(404).send({ message: "User not found" });
  res.send(updated);
});

// DELETE /admin/users/:id: removes the account, its logins and its favorites
router.delete("/users/:id", async (req, res) => {
  if (!ObjectId.isValid(req.params.id)) return res.status(404).send({ message: "User not found" });
  if (req.params.id === req.user.id) return res.status(400).send({ message: "You can't delete yourself" });

  const _id = new ObjectId(req.params.id);
  const { deletedCount } = await collections.users.deleteOne({ _id });
  if (!deletedCount) return res.status(404).send({ message: "User not found" });

  // BetterAuth keeps sessions and linked accounts in their own collections
  const userIdMatch = { userId: { $in: [_id, req.params.id] } };
  await Promise.all([
    collections.sessions.deleteMany(userIdMatch),
    collections.accounts.deleteMany(userIdMatch),
    collections.favorites.deleteMany({ userId: req.params.id }),
  ]);
  res.send({ deleted: true });
});

// ---------- Rentals ----------

const BOOKING_UPDATES = ["confirmed", "completed", "cancelled"];

// GET /admin/bookings?status=: every booking, newest first
router.get("/bookings", async (req, res) => {
  await completeEndedBookings();
  const filter = BOOKING_UPDATES.concat("pending").includes(req.query.status) ? { bookingStatus: req.query.status } : {};
  const items = await collections.bookings.find(filter).sort({ createdAt: -1 }).toArray();
  res.send(items);
});

// PATCH /admin/bookings/:id/status  body: { bookingStatus }
router.patch("/bookings/:id/status", async (req, res) => {
  const { bookingStatus } = req.body ?? {};
  if (!BOOKING_UPDATES.includes(bookingStatus)) {
    return res.status(400).send({ message: "bookingStatus must be confirmed, completed or cancelled" });
  }
  if (!ObjectId.isValid(req.params.id)) return res.status(404).send({ message: "Booking not found" });

  const booking = await collections.bookings.findOne({ _id: new ObjectId(req.params.id) });
  if (!booking) return res.status(404).send({ message: "Booking not found" });
  if (bookingStatus !== "cancelled" && booking.paymentStatus !== "paid") {
    return res.status(400).send({ message: "Only paid bookings can be confirmed or completed" });
  }

  const updated = await collections.bookings.findOneAndUpdate(
    { _id: booking._id },
    { $set: { bookingStatus, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  res.send(updated);
});

// ---------- Analytics ----------

// GET /admin/analytics: numbers for the whole platform
router.get("/analytics", async (req, res) => {
  await completeEndedBookings();
  const months = lastMonths(6);
  const sum = (field) => [{ $group: { _id: null, total: { $sum: `$${field}` } } }];

  const [totalUsers, roleGroups, totalEquipment, pendingApprovals, totalBookings, completedRentals, revenue, bookingMonths, revenueMonths, categoryGroups] =
    await Promise.all([
      collections.users.countDocuments(),
      collections.users.aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }]).toArray(),
      collections.equipment.countDocuments(),
      collections.equipment.countDocuments({ status: "pending" }),
      collections.bookings.countDocuments({ paymentStatus: "paid" }),
      collections.bookings.countDocuments({ bookingStatus: "completed" }),
      collections.payments.aggregate(sum("amount")).toArray(),
      collections.bookings.aggregate([{ $match: { paymentStatus: "paid" } }, ...monthlyStages("createdAt", months)]).toArray(),
      collections.payments.aggregate(monthlyStages("createdAt", months, "amount")).toArray(),
      collections.equipment.aggregate([{ $group: { _id: "$category", count: { $sum: 1 } } }]).toArray(),
    ]);

  const bookingsByMonth = fillMonths(months, bookingMonths);
  const revenueByMonth = fillMonths(months, revenueMonths);

  res.send({
    totalUsers,
    usersByRole: ROLES.map((role) => ({ role, count: roleGroups.find((g) => g._id === role)?.count ?? 0 })),
    totalEquipment,
    pendingApprovals,
    totalBookings,
    completedRentals,
    totalRevenue: revenue[0]?.total ?? 0,
    monthly: bookingsByMonth.map((m, i) => ({ month: m.month, bookings: m.count, revenue: revenueByMonth[i].amount })),
    equipmentByCategory: categoryGroups.map((g) => ({ category: g._id, count: g.count })),
  });
});

export default router;
