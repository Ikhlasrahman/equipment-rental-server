// Adds sample, already-approved equipment so the site isn't empty.
//
//   npm run seed          → add the samples (replaces earlier samples)
//   npm run seed -- --remove → remove the samples only
//
// Every sample has `seed: true`, so running this again never touches
// equipment that real owners added.
import { MongoClient } from "mongodb";

const owner = {
  id: "seed-owner",
  name: "RentNest Demo Owner",
  email: "demo-owner@rentnest.test",
};

const photo = (id) => `https://images.unsplash.com/photo-${id}?w=1200&q=80`;

const samples = [
  {
    name: "Canon EOS Rebel T7i Camera",
    category: "Photography Equipment",
    location: "Dhaka, Gulshan",
    price: 1500,
    rentalType: "daily",
    quantity: 3,
    condition: "like-new",
    brand: "Canon",
    model: "EOS Rebel T7i",
    image: photo("1502920917128-1aa500764cbd"),
    description:
      "24MP DSLR with an 18–55mm kit lens, two batteries and a 64GB card. Great for events, portraits and travel.",
    terms: "Valid NID required. Return with all accessories. Damage is charged at repair cost.",
  },
  {
    name: "Sony Alpha Lens Kit (3 lenses)",
    category: "Photography Equipment",
    location: "Dhaka, Dhanmondi",
    price: 2200,
    rentalType: "daily",
    quantity: 2,
    condition: "good",
    brand: "Sony",
    model: "Alpha E-mount kit",
    image: photo("1516035069371-29a1b244cc32"),
    description:
      "Body plus 35mm f/1.8, 50mm f/1.8 and 85mm f/1.8 primes. Padded bag and lens cleaning kit included.",
    terms: "Pickup and return in person. Late returns are charged one extra day.",
  },
  {
    name: "Steel Scaffolding Set (2 storeys)",
    category: "Construction Equipment",
    location: "Chattogram, Agrabad",
    price: 9000,
    rentalType: "weekly",
    quantity: 4,
    condition: "good",
    brand: "BuildPro",
    model: "SF-200",
    image: photo("1504307651254-35680f356dfd"),
    description:
      "Galvanised steel frames, braces, planks and base jacks for a two-storey façade. Delivery inside the city available.",
    terms: "Site must be reachable by truck. Customer handles assembly unless crew is booked.",
  },
  {
    name: "Chevrolet Camaro (self-drive)",
    category: "Vehicles & Transportation",
    location: "Dhaka, Banani",
    price: 18000,
    rentalType: "daily",
    quantity: 1,
    condition: "like-new",
    brand: "Chevrolet",
    model: "Camaro LT",
    image: photo("1492144534655-ae79c964c9d7"),
    description:
      "Two-door sports coupé for weddings, shoots and special days. Full tank on pickup, insurance included.",
    terms: "Driver must be 25+ with a valid licence. Return with a full tank. 250 km per day included.",
  },
  {
    name: "Power Tiller with Plough",
    category: "Agriculture Equipment",
    location: "Bogura, Sherpur",
    price: 2500,
    rentalType: "daily",
    quantity: 5,
    condition: "good",
    brand: "Kubota",
    model: "Walking tiller",
    image: photo("1574943320219-553eb213f72d"),
    description:
      "Diesel two-wheel tiller with plough and rotary attachment. Ideal for paddy fields and small farms.",
    terms: "Fuel is the renter's cost. Operator can be added for ৳800 per day.",
  },
  {
    name: "MacBook Pro 14-inch",
    category: "Electronics",
    location: "Dhaka, Mirpur",
    price: 6500,
    rentalType: "weekly",
    quantity: 4,
    condition: "like-new",
    brand: "Apple",
    model: "MacBook Pro 14",
    image: photo("1496181133206-80ce9b88a853"),
    description:
      "16GB RAM, 512GB SSD, with charger. Good for editing, coding and presentations.",
    terms: "Wiped and reset on return. Do not install system-level software.",
  },
  {
    name: "Wireless Studio Headphones",
    category: "Electronics",
    location: "Sylhet, Zindabazar",
    price: 400,
    rentalType: "daily",
    quantity: 8,
    condition: "new",
    brand: "Sony",
    model: "WH-1000XM5",
    image: photo("1505740420928-5e560c06d30e"),
    description:
      "Noise-cancelling over-ear headphones with a 30-hour battery and carry case.",
    terms: "Ear cushions are sanitised between rentals. Lost case is charged ৳1,000.",
  },
  {
    name: "Concert Stage Lighting Rig",
    category: "Event Equipment",
    location: "Dhaka, Uttara",
    price: 15000,
    rentalType: "daily",
    quantity: 2,
    condition: "good",
    brand: "Chauvet",
    model: "Stage Pro set",
    image: photo("1492684223066-81342ee5ff30"),
    description:
      "12 LED moving heads, 8 par lights, haze machine and DMX controller. Setup crew available.",
    terms: "Booking needs 3 days' notice. Venue must provide a stable power supply.",
  },
  {
    name: "Banquet Table & Chair Set (50 guests)",
    category: "Event Equipment",
    location: "Khulna, Sonadanga",
    price: 7000,
    rentalType: "daily",
    quantity: 3,
    condition: "good",
    brand: "EventLine",
    model: "Banquet 50",
    image: photo("1464366400600-7168b8af9bc3"),
    description:
      "Round tables, covered chairs, linen and centrepiece stands for a 50-guest dinner or wedding.",
    terms: "Delivery and pickup included inside the city. Stains on linen are charged.",
  },
];

const client = new MongoClient(process.env.MONGODB_URI);
try {
  const equipment = client.db(process.env.DB_NAME).collection("equipment");
  const removed = await equipment.deleteMany({ seed: true });
  console.log(`Removed ${removed.deletedCount} earlier sample(s)`);

  if (!process.argv.includes("--remove")) {
    const now = Date.now();
    const docs = samples.map((item, i) => ({
      ...item,
      status: "approved",
      owner,
      seed: true,
      // Spread the dates a little so "newest first" has a real order
      createdAt: new Date(now - i * 60_000),
      updatedAt: new Date(now - i * 60_000),
    }));
    const result = await equipment.insertMany(docs);
    console.log(`Added ${result.insertedCount} sample listings to ${process.env.DB_NAME}.equipment`);
  }
} finally {
  await client.close();
}
