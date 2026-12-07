import { collections } from "../db.js";
import { startOfToday } from "./availability.js";

export const BOOKING_STATUSES = ["pending", "confirmed", "completed", "cancelled"];
const DAY = 24 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// "2026-12-24" -> Date at midnight UTC (or null if it isn't a real date)
export function parseDay(value) {
  if (typeof value !== "string" || !DATE_RE.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

// How many rental periods a booking covers. Both dates count: 10th to 12th = 3 days.
// Weekly and monthly rentals round UP to whole weeks or months.
export function rentalPeriods(rentalType, start, end) {
  const days = Math.round((end - start) / DAY) + 1;
  if (rentalType === "weekly") return { days, periods: Math.ceil(days / 7) };
  if (rentalType === "monthly") return { days, periods: Math.ceil(days / 30) };
  return { days, periods: days };
}

// Checks the booking form. Returns { data } or { error }.
export function validateBooking(body = {}, equipment) {
  const errors = [];
  const start = parseDay(body.startDate);
  const end = parseDay(body.endDate);
  const quantity = Number(body.quantity);
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const address = typeof body.address === "string" ? body.address.trim() : "";
  const notes = typeof body.notes === "string" ? body.notes.trim() : "";

  if (!start) errors.push("startDate must be a date (YYYY-MM-DD)");
  if (!end) errors.push("endDate must be a date (YYYY-MM-DD)");
  if (start && start < startOfToday()) errors.push("startDate can't be in the past");
  if (start && end && end < start) errors.push("endDate must be on or after startDate");
  if (start && end && end - start > 365 * DAY) errors.push("a rental can be at most one year");
  if (!Number.isInteger(quantity) || quantity < 1) errors.push("quantity must be a whole number of at least 1");
  else if (quantity > equipment.quantity) errors.push(`only ${equipment.quantity} unit(s) of this equipment exist`);
  if (!/^\+?[0-9\s-]{7,20}$/.test(phone)) errors.push("phone must be a valid contact number");
  if (!address) errors.push("address is required");
  else if (address.length > 300) errors.push("address must be at most 300 characters");
  if (notes.length > 500) errors.push("notes must be at most 500 characters");

  if (errors.length) return { error: errors.join(", ") };
  return { data: { start, end, quantity, phone, address, notes } };
}

// Paid bookings whose end date has passed become "completed".
// Runs from the cron job and before rental lists and analytics are read.
export async function completeEndedBookings() {
  const result = await collections.bookings.updateMany(
    { bookingStatus: "confirmed", endDate: { $lt: startOfToday() } },
    { $set: { bookingStatus: "completed", completedAt: new Date() } },
  );
  return result.modifiedCount;
}
