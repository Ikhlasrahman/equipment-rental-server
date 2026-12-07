import { collections } from "../db.js";

// A booking "holds" units of equipment when it is paid (confirmed),
// or when it is waiting for payment and was created in the last 30 minutes
// (that is how long a Stripe Checkout page stays open).
export const HOLD_MINUTES = 30;

export function holdingBookingsFilter() {
  return {
    $or: [
      { bookingStatus: "confirmed" },
      {
        bookingStatus: "pending",
        createdAt: { $gte: new Date(Date.now() - HOLD_MINUTES * 60 * 1000) },
      },
    ],
  };
}

// Start of today (UTC), so a booking that ends today still counts as "today"
export function startOfToday() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

// Aggregation stages that add "availableNow" to each equipment document:
// its quantity minus the units held by bookings that cover today.
export function availableNowStages() {
  const today = startOfToday();
  return [
    {
      $lookup: {
        from: "bookings",
        let: { equipmentId: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: { $eq: ["$equipmentId", "$$equipmentId"] },
              startDate: { $lte: today },
              endDate: { $gte: today },
              ...holdingBookingsFilter(),
            },
          },
          { $group: { _id: null, units: { $sum: "$quantity" } } },
        ],
        as: "bookedToday",
      },
    },
    {
      $addFields: {
        availableNow: {
          $max: [0, { $subtract: ["$quantity", { $ifNull: [{ $first: "$bookedToday.units" }, 0] }] }],
        },
      },
    },
    { $project: { bookedToday: 0 } },
  ];
}

// How many units are free for the WHOLE period start..end (both dates included)
export async function unitsFreeBetween(equipment, start, end) {
  const [held] = await collections.bookings
    .aggregate([
      {
        $match: {
          equipmentId: equipment._id,
          startDate: { $lte: end }, // the booking starts before our period ends
          endDate: { $gte: start }, // and ends after our period starts = they overlap
          ...holdingBookingsFilter(),
        },
      },
      { $group: { _id: null, units: { $sum: "$quantity" } } },
    ])
    .toArray();
  return Math.max(0, equipment.quantity - (held?.units ?? 0));
}
