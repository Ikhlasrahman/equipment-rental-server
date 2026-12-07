import { Router } from "express";
import { collections } from "../db.js";
import { verifyToken } from "../middlewares/verifyToken.js";
import { verifyOwner } from "../middlewares/verifyRole.js";
import { fillMonths, lastMonths, monthlyStages } from "../utils/analytics.js";
import { completeEndedBookings } from "../utils/bookings.js";

const router = Router();
router.use(verifyToken, verifyOwner);

// GET /owner/analytics: the logged-in owner's own rental business
router.get("/analytics", async (req, res) => {
  await completeEndedBookings();
  const mine = { "owner.id": req.user.id };
  const months = lastMonths(6);

  const [totalEquipment, approvedEquipment, pendingEquipment, totalBookings, completedRentals, earnings, earningMonths] =
    await Promise.all([
      collections.equipment.countDocuments(mine),
      collections.equipment.countDocuments({ ...mine, status: "approved" }),
      collections.equipment.countDocuments({ ...mine, status: "pending" }),
      collections.bookings.countDocuments({ ...mine, paymentStatus: "paid" }),
      collections.bookings.countDocuments({ ...mine, bookingStatus: "completed" }),
      collections.payments.aggregate([{ $match: mine }, { $group: { _id: null, total: { $sum: "$amount" } } }]).toArray(),
      collections.payments.aggregate([{ $match: mine }, ...monthlyStages("createdAt", months, "amount")]).toArray(),
    ]);

  res.send({
    totalEquipment,
    approvedEquipment,
    pendingEquipment,
    totalBookings,
    completedRentals,
    totalEarnings: earnings[0]?.total ?? 0,
    monthly: fillMonths(months, earningMonths).map((m) => ({ month: m.month, rentals: m.count, earnings: m.amount })),
  });
});

export default router;
