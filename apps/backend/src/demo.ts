import { Router } from "express";

interface Product {
  id: number;
  name: string;
  price: number;
  category: "audio" | "desk" | "lighting";
  description: string;
}

const seed: Product[] = [
  { id: 1, name: "Arc Desk Light", price: 189, category: "lighting", description: "Warm, dimmable task light." },
  { id: 2, name: "Field Notes Stand", price: 64, category: "desk", description: "Machined aluminum stand." },
  { id: 3, name: "Studio Monitor Pair", price: 420, category: "audio", description: "Compact near-field monitors." },
  { id: 4, name: "Quiet Keys 65", price: 148, category: "desk", description: "Low-profile mechanical keyboard." },
  { id: 5, name: "Halo Clip Mic", price: 96, category: "audio", description: "Clip-on microphone with USB-C." },
  { id: 6, name: "Lumen Floor Lamp", price: 240, category: "lighting", description: "Soft indirect floor lighting." },
];

let products: Product[] = [...seed];
let nextId = 7;
const feedback: Array<{ message: string; category: string; at: string }> = [];

export function resetDemoData(): void {
  products = [...seed];
  nextId = 7;
  feedback.length = 0;
}

export const demoRouter = Router();

demoRouter.get("/products", (req, res) => {
  const limitRaw = Number(req.query.limit ?? 5);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.trunc(limitRaw), 1), 20) : 5;
  const category = typeof req.query.category === "string" ? req.query.category : undefined;
  const filtered = category ? products.filter((product) => product.category === category) : products;
  res.json({
    products: filtered.slice(0, limit),
    total: filtered.length,
    note: "Local Relay demo catalog. Data resets when Relay restarts.",
  });
});

demoRouter.get("/products/:id", (req, res) => {
  const id = Number(req.params.id);
  const product = products.find((item) => item.id === id);
  if (!product) {
    res.status(404).json({ error: `No product with id ${req.params.id}.` });
    return;
  }
  res.json(product);
});

demoRouter.post("/products", (req, res) => {
  const body = req.body as Partial<Product> | undefined;
  if (!body || typeof body.name !== "string" || typeof body.price !== "number" || body.price < 0) {
    res.status(400).json({ error: "Provide a name and a non-negative price." });
    return;
  }
  const product: Product = {
    id: nextId++,
    name: body.name.slice(0, 80),
    price: body.price,
    category: ["audio", "desk", "lighting"].includes(String(body.category))
      ? (body.category as Product["category"])
      : "desk",
    description: typeof body.description === "string" ? body.description.slice(0, 400) : "",
  };
  products.push(product);
  res.status(201).json(product);
});

demoRouter.delete("/products/:id/archive", (req, res) => {
  const id = Number(req.params.id);
  const index = products.findIndex((item) => item.id === id);
  if (index === -1) {
    res.status(404).json({ error: `No product with id ${req.params.id}.` });
    return;
  }
  const [removed] = products.splice(index, 1);
  res.json({ archived: removed, remaining: products.length });
});

demoRouter.post("/feedback", (req, res) => {
  const body = req.body as { message?: unknown; category?: unknown } | undefined;
  if (!body || typeof body.message !== "string" || body.message.trim().length < 3) {
    res.status(400).json({ error: "Feedback needs a message of at least 3 characters." });
    return;
  }
  const category = ["praise", "issue", "idea"].includes(String(body.category)) ? String(body.category) : "praise";
  feedback.push({ message: body.message.slice(0, 500), category, at: new Date().toISOString() });
  res.status(201).json({
    recorded: true,
    category,
    totalFeedback: feedback.length,
    reply:
      category === "issue"
        ? "Thanks — the demo recorded an issue. In a real API this would notify a team."
        : category === "idea"
          ? "Thanks — the demo recorded an idea."
          : "Thanks — the demo recorded your feedback.",
  });
});
