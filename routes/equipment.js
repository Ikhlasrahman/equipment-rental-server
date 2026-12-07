import { Router } from "express";
import { ObjectId } from "mongodb";
import { collections } from "../db.js";
import { verifyToken } from "../middlewares/verifyToken.js";
import { verifyOwner, verifyAnyRole } from "../middlewares/verifyRole.js";
import { CATEGORIES, RENTAL_TYPES, validateEquipment } from "../utils/equipment.js";
import { availableNowStages } from "../utils/availability.js";

const router = Router();

// Find one equipment item by the id in the URL (null if the id is invalid or not found)
function findById(id) {
  if (!ObjectId.isValid(id)) return null;
  return collections.equipment.findOne({ _id: new ObjectId(id) });
}

// Admins can manage everything; owners only their own equipment
function canManage(user, item) {
  return user.role === "admin" || item.owner.id === user.id;
}

// POST /equipment: an owner adds equipment. It starts as "pending" until an admin approves it.
router.post("/", verifyToken, verifyOwner, async (req, res) => {
  const { data, error } = validateEquipment(req.body);
  if (error) return res.status(400).send({ message: error });

  const now = new Date();
  const equipment = {
    ...data,
    status: "pending",
    owner: { id: req.user.id, name: req.user.name, email: req.user.email },
    createdAt: now,
    updatedAt: now,
  };

  const result = await collections.equipment.insertOne(equipment);
  res.status(201).send({ ...equipment, _id: result.insertedId });
});

// Turns "a.b*c" into "a\\.b\\*c" so user text is searched literally, not as a regex
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const SORTS = {
  "price-asc": { price: 1, createdAt: -1 },
  "price-desc": { price: -1, createdAt: -1 },
  newest: { createdAt: -1 },
};

// GET /equipment?search=&category=&rentalType=&minPrice=&maxPrice=&availability=&sort=&page=&limit=
// PUBLIC: approved equipment only. All searching, filtering, sorting and paging happens here
// in MongoDB, so the browser only downloads one page of results.
router.get("/", async (req, res) => {
  const { search, category, rentalType, minPrice, maxPrice, availability, sort } = req.query;
  const match = { status: "approved" };

  if (typeof search === "string" && search.trim()) {
    const pattern = new RegExp(escapeRegex(search.trim().slice(0, 100)), "i");
    match.$or = [{ name: pattern }, { location: pattern }, { category: pattern }];
  }
  if (CATEGORIES.includes(category)) match.category = category;
  if (RENTAL_TYPES.includes(rentalType)) match.rentalType = rentalType;

  const price = {};
  if (Number(minPrice) > 0) price.$gte = Number(minPrice);
  if (Number(maxPrice) > 0) price.$lte = Number(maxPrice);
  if (Object.keys(price).length) match.price = price;

  const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
  const limit = Math.min(24, Math.max(1, Math.floor(Number(req.query.limit)) || 9));

  const pipeline = [{ $match: match }, ...availableNowStages()];
  if (availability === "available") pipeline.push({ $match: { availableNow: { $gt: 0 } } });
  if (availability === "unavailable") pipeline.push({ $match: { availableNow: 0 } });

  pipeline.push({
    // $facet runs two pipelines on the same documents: one page of items + the total count
    $facet: {
      items: [
        { $sort: SORTS[sort] ?? SORTS.newest },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        { $project: { description: 0, terms: 0, "owner.email": 0 } },
      ],
      total: [{ $count: "count" }],
    },
  });

  const [result] = await collections.equipment.aggregate(pipeline).toArray();
  const total = result.total[0]?.count ?? 0;
  res.send({ items: result.items, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

// GET /equipment/featured: PUBLIC, the 6 newest approved items for the home page
router.get("/featured", async (req, res) => {
  const items = await collections.equipment
    .aggregate([
      { $match: { status: "approved" } },
      { $sort: { createdAt: -1 } },
      { $limit: 6 },
      ...availableNowStages(),
      { $project: { description: 0, terms: 0, "owner.email": 0 } },
    ])
    .toArray();
  res.send(items);
});

// GET /equipment/categories: PUBLIC, how many approved items each category has
router.get("/categories", async (req, res) => {
  const counts = await collections.equipment
    .aggregate([{ $match: { status: "approved" } }, { $group: { _id: "$category", count: { $sum: 1 } } }])
    .toArray();
  res.send(CATEGORIES.map((name) => ({ name, count: counts.find((c) => c._id === name)?.count ?? 0 })));
});

// GET /equipment/mine: the logged-in owner's equipment, newest first.
// (This must come BEFORE "/:id", or Express would treat "mine" as an id.)
router.get("/mine", verifyToken, verifyOwner, async (req, res) => {
  const items = await collections.equipment
    .find({ "owner.id": req.user.id })
    .sort({ createdAt: -1 })
    .toArray();
  res.send(items);
});

// GET /equipment/:id: one item. Anyone logged in can see approved equipment;
// pending or rejected equipment is visible only to its owner and admins.
router.get("/:id", verifyToken, verifyAnyRole, async (req, res) => {
  const item = await findById(req.params.id);
  if (!item || (item.status !== "approved" && !canManage(req.user, item))) {
    return res.status(404).send({ message: "Equipment not found" });
  }
  const [withAvailability] = await collections.equipment
    .aggregate([{ $match: { _id: item._id } }, ...availableNowStages()])
    .toArray();
  res.send(withAvailability);
});

// PATCH /equipment/:id: its owner or an admin updates it.
router.patch("/:id", verifyToken, verifyAnyRole, async (req, res) => {
  const item = await findById(req.params.id);
  if (!item) return res.status(404).send({ message: "Equipment not found" });
  if (!canManage(req.user, item)) {
    return res.status(403).send({ message: "Forbidden: not your equipment" });
  }

  const { data, error } = validateEquipment(req.body);
  if (error) return res.status(400).send({ message: error });

  const changes = { ...data, updatedAt: new Date() };
  // When an OWNER edits, the admin must check it again
  if (req.user.role !== "admin") changes.status = "pending";

  const updated = await collections.equipment.findOneAndUpdate(
    { _id: item._id },
    { $set: changes },
    { returnDocument: "after" },
  );
  res.send(updated);
});

// DELETE /equipment/:id: its owner or an admin deletes it.
router.delete("/:id", verifyToken, verifyAnyRole, async (req, res) => {
  const item = await findById(req.params.id);
  if (!item) return res.status(404).send({ message: "Equipment not found" });
  if (!canManage(req.user, item)) {
    return res.status(403).send({ message: "Forbidden: not your equipment" });
  }

  await collections.equipment.deleteOne({ _id: item._id });
  res.send({ deleted: true });
});

export default router;
