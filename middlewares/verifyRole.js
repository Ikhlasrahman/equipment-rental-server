import { ObjectId } from "mongodb";
import { collections } from "../db.js";

// Builds a middleware that only lets the given roles through.
// It reads the role from the DATABASE, not from the token, so when an admin
// changes someone's role it takes effect at once (the token lives for 1 hour).
function verifyRole(...allowedRoles) {
  return async (req, res, next) => {
    const id = req.decoded?.id;
    if (!id || !ObjectId.isValid(id)) {
      return res.status(401).send({ message: "Unauthorized" });
    }

    const user = await collections.users.findOne(
      { _id: new ObjectId(id) },
      { projection: { name: 1, email: 1, role: 1 } },
    );

    if (!user || !allowedRoles.includes(user.role)) {
      return res.status(403).send({ message: "Forbidden: you don't have access" });
    }

    req.user = { id, name: user.name, email: user.email, role: user.role };
    next();
  };
}

export const verifyRenter = verifyRole("customer");
export const verifyOwner = verifyRole("owner");
export const verifyAdmin = verifyRole("admin");
export const verifyAnyRole = verifyRole("customer", "owner", "admin");
