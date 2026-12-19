/**
 * FR-03: Rule-based Complaint Classification System (E2)
 * Maps complaint title, category, and description to the appropriate civic department.
 */

export const DEPARTMENT_RULES = [
  {
    departmentName: "Roads & Infrastructure",
    categoryKeywords: ["road", "roads", "road damage", "footpath", "bridge", "pothole", "infrastructure"],
    keywords: [
      "pothole", "crater", "road", "pavement", "footpath", "sidewalk", "asphalt",
      "tar", "bridge", "flyover", "speed breaker", "cave-in", "collapse", "divider",
      "traffic signal", "zebra crossing", "manhole open", "trench", "excavation"
    ],
    weight: 1.0
  },
  {
    departmentName: "Water Supply",
    categoryKeywords: ["water", "water supply", "pipeline", "leakage", "drinking water"],
    keywords: [
      "water", "pipeline", "pipe", "leak", "leakage", "burst", "drinking water",
      "contamination", "dirty water", "low pressure", "no water", "borewell",
      "water tanker", "valve", "meter", "supply cut"
    ],
    weight: 1.0
  },
  {
    departmentName: "Sanitation",
    categoryKeywords: ["sanitation", "garbage", "waste", "drainage", "sewage", "cleanliness"],
    keywords: [
      "garbage", "trash", "waste", "dump", "dumping", "litter", "debris",
      "overflowing bin", "rubbish", "sewage", "drain block", "clogged drain",
      "gutter", "stagnant water", "public toilet", "cleanliness", "dead animal"
    ],
    weight: 1.0
  },
  {
    departmentName: "Street Lighting",
    categoryKeywords: ["street lighting", "lighting", "electricity", "street light"],
    keywords: [
      "street light", "streetlight", "light", "lamp", "pole", "darkness", "bulb",
      "flickering", "blackout", "hanging wire", "short circuit", "junction box",
      "electric pole"
    ],
    weight: 1.0
  },
  {
    departmentName: "Public Health",
    categoryKeywords: ["public health", "health", "disease", "fogging", "sanitation/health"],
    keywords: [
      "mosquito", "dengue", "malaria", "fogging", "epidemic", "illness",
      "clinic", "health center", "food safety", "waterborne", "stray dogs",
      "rabies", "pest", "chemical smell", "toxic"
    ],
    weight: 1.0
  }
];

/**
 * Classifies a complaint into the most appropriate department using rule-based scoring.
 * @param {Object} complaint
 * @param {string} [complaint.title]
 * @param {string} [complaint.category]
 * @param {string} [complaint.description]
 * @returns {{ departmentName: string, confidence: number, matches: string[] }}
 */
export function classifyComplaint({ title = "", category = "", description = "" }) {
  const combinedText = `${title} ${category} ${description}`.toLowerCase();
  const normalizedCategory = category.trim().toLowerCase();

  let bestMatch = {
    departmentName: "Roads & Infrastructure", // default fallback
    confidence: 0,
    matches: []
  };

  let highestScore = -1;

  for (const rule of DEPARTMENT_RULES) {
    let score = 0;
    const matchedTokens = [];

    // Direct category match bonus (ignore empty category)
    if (normalizedCategory) {
      for (const catKey of rule.categoryKeywords) {
        if (normalizedCategory.includes(catKey) || catKey.includes(normalizedCategory)) {
          score += 15;
          matchedTokens.push(`category:${catKey}`);
        }
      }
    }

    // Title keyword match (weighted 3x higher than description)
    const titleLower = title.toLowerCase();
    for (const kw of rule.keywords) {
      if (titleLower.includes(kw)) {
        score += 6;
        matchedTokens.push(`title:${kw}`);
      }
    }

    // Combined description match
    for (const kw of rule.keywords) {
      if (combinedText.includes(kw) && !matchedTokens.some(m => m.endsWith(`:${kw}`))) {
        score += 2;
        matchedTokens.push(`desc:${kw}`);
      }
    }

    if (score > highestScore) {
      highestScore = score;
      const confidence = Math.min(100, Math.round((score / 20) * 100));
      bestMatch = {
        departmentName: rule.departmentName,
        confidence: score > 0 ? Math.max(40, confidence) : 20,
        matches: matchedTokens
      };
    }
  }

  return bestMatch;
}
