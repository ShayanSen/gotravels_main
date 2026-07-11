import express from "express";
import OpenAI from "openai";
import { protect } from "../middleware/auth.js";
import Package from "../models/Package.js";

const router = express.Router();

const interestAliases = {
  beach: ["beach", "beaches", "coast", "coastal", "sea", "water", "watersports", "water sports"],
  beaches: ["beach", "beaches", "coast", "coastal", "sea", "water", "watersports", "water sports"],
  hill: ["hill", "hills", "hill station", "hill stations", "mountain", "mountains", "trek", "trekking", "nature"],
  hills: ["hill", "hills", "hill station", "hill stations", "mountain", "mountains", "trek", "trekking", "nature"],
  mountain: ["hill", "hills", "hill station", "mountain", "mountains", "trek", "trekking", "nature"],
  mountains: ["hill", "hills", "hill station", "mountain", "mountains", "trek", "trekking", "nature"],
  adventure: ["adventure", "trek", "trekking", "rafting", "camping", "paragliding", "scuba"],
  culture: ["culture", "cultural", "heritage", "history", "temple", "fort", "palace", "museum"],
  food: ["food", "local food", "cafe", "cafes", "cuisine", "food walk"],
  shopping: ["shopping", "market", "markets", "bazaar"],
  wildlife: ["wildlife", "nature", "forest", "safari"],
  relaxation: ["relaxation", "relax", "calm", "resort", "backwaters", "beach"]
};

const internationalDestinations = [
  "dubai",
  "abu dhabi",
  "singapore",
  "bali",
  "maldives",
  "thailand",
  "bangkok",
  "phuket",
  "paris",
  "london",
  "switzerland",
  "new york",
  "usa",
  "australia",
  "sri lanka",
  "nepal",
  "bhutan"
];

const travelStyles = ["relaxation", "adventure", "culture", "family", "luxury", "budget"];

const stopWords = new Set([
  "a",
  "about",
  "ai",
  "an",
  "and",
  "below",
  "book",
  "budget",
  "can",
  "find",
  "for",
  "give",
  "guide",
  "i",
  "in",
  "less",
  "looking",
  "me",
  "need",
  "package",
  "packages",
  "plan",
  "please",
  "rs",
  "show",
  "suggest",
  "than",
  "to",
    "travel",
    "trip",
    "under",
    "vacation",
    "want",
    "with"
  ]);

function normalizeText(value = "") {
  return String(value).toLowerCase().trim();
}

function normalizeList(items = []) {
  return items.map(normalizeText).filter(Boolean);
}

function expandInterestTerms(term) {
  return interestAliases[normalizeText(term)] || [normalizeText(term)];
}

function inferTripScope(travelPackage) {
  const searchText = `${travelPackage.destination || ""} ${travelPackage.title || ""}`.toLowerCase();

  if (internationalDestinations.some((place) => searchText.includes(place))) {
    return "international";
  }

  return travelPackage.tripScope || "national";
}

function serializePackage(travelPackage) {
  const packageObject = travelPackage.toObject ? travelPackage.toObject() : travelPackage;

  return {
    ...packageObject,
    tripScope: inferTripScope(packageObject)
  };
}

function extractRequest(message, tripScope, packages) {
  const query = normalizeText(message);
  const budgetMatch = query.match(/(?:under|below|less than|max(?:imum)?|budget)\s*(?:inr|rs\.?)?\s*(\d+)/i);
  const maxBudget = budgetMatch ? Number(budgetMatch[1]) : null;
  const durationMatch = query.match(/(\d+)\s*(?:day|days)/i);
  const durationDays = durationMatch ? Number(durationMatch[1]) : null;
  const scope =
    tripScope && tripScope !== "all"
      ? tripScope
      : query.includes("international")
        ? "international"
        : query.includes("national")
          ? "national"
          : "";
  const style = travelStyles.find((item) => new RegExp(`\\b${item}\\b`, "i").test(query)) || "";
  const destinations = packages
    .map((travelPackage) => normalizeText(travelPackage.destination))
    .filter((destination) => destination && query.includes(destination));
  const requestedInternationalDestination = internationalDestinations.find((place) => query.includes(place));

  if (requestedInternationalDestination && !destinations.includes(requestedInternationalDestination)) {
    destinations.push(requestedInternationalDestination);
  }

  const words = query.split(/[^a-z0-9]+/).filter((word) => word && !stopWords.has(word) && Number.isNaN(Number(word)));
  const interestTerms = words.filter(
    (word) =>
      !travelStyles.includes(word) &&
      !["national", "international"].includes(word) &&
      !destinations.includes(word) &&
      !destinations.some((destination) => destination.includes(word) || word.includes(destination))
  );

  return {
    query,
    maxBudget,
    durationDays,
    scope,
    style,
    destinations,
    interestTerms,
    hasExplicitIntent:
      destinations.length > 0 || interestTerms.length > 0 || Boolean(style) || Boolean(scope) || Boolean(durationDays)
  };
}

