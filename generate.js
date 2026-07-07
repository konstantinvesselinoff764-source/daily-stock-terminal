// This is the "robot." It runs once a day (GitHub Actions triggers it).
// Step 1: grab financial news headlines (free RSS, no API key needed)
// Step 2: send them to Claude with your analysis blueprint
// Step 3: save Claude's answer to data/latest.json so the website can show it

import Anthropic from "@anthropic-ai/sdk";
import Parser from "rss-parser";
import fs from "fs";

const parser = new Parser();
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// Free financial news feeds — add/remove any RSS feed you like here
const FEEDS = [
  "https://feeds.a.dj.com/rss/RSSMarketsMain.xml",
  "https://www.cnbc.com/id/100003114/device/rss/rss.html",
  "https://feeds.finance.yahoo.com/rss/2.0/headline?s=^GSPC&region=US&lang=en-US"
];

async function getNews() {
  let items = [];
  for (const url of FEEDS) {
    try {
      const feed = await parser.parseURL(url);
      items.push(
        ...feed.items.slice(0, 8).map((i) => `- ${i.title}`)
      );
    } catch (err) {
      console.log(`Could not read feed ${url}:`, err.message);
    }
  }
  return items.join("\n");
}

// ===== YOUR BLUEPRINT GOES HERE =====
// Replace the instructions inside this prompt with your own analysis method.
// Keep the "explain your reasoning, don't just say buy" framing — it's safer
// and more honest than blind buy/sell calls.
function buildPrompt(newsText) {
  return `You are a financial news analyst. Here are today's headlines:

${newsText}

Do two things:
1. Summarize the 3-5 most important stories for investors today, in plain language, 1-2 sentences each.
2. List 3 stocks that stand out today based on the news (positive or negative), and for EACH one explain
   WHY it stands out (e.g. "mentioned due to earnings beat", "affected by new tariff news") and what the
   RISK or uncertainty is. Do NOT phrase this as "buy" or "sell" advice — frame it as "worth watching and why."

Respond ONLY in this JSON format, no other text:
{
  "date": "YYYY-MM-DD",
  "summary": ["point 1", "point 2", "..."],
  "watchlist": [
    { "ticker": "XXXX", "reason": "...", "risk": "..." }
  ]
}`;
}

async function main() {
  const newsText = await getNews();

  const message = await anthropic.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 1500,
    messages: [{ role: "user", content: buildPrompt(newsText) }]
  });

  const raw = message.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .replace(/```json|```/g, "")
    .trim();

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    parsed = { date: new Date().toISOString().slice(0, 10), summary: ["Could not parse today's analysis."], watchlist: [] };
  }

  parsed.generated_at = new Date().toISOString();

  fs.mkdirSync("data", { recursive: true });
  fs.writeFileSync("data/latest.json", JSON.stringify(parsed, null, 2));
  console.log("Saved data/latest.json");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
