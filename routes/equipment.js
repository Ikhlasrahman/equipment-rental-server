import { Router } from "express";
import { collections } from "../db.js";
import { verifyToken } from "../middlewares/verifyToken.js";
import { verifyOwner } from "../middlewares/verifyRole.js";
import { validateEquipment } from "../utils/equipment.js";

const router = Router();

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

export default router;