function scorePackageForRequest(travelPackage, request) {
  const packageTags = normalizeList(travelPackage.tags);
  const packageText = normalizeText(
    [
      travelPackage.title,
      travelPackage.destination,
      travelPackage.description,
      travelPackage.travelStyle,
      travelPackage.tripScope,
      ...(travelPackage.tags || []),
      ...(travelPackage.highlights || [])
    ].join(" ")
  );
  const packageDestination = normalizeText(travelPackage.destination);
  const packageScope = normalizeText(travelPackage.tripScope || "national");
  const fitsBudget = request.maxBudget === null || travelPackage.price <= request.maxBudget;
  const reasons = [];
  let score = 0;
  let destinationMatches = 0;
  let interestMatches = 0;
  let styleMatches = 0;
  let scopeMatches = 0;
  let durationMatches = 0;

  const matchedDestination = request.destinations.find(
    (destination) => packageDestination.includes(destination) || destination.includes(packageDestination)
  );

  if (matchedDestination) {
    score += 45;
    destinationMatches += 1;
    reasons.push(`matches ${travelPackage.destination}`);
  }

  const matchedInterestTerms = request.interestTerms.filter((interest) => {
    const terms = expandInterestTerms(interest);
    return terms.some(
      (term) =>
        packageTags.some((tag) => tag.includes(term) || term.includes(tag)) ||
        packageText.includes(term)
    );
  });

  if (matchedInterestTerms.length > 0) {
    score += Math.min(30, matchedInterestTerms.length * 15);
    interestMatches = matchedInterestTerms.length;
    reasons.push(`matches ${matchedInterestTerms.slice(0, 2).join(", ")}`);
  }

  if (request.style && travelPackage.travelStyle === request.style) {
    score += 18;
    styleMatches += 1;
    reasons.push(`${request.style} style`);
  }

  if (request.scope && packageScope === request.scope) {
    score += 10;
    scopeMatches += 1;
    reasons.push(`${request.scope} trip`);
  }

  if (request.durationDays && Math.abs((travelPackage.durationDays || 0) - request.durationDays) <= 1) {
    score += 8;
    durationMatches += 1;
    reasons.push("similar duration");
  }

  if (fitsBudget) {
    score += 25;
    if (request.maxBudget !== null) reasons.push("within your budget");
  } else if (request.maxBudget !== null && travelPackage.price <= request.maxBudget * 1.25) {
    score += 5;
    reasons.push("slightly above your budget");
  }

  const requestRelevance =
    destinationMatches + interestMatches + styleMatches + scopeMatches + durationMatches;

  return {
    destinationMatches,
    fitsBudget,
    interestMatches,
    requestRelevance,
    score,
    reasons,
    scopeMatches,
    styleMatches
  };
}

