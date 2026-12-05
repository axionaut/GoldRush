/**
 * SlopIndex Forensic Engine
 * Pure deterministic heuristic detector + De-Slop rewriter (Zero external dependencies).
 */

const AI_CLICHES = [
  { phrase: "in today's fast-paced", weight: 10, replaceWith: "today" },
  { phrase: "in an era where", weight: 9, replaceWith: "today" },
  { phrase: "delve into", weight: 9, replaceWith: "look at" },
  { phrase: "delve", weight: 8, replaceWith: "look" },
  { phrase: "tapestry", weight: 10, replaceWith: "mix" },
  { phrase: "unleash the power", weight: 10, replaceWith: "use" },
  { phrase: "unlock the power", weight: 10, replaceWith: "use" },
  { phrase: "unleash", weight: 7, replaceWith: "use" },
  { phrase: "elevate your", weight: 8, replaceWith: "improve your" },
  { phrase: "elevate", weight: 6, replaceWith: "improve" },
  { phrase: "game-changer", weight: 9, replaceWith: "useful shift" },
  { phrase: "game changer", weight: 9, replaceWith: "useful shift" },
  { phrase: "revolutionize", weight: 8, replaceWith: "change" },
  { phrase: "revolutionary", weight: 7, replaceWith: "new" },
  { phrase: "seamless", weight: 6, replaceWith: "smooth" },
  { phrase: "seamlessly", weight: 7, replaceWith: "smoothly" },
  { phrase: "cutting-edge", weight: 7, replaceWith: "modern" },
  { phrase: "supercharge", weight: 8, replaceWith: "speed up" },
  { phrase: "streamline", weight: 6, replaceWith: "simplify" },
  { phrase: "empower", weight: 6, replaceWith: "help" },
  { phrase: "ever-evolving landscape", weight: 10, replaceWith: "market" },
  { phrase: "digital landscape", weight: 8, replaceWith: "web" },
  { phrase: "landscape", weight: 5, replaceWith: "space" },
  { phrase: "foster", weight: 5, replaceWith: "build" },
  { phrase: "underscore", weight: 6, replaceWith: "show" },
  { phrase: "testament to", weight: 8, replaceWith: "proof of" },
  { phrase: "pivotal", weight: 6, replaceWith: "key" },
  { phrase: "realm of", weight: 7, replaceWith: "world of" },
  { phrase: "harness the power", weight: 9, replaceWith: "use" },
  { phrase: "harness", weight: 6, replaceWith: "use" },
  { phrase: "synergy", weight: 8, replaceWith: "fit" },
  { phrase: "robust", weight: 5, replaceWith: "solid" },
  { phrase: "holistic", weight: 7, replaceWith: "full" },
  { phrase: "beacon of", weight: 8, replaceWith: "example of" },
  { phrase: "dive deep", weight: 7, replaceWith: "look closely" },
  { phrase: "take your .* to the next level", weight: 10, replaceWith: "improve your work", isRegex: true },
  { phrase: "not just [^,.]{2,40}, it(?:'s| is)", weight: 10, replaceWith: "it is", isRegex: true },
  { phrase: "more than just [^,.]{2,40}, it(?:'s| is)", weight: 10, replaceWith: "it is", isRegex: true },
  { phrase: "whether you(?:'re| are) a .* or a", weight: 9, replaceWith: "for", isRegex: true }
];

const EMOJI_BULLET_RE = /^\s*(?:[-*]\s*)?(?:🚀|✨|🔥|💡|⚡|🎯|🌟|✅|📌|👉|🧠|💎|🛠️|📈|🌐)/u;

function splitSentences(text) {
  return text
    .replace(/\r\n/g, "\n")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).filter(Boolean).length >= 3);
}

function getWords(text) {
  return text.trim().split(/\s+/).filter(Boolean);
}

