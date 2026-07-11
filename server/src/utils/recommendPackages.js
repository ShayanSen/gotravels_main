function normalizeList(items = []) {
  return items.map((item) => item.toLowerCase().trim()).filter(Boolean);
}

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

function expandInterestTerms(interest) {
  const normalizedInterest = interest.toLowerCase().trim();
  return interestAliases[normalizedInterest] || [normalizedInterest];
}

export function scorePackageForUser(user, travelPackage) {
  const preferences = user.preferences || {};
  const interests = normalizeList(preferences.interests);
  const preferredDestinations = normalizeList(preferences.preferredDestinations);
  const packageTags = normalizeList(travelPackage.tags);
  const packageText = [
    travelPackage.title,
    travelPackage.destination,
    travelPackage.description,
    ...(travelPackage.tags || []),
    ...(travelPackage.highlights || [])
  ]
    .join(" ")
    .toLowerCase();
  const destination = travelPackage.destination.toLowerCase();
  const budgetMin = Number(preferences.budgetMin) || 0;
  const budgetMax = Number(preferences.budgetMax) || Number.POSITIVE_INFINITY;
  const fitsBudget = travelPackage.price >= budgetMin && travelPackage.price <= budgetMax;

  let score = 0;
  const reasons = [];
  let intentMatches = 0;
  let interestMatches = 0;
  let destinationMatches = 0;
  let styleMatches = 0;

  if (fitsBudget) {
    score += 35;
    reasons.push("fits your budget");
  }

  if (travelPackage.travelStyle === preferences.travelStyle) {
    score += 25;
    intentMatches += 1;
    styleMatches += 1;
    reasons.push(`matches your ${preferences.travelStyle} travel style`);
  }

  const matchedInterests = interests.filter((interest) => {
    const searchTerms = expandInterestTerms(interest);

    return searchTerms.some(
      (term) =>
        packageTags.some((tag) => tag.includes(term) || term.includes(tag)) ||
        packageText.includes(term)
    );
  });
  if (matchedInterests.length > 0) {
    score += matchedInterests.length * 12;
    intentMatches += 1;
    interestMatches = matchedInterests.length;
    reasons.push(`matches interests: ${matchedInterests.join(", ")}`);
  }

  const destinationMatch = preferredDestinations.find((place) => destination.includes(place));
  if (destinationMatch) {
    score += 20;
    intentMatches += 1;
    destinationMatches += 1;
    reasons.push(`close to your preferred destination: ${destinationMatch}`);
  }

  return {
    fitsBudget,
    intentMatches,
    interestMatches,
    destinationMatches,
    styleMatches,
    score: reasons.length > 0 ? score + Math.min(10, Math.round(travelPackage.rating || 0)) : 0,
    reasons
  };
}

export function personalizePackages(user, packages) {
  const preferences = user.preferences || {};
  const interests = normalizeList(preferences.interests);
  const preferredDestinations = normalizeList(preferences.preferredDestinations);

  const scoredPackages = packages
    .map((travelPackage) => {
      const match = scorePackageForUser(user, travelPackage);
      return {
        ...travelPackage.toObject(),
        fitsBudget: match.fitsBudget,
        intentMatches: match.intentMatches,
        interestMatches: match.interestMatches,
        destinationMatches: match.destinationMatches,
        styleMatches: match.styleMatches,
        matchScore: match.score,
        matchReasons: match.reasons
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore);

  const preciseMatches = scoredPackages.filter(
    (travelPackage) =>
      travelPackage.fitsBudget &&
      (interests.length > 0 ? travelPackage.interestMatches > 0 : travelPackage.intentMatches > 0)
  );

  if (preciseMatches.length > 0) {
    return preciseMatches.map((travelPackage) => ({
      ...travelPackage,
      isFallback: false
    }));
  }

  let fallbackPool = scoredPackages;

  if (interests.length > 0) {
    fallbackPool = scoredPackages.filter((travelPackage) => travelPackage.interestMatches > 0);
  } else if (preferredDestinations.length > 0) {
    fallbackPool = scoredPackages.filter((travelPackage) => travelPackage.destinationMatches > 0);
  } else if (preferences.travelStyle) {
    fallbackPool = scoredPackages.filter((travelPackage) => travelPackage.styleMatches > 0);
  }

  if (fallbackPool.length === 0 && interests.length === 0) {
    fallbackPool = scoredPackages;
  }

  return fallbackPool.slice(0, 4).map((travelPackage) => ({
    ...travelPackage,
    isFallback: true,
    matchScore: undefined,
    matchReasons: ["suggested alternative"]
  }));
}