function findPackageMatches({ message, tripScope }, packages) {
  const serializedPackages = packages.map(serializePackage);
  const request = extractRequest(message, tripScope, serializedPackages);
  const scoredPackages = serializedPackages
    .map((travelPackage) => {
      const match = scorePackageForRequest(travelPackage, request);
      return {
        ...travelPackage,
        requestMatch: match,
        matchScore: Math.min(100, match.score),
        matchReasons: match.reasons
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore);

  const exactMatches = scoredPackages.filter((travelPackage) => {
    const match = travelPackage.requestMatch;
    const destinationOk = request.destinations.length === 0 || match.destinationMatches > 0;
    const interestOk = request.interestTerms.length === 0 || match.interestMatches > 0;
    const styleOk = !request.style || match.styleMatches > 0;
    const scopeOk = !request.scope || match.scopeMatches > 0;

    return request.hasExplicitIntent && match.fitsBudget && destinationOk && interestOk && styleOk && scopeOk;
  });

  if (exactMatches.length > 0) {
    return {
      isFallback: false,
      packages: exactMatches.slice(0, 4)
    };
  }

  let fallbackPool = [];

  if (request.destinations.length > 0) {
    fallbackPool = scoredPackages.filter((travelPackage) => travelPackage.requestMatch.destinationMatches > 0);
  } else if (request.interestTerms.length > 0) {
    fallbackPool = scoredPackages.filter((travelPackage) => travelPackage.requestMatch.interestMatches > 0);
  } else if (request.style) {
    fallbackPool = scoredPackages.filter((travelPackage) => travelPackage.requestMatch.styleMatches > 0);
  } else if (request.scope) {
    fallbackPool = scoredPackages.filter((travelPackage) => travelPackage.requestMatch.scopeMatches > 0);
  } else if (request.durationDays) {
    fallbackPool = scoredPackages.filter((travelPackage) => travelPackage.requestMatch.requestRelevance > 0);
  }

  if (fallbackPool.length === 0 && request.interestTerms.length === 0 && request.destinations.length === 0) {
    fallbackPool = scoredPackages.filter((travelPackage) => travelPackage.requestMatch.requestRelevance > 0);
  }

  if (fallbackPool.length === 0) {
    return {
      isFallback: false,
      packages: []
    };
  }

  return {
    isFallback: true,
    packages: fallbackPool.slice(0, 4).map((travelPackage) => ({
      ...travelPackage,
      isFallback: true,
      matchScore: undefined,
      matchReasons: ["suggested alternative"]
    }))
  };
}

function buildLocalTravelAnswer(matchResult) {
  if (matchResult.packages.length === 0) {
    return "No matches found";
  }

  if (matchResult.isFallback) {
    return "Sorry, we couldn't find what you are looking for, but here's some you can try.";
  }

  const packageNames = matchResult.packages
    .slice(0, 3)
    .map((travelPackage) => `${travelPackage.title} in ${travelPackage.destination}`)
    .join(", ");

  return `Here are GoTravels packages that match your request: ${packageNames}.`;
}

function buildPackageContext(packages) {
  return packages
    .map((travelPackage, index) => {
      const reasons = travelPackage.matchReasons?.join(", ") || "matched request";
      return `${index + 1}. ${travelPackage.title} | ${travelPackage.destination} | INR ${travelPackage.price} | ${travelPackage.durationDays} days | style: ${travelPackage.travelStyle} | scope: ${travelPackage.tripScope} | reasons: ${reasons}`;
    })
    .join("\n");
}

function stripInternalFields(travelPackage) {
  const { requestMatch, ...publicPackage } = travelPackage;
  return publicPackage;
}

function cleanReplyText(reply) {
  return reply.replace(/\*\*/g, "").replace(/\*/g, "");
}

function fallbackReplyForMode(matchResult) {
  return matchResult.packages.length === 0
    ? "No matches found"
    : "Sorry, we couldn't find what you are looking for, but here's some you can try.";
}

function shouldUseDeterministicReply(matchResult) {
  return matchResult.isFallback || matchResult.packages.length === 0;
}

function getPackagePayload(matchResult) {
  return matchResult.packages.map(stripInternalFields);
}

function getAvailablePackageContext(matchResult) {
  return buildPackageContext(matchResult.packages);
}

function getSystemPrompt({ promptType, tripScope, userPreferences, packageContext }) {
  return `You are GoTravels assistant for a MERN travel booking website.
Use only the provided GoTravels package list as your package source.
Respect the user's requested prompt type: ${promptType}.
Respect the requested trip scope when relevant: ${tripScope}.
Do not invent package names, prices, payment statuses, or availability.
If no listed package fits, answer exactly: No matches found
Do not use Markdown formatting. Avoid asterisks, headings, tables, and bullet symbols.
Keep replies concise, friendly, and booking-focused.

User preferences:
- interests: ${(userPreferences.interests || []).join(", ") || "not set"}
- travel style: ${userPreferences.travelStyle || "not set"}
- budget: INR ${userPreferences.budgetMin ?? "not set"} to INR ${userPreferences.budgetMax ?? "not set"}
- preferred destinations: ${(userPreferences.preferredDestinations || []).join(", ") || "not set"}

Available GoTravels packages matched to this request:
${packageContext || "No packages available."}`;
}

async function buildAiReply({ hasOpenRouter, hasOpenAI, matchResult, message, promptType, tripScope, userPreferences }) {
  if (!hasOpenRouter && !hasOpenAI) {
    return buildLocalTravelAnswer(matchResult);
  }

  if (shouldUseDeterministicReply(matchResult)) {
    return fallbackReplyForMode(matchResult);
  }

  const client = new OpenAI({
    apiKey: hasOpenRouter ? process.env.OPENROUTER_API_KEY : process.env.OPENAI_API_KEY,
    ...(hasOpenRouter ? { baseURL: "https://openrouter.ai/api/v1" } : {})
  });

  const completion = await client.chat.completions.create({
    model: hasOpenRouter ? process.env.OPENROUTER_MODEL || "openrouter/free" : "gpt-4o-mini",
    messages: [
      {
        role: "system",
        content: getSystemPrompt({
          packageContext: getAvailablePackageContext(matchResult),
          promptType,
          tripScope,
          userPreferences
        })
      },
      { role: "user", content: message }
    ]
  });

  return cleanReplyText(completion.choices[0]?.message?.content || buildLocalTravelAnswer(matchResult));
}

router.post("/", protect, async (req, res, next) => {
  try {
    const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY);
    const hasOpenAI = Boolean(process.env.OPENAI_API_KEY);
    const { message, promptType = "recommendation", tripScope = "all" } = req.body;
    const packages = await Package.find().sort({ rating: -1, price: 1 });
    const matchResult = findPackageMatches({ message, tripScope }, packages);
    const userPreferences = req.user.preferences || {};
    const reply = await buildAiReply({
      hasOpenAI,
      hasOpenRouter,
      matchResult,
      message,
      promptType,
      tripScope,
      userPreferences
    });

    res.json({
      reply,
      suggestedPackages: getPackagePayload(matchResult),
      matchMode: matchResult.packages.length === 0 ? "none" : matchResult.isFallback ? "fallback" : "exact"
    });
  } catch (error) {
    next(error);
  }
});

export default router;
