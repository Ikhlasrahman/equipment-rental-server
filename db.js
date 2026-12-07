import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI;
if (!uri) {
  throw new Error("MONGODB_URI is missing. Add it to server/.env");
}

// One client for the whole app. It keeps a pool of connections open and reuses them.
const client = new MongoClient(uri);

export const db = client.db(process.env.DB_NAME || "equipmentRental");

// Every collection in one place, so route files just import what they need
export const collections = {
  users: db.collection("user"), // BetterAuth's default collection name
  equipment: db.collection("equipment"),
  bookings: db.collection("bookings"),
  favorites: db.collection("favorites"),
  payments: db.collection("payments"),
  sessions: db.collection("session"), // BetterAuth logins
  accounts: db.collection("account"), // BetterAuth password / Google links
};

export async function connectDB() {
  await client.connect();
  await db.command({ ping: 1 }); // a cheap round trip to prove the connection works
  console.log("✅ Connected to MongoDB");
}