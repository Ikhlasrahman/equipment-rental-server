import { Router } from "express";
import { ObjectId } from "mongodb";
import { collections } from "../db.js";
import { verifyToken } from "../middlewares/verifyToken.js";
import { verifyAdmin } from "../middlewares/verifyRole.js";
import { STATUSES } from "../utils/equipment.js";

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

export default router;
