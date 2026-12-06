import express from "express";
import cors from "cors";

const app = express();
const port = process.env.PORT || 5001;

// Middleware: runs on every request, in this order
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
app.use(express.json()); // turns a JSON request body into req.body

// Health-check route
app.get("/", (req, res) => {
  res.send({ message: "Equipment Rental server is running" });
});

app.listen(port, () => {
  console.log(`Server listening on http://localhost:${port}`);
});
