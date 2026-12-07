import { Router } from "express";
import { ObjectId } from "mongodb";
import { collections } from "../db.js";
import { verifyToken } from "../middlewares/verifyToken.js";
import { verifyRenter } from "../middlewares/verifyRole.js";

const router = Router();

// Favorites belong to customers (renters) only
router.use(verifyToken, verifyRenter);

// GET /favorites: my favorites, each with its equipment, newest first
router.get("/", async (req, res) => {
  const items = await collections.favorites
    .aggregate([
      { $match: { userId: req.user.id } },
      { $sort: { createdAt: -1 } },
      { $lookup: { from: "equipment", localField: "equipmentId", foreignField: "_id", as: "equipment" } },
      { $unwind: "$equipment" }, // drops favorites whose equipment was deleted
      { $project: { "equipment.description": 0, "equipment.terms": 0 } },
    ])
    .toArray();
  res.send(items);
});

// GET /favorites/ids: just the equipment ids, so pages can show a filled heart
router.get("/ids", async (req, res) => {
  const items = await collections.favorites
    .find({ userId: req.user.id }, { projection: { equipmentId: 1 } })
    .toArray();
  res.send(items.map((item) => item.equipmentId.toString()));
});

// POST /favorites  body: { equipmentId }
router.post("/", async (req, res) => {
  const { equipmentId } = req.body ?? {};
  if (!ObjectId.isValid(equipmentId)) return res.status(400).send({ message: "equipmentId is not valid" });

  const equipment = await collections.equipment.findOne({ _id: new ObjectId(equipmentId), status: "approved" });
  if (!equipment) return res.status(404).send({ message: "Equipment not found" });

  // upsert: insert only if this user hasn't saved it yet, so double clicks can't make duplicates
  await collections.favorites.updateOne(
    { userId: req.user.id, equipmentId: equipment._id },
    { $setOnInsert: { createdAt: new Date() } },
    { upsert: true },
  );
  res.status(201).send({ saved: true });
});

// DELETE /favorites/:equipmentId
router.delete("/:equipmentId", async (req, res) => {
  if (!ObjectId.isValid(req.params.equipmentId)) return res.status(404).send({ message: "Favorite not found" });
  await collections.favorites.deleteOne({ userId: req.user.id, equipmentId: new ObjectId(req.params.equipmentId) });
  res.send({ removed: true });
});

export default router;
