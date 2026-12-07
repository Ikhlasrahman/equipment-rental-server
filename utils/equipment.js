// The allowed values. The client shows the same lists in its dropdowns.
export const CATEGORIES = [
  "Construction Equipment",
  "Photography Equipment",
  "Vehicles & Transportation",
  "Agriculture Equipment",
  "Electronics",
  "Event Equipment",
];
export const RENTAL_TYPES = ["daily", "weekly", "monthly"];
export const CONDITIONS = ["new", "like-new", "good", "fair"];
export const STATUSES = ["pending", "approved", "rejected"];

// Never trust the browser: check every field the client sends.
// Returns { data } with clean values, or { error } with a message.
export function validateEquipment(body = {}) {
  const errors = [];

  // Required text field, trimmed, with a maximum length
  const text = (key, max) => {
    const value = typeof body[key] === "string" ? body[key].trim() : "";
    if (!value) errors.push(`${key} is required`);
    else if (value.length > max) errors.push(`${key} must be at most ${max} characters`);
    return value;
  };

  const data = {
    name: text("name", 100),
    description: text("description", 2000),
    category: body.category,
    location: text("location", 100),
    price: Number(body.price),
    rentalType: body.rentalType,
    quantity: Number(body.quantity),
    condition: body.condition,
    brand: text("brand", 60),
    model: text("model", 60),
    image: text("image", 500),
    terms: text("terms", 2000),
  };

  if (!CATEGORIES.includes(data.category)) errors.push("category is not valid");
  if (!RENTAL_TYPES.includes(data.rentalType)) errors.push("rentalType is not valid");
  if (!CONDITIONS.includes(data.condition)) errors.push("condition is not valid");
  if (!Number.isFinite(data.price) || data.price <= 0) errors.push("price must be more than 0");
  if (!Number.isInteger(data.quantity) || data.quantity < 1) {
    errors.push("quantity must be a whole number of at least 1");
  }
  // Images are uploaded to imgbb, so only accept imgbb image links
  if (data.image && !data.image.startsWith("https://i.ibb.co/")) {
    errors.push("image must be an imgbb link (https://i.ibb.co/...)");
  }

  return errors.length ? { error: errors.join(", ") } : { data };
}
