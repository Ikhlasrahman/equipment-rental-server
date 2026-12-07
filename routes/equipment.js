import { Router } from "express";
import { ObjectId } from "mongodb";
import { collections } from "../db.js";
import { verifyToken } from "../middlewares/verifyToken.js";
import { verifyOwner, verifyAnyRole } from "../middlewares/verifyRole.js";
import { validateEquipment } from "../utils/equipment.js";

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
  res.send(item);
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
