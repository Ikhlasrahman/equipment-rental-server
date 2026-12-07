import Stripe from "stripe";
import { collections } from "../db.js";

// null until STRIPE_SECRET_KEY is set, so the rest of the server still runs without it
export const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
export const CURRENCY = (process.env.STRIPE_CURRENCY || "bdt").toLowerCase();

// Called after Stripe says a Checkout Session is paid (from the success page AND the webhook).
// It is safe to run twice for the same session: the second run changes nothing.
export async function recordPaidSession(session) {
  if (session.payment_status !== "paid") return null;
  const bookingId = session.metadata?.bookingId;
  const booking = await collections.bookings.findOne({ stripeSessionId: session.id });
  if (!booking || booking._id.toString() !== bookingId) return null;

  const transactionId =
    typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
  const now = new Date();

  if (booking.paymentStatus !== "paid") {
    await collections.bookings.updateOne(
      { _id: booking._id },
      {
        $set: {
          paymentStatus: "paid",
          // a booking an admin cancelled while the customer was paying stays cancelled
          bookingStatus: booking.bookingStatus === "pending" ? "confirmed" : booking.bookingStatus,
          transactionId,
          paidAt: now,
        },
      },
    );
  }

  // One payment record per Checkout Session ($setOnInsert only writes when it's new)
  await collections.payments.updateOne(
    { stripeSessionId: session.id },
    {
      $setOnInsert: {
        stripeSessionId: session.id,
        transactionId,
        bookingId: booking._id,
        equipmentId: booking.equipmentId,
        equipmentName: booking.equipment.name,
        customer: booking.customer,
        owner: booking.owner,
        amount: session.amount_total / 100,
        currency: session.currency,
        status: "paid",
        createdAt: now,
      },
    },
    { upsert: true },
  );

  return collections.bookings.findOne({ _id: booking._id });
}
