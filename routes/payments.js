import express, { Router } from "express";
import { collections } from "../db.js";
import { verifyToken } from "../middlewares/verifyToken.js";
import { verifyRenter } from "../middlewares/verifyRole.js";
import { recordPaidSession, stripe } from "../utils/stripe.js";

const router = Router();

// POST /payments/confirm  body: { sessionId }
// The success page calls this. We ask STRIPE (not the browser) whether the session is paid.
router.post("/confirm", verifyToken, verifyRenter, async (req, res) => {
  if (!stripe) return res.status(503).send({ message: "Payments are not set up yet" });
  const { sessionId } = req.body ?? {};
  if (typeof sessionId !== "string" || !sessionId.startsWith("cs_")) {
    return res.status(400).send({ message: "sessionId is not valid" });
  }

  let session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch {
    return res.status(404).send({ message: "Payment session not found" });
  }

  const booking = await collections.bookings.findOne({ stripeSessionId: session.id });
  if (!booking || booking.customer.id !== req.user.id) {
    return res.status(404).send({ message: "Booking not found" });
  }
  if (session.payment_status !== "paid") {
    return res.status(402).send({ message: "This payment hasn't been completed" });
  }

  const updated = await recordPaidSession(session);
  const payment = await collections.payments.findOne({ stripeSessionId: session.id });
  res.send({ booking: updated, payment });
});

// GET /payments/mine: the customer's payment history
router.get("/mine", verifyToken, verifyRenter, async (req, res) => {
  const items = await collections.payments.find({ "customer.id": req.user.id }).sort({ createdAt: -1 }).toArray();
  res.send(items);
});

// Stripe webhook: Stripe itself tells us when a Checkout Session is paid, even if the
// customer closed the tab before the success page loaded. Needs the RAW body to check
// the signature, so index.js mounts this BEFORE express.json().
export const webhookHandler = [
  express.raw({ type: "application/json" }),
  async (req, res) => {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!stripe || !secret) return res.status(503).send({ message: "Webhook not set up" });

    let event;
    try {
      event = stripe.webhooks.constructEvent(req.body, req.headers["stripe-signature"], secret);
    } catch {
      return res.status(400).send({ message: "Invalid signature" });
    }

    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      await recordPaidSession(event.data.object);
    }
    res.send({ received: true });
  },
];

export default router;