export function analyzeSlop(rawText, label = "Untitled Copy") {
  const text = String(rawText || "").trim();
  if (!text) {
    return {
      label,
      wordCount: 0,
      score: 0,
      verdict: "Nothing to Roast Yet",
      grade: "—",
      flags: [],
      metrics: {
        clicheHits: 0,
        emDashPer100: 0,
        emojiBullets: 0,
        burstinessStd: 0,
        concreteDensity: 0
      }
    };
  }

  const words = getWords(text);
  const wordCount = words.length;
  const lower = text.toLowerCase();
  const flags = [];

  // 1. AI Cliché Lexicon
  let clichePoints = 0;
  let clicheHits = 0;
  for (const item of AI_CLICHES) {
    let matchedText = null;
    if (item.isRegex) {
      const re = new RegExp(item.phrase, "i");
      const m = text.match(re);
      if (m) matchedText = m[0];
    } else if (lower.includes(item.phrase)) {
      matchedText = item.phrase;
    }
    if (matchedText) {
      clicheHits += 1;
      clichePoints += item.weight;
      flags.push({
        type: "AI Cliché",
        snippet: matchedText,
        note: `Swap for plain English like "${item.replaceWith}".`
      });
    }
  }
  const clicheScore = Math.min(48, clichePoints);

  // 2. Em-Dash Spam (— or --)
  const emDashMatches = text.match(/—|--/g) || [];
  const emDashCount = emDashMatches.length;
  const emDashPer100 = wordCount > 0 ? Number(((emDashCount / wordCount) * 100).toFixed(2)) : 0;
  let emDashScore = 0;
  if (emDashCount >= 2 && emDashPer100 >= 1.2) {
    emDashScore = Math.min(18, Math.round(emDashPer100 * 4));
    flags.push({
      type: "Em-Dash Spam",
      snippet: `${emDashCount} em-dashes (${emDashPer100} per 100 words)`,
      note: "LLMs lean heavily on em-dashes for dramatic pauses."
    });
  }

  // 3. Emoji Bullet Spam
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let emojiBullets = 0;
  for (const line of lines) {
    if (EMOJI_BULLET_RE.test(line)) {
      emojiBullets += 1;
    }
  }
  let emojiScore = 0;
  if (emojiBullets >= 2) {
    emojiScore = Math.min(18, emojiBullets * 4);
    flags.push({
      type: "Emoji Bullet Fluff",
      snippet: `${emojiBullets} lines start with hype emojis (🚀/✨/🔥)`,
      note: "Classic LinkedIn/ChatGPT listicle template."
    });
  }

  // 4. Robotic Sentence Rhythm (Low Burstiness)
  const sentences = splitSentences(text);
  let burstinessStd = 0;
  let rhythmScore = 0;
  if (sentences.length >= 3) {
    const lengths = sentences.map((s) => getWords(s).length);
    const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
    const variance = lengths.reduce((a, b) => a + (b - mean) ** 2, 0) / lengths.length;
    burstinessStd = Number(Math.sqrt(variance).toFixed(1));
    if (burstinessStd < 4.5 && mean >= 10) {
      rhythmScore = 10;
      flags.push({
        type: "Uniform Cadence",
        snippet: `Sentence std-dev ${burstinessStd} words (mean ${mean.toFixed(1)})`,
        note: "Human writing mixes short punchy lines with longer explanations."
      });
    }
  }

  // 5. Hype-to-Concrete Ratio (lack of numbers, prices, code ticks, dates, metrics)
  const concreteMatches = text.match(/(?:\$\d+|\d+%|\b\d{2,}\b|`[^`]+`|https?:\/\/)/g) || [];
  const concreteDensity = wordCount > 0 ? Number(((concreteMatches.length / wordCount) * 100).toFixed(2)) : 0;
  let concreteScore = 0;
  if (wordCount >= 35 && concreteMatches.length === 0 && clicheHits >= 2) {
    concreteScore = 10;
    flags.push({
      type: "Zero Concrete Facts",
      snippet: "0 numbers, prices, metrics, or code snippets detected",
      note: "All abstract promises, zero verifiable specifics."
    });
  } else if (concreteMatches.length >= 2 && clicheHits <= 1) {
    // Grounded human bonus
    concreteScore = -6;
  }

  const rawTotal = clicheScore + emDashScore + emojiScore + rhythmScore + concreteScore;
  const score = Math.max(0, Math.min(100, Math.round(rawTotal)));

  let verdict = "100% Organic Human-Made";
  let grade = "A";
  if (score >= 75) {
    verdict = "Certified Pure Uncut AI Slop";
    grade = "F";
  } else if (score >= 50) {
    verdict = "Heavy LLM Marketing Soup";
    grade = "D";
  } else if (score >= 28) {
    verdict = "Suspiciously Vibe-Coded";
    grade = "C";
  } else if (score >= 12) {
    verdict = "Mostly Human (Light Polish)";
    grade = "B";
  }

  return {
    label,
    wordCount,
    score,
    verdict,
    grade,
    flags,
    metrics: {
      clicheHits,
      emDashPer100,
      emojiBullets,
      burstinessStd,
      concreteDensity
    }
  };
}

export function deslopText(rawText) {
  let out = String(rawText || "");

  // Strip hype emoji bullets at line starts
  out = out
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/^\s*(?:[-*]\s*)?(?:🚀|✨|🔥|💡|⚡|🎯|🌟|✅|📌|👉|🧠|💎|🛠️|📈|🌐)+\s*/u, "- "))
    .join("\n");

  // Replace AI clichés cleanly
  for (const item of AI_CLICHES) {
    if (item.isRegex) {
      out = out.replace(new RegExp(item.phrase, "gi"), item.replaceWith);
    } else {
      const escaped = item.phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      out = out.replace(new RegExp(`\\b${escaped}\\b`, "gi"), item.replaceWith);
    }
  }

  // Replace em-dash spam with crisp punctuation
  out = out.replace(/\s*—\s*/g, ", ").replace(/\s*--\s*/g, ", ");

  // Tidy whitespace & capitalization after comma/period cleanup
  out = out
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/([.!?]\s+|^\s*)([a-z])/gm, (m, prefix, ch) => prefix + ch.toUpperCase())
    .trim();

  return out;
}
