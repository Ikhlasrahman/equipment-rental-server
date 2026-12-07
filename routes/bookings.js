import { Router } from "express";
import { ObjectId } from "mongodb";
import { collections } from "../db.js";
import { verifyToken } from "../middlewares/verifyToken.js";
import { verifyOwner, verifyRenter } from "../middlewares/verifyRole.js";
import { unitsFreeBetween } from "../utils/availability.js";
import { completeEndedBookings, rentalPeriods, validateBooking } from "../utils/bookings.js";
import { CURRENCY, stripe } from "../utils/stripe.js";

const router = Router();

// POST /bookings/checkout: a customer books equipment and gets a Stripe Checkout link.
// 1. check the form  2. check availability for those dates  3. work out the total
// 4. save the booking as unpaid/pending  5. create the Stripe page  6. send its URL back
router.post("/checkout", verifyToken, verifyRenter, async (req, res) => {
  const { equipmentId } = req.body ?? {};
  if (!ObjectId.isValid(equipmentId)) return res.status(400).send({ message: "equipmentId is not valid" });
  const equipment = await collections.equipment.findOne({ _id: new ObjectId(equipmentId), status: "approved" });
  if (!equipment) return res.status(404).send({ message: "Equipment not found" });

  const { data, error } = validateBooking(req.body, equipment);
  if (error) return res.status(400).send({ message: error });

  const free = await unitsFreeBetween(equipment, data.start, data.end);
  if (data.quantity > free) {
    return res.status(409).send({
      message: free === 0 ? "This equipment is fully booked for those dates" : `Only ${free} unit(s) are free for those dates`,
    });
  }

  if (!stripe) return res.status(503).send({ message: "Payments are not set up yet (STRIPE_SECRET_KEY)" });

  const { days, periods } = rentalPeriods(equipment.rentalType, data.start, data.end);
  const totalAmount = equipment.price * periods * data.quantity;

  const booking = {
    equipmentId: equipment._id,
    equipment: {
      name: equipment.name,
      image: equipment.image,
      category: equipment.category,
      price: equipment.price,
      rentalType: equipment.rentalType,
    },
    customer: { id: req.user.id, name: req.user.name, email: req.user.email },
    owner: equipment.owner,
    startDate: data.start,
    endDate: data.end,
    days,
    periods,
    quantity: data.quantity,
    totalAmount,
    phone: data.phone,
    address: data.address,
    notes: data.notes,
    paymentStatus: "unpaid",
    bookingStatus: "pending",
    createdAt: new Date(),
  };
  const { insertedId } = await collections.bookings.insertOne(booking);

  try {
    const clientUrl = process.env.CLIENT_URL;
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: req.user.email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: CURRENCY,
            unit_amount: Math.round(totalAmount * 100), // Stripe counts in the smallest unit (poisha)
            product_data: {
              name: equipment.name,
              description: `${data.quantity} unit(s), ${periods} ${equipment.rentalType} period(s): ${req.body.startDate} to ${req.body.endDate}`,
            },
          },
        },
      ],
      metadata: { bookingId: insertedId.toString() },
      success_url: `${clientUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl}/payment/cancelled?equipment=${equipment._id}`,
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60, // the page closes after 31 minutes
    });
    await collections.bookings.updateOne({ _id: insertedId }, { $set: { stripeSessionId: session.id } });
    res.status(201).send({ url: session.url, bookingId: insertedId });
  } catch (stripeError) {
    console.error(stripeError);
    await collections.bookings.deleteOne({ _id: insertedId }); // don't keep a booking nobody can pay
    res.status(502).send({ message: "Couldn't start the payment. Please try again." });
  }
});

// GET /bookings/mine: the logged-in customer's bookings, newest first
router.get("/mine", verifyToken, verifyRenter, async (req, res) => {
  await completeEndedBookings();
  const items = await collections.bookings.find({ "customer.id": req.user.id }).sort({ createdAt: -1 }).toArray();
  res.send(items);
});

// GET /bookings/owner: bookings of the logged-in owner's equipment
router.get("/owner", verifyToken, verifyOwner, async (req, res) => {
  await completeEndedBookings();
  const items = await collections.bookings.find({ "owner.id": req.user.id }).sort({ createdAt: -1 }).toArray();
  res.send(items);
});

// PATCH /bookings/:id/cancel: a customer cancels their own booking before paying
router.patch("/:id/cancel", verifyToken, verifyRenter, async (req, res) => {
  if (!ObjectId.isValid(req.params.id)) return res.status(404).send({ message: "Booking not found" });
  const updated = await collections.bookings.findOneAndUpdate(
    { _id: new ObjectId(req.params.id), "customer.id": req.user.id, paymentStatus: "unpaid", bookingStatus: "pending" },
    { $set: { bookingStatus: "cancelled", cancelledAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!updated) return res.status(400).send({ message: "Only your unpaid, pending bookings can be cancelled" });
  res.send(updated);
});

export default router;
