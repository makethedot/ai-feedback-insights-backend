import "dotenv/config";
import express from "express";
import cors from "cors";
import { feedbackRouter } from "./routes/feedback.js";
import { summarizeRouter } from "./routes/summarize.js";
import { requirePortalPassword } from "./password.js";

const app = express();
const port = Number(process.env.PORT ?? 3001);

app.use(cors());
app.use(express.json({ limit: "10mb" }));

app.use("/api", requirePortalPassword());
app.use("/api/feedback", feedbackRouter);
app.use("/api/summarize", summarizeRouter);

app.listen(port, () => {
  console.log(`Backend listening on http://localhost:${port}`);
});
