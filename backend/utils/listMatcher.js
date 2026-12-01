/**
 * List Matcher & Normalization Engine
 * Normalizes voice/external list item text and finds candidate product groups in StockSense.
 */

/**
 * Stems grocery terms and maps common Australian grocery synonyms.
 */
function stemWord(word) {
  if (!word) return '';
  let w = word.toLowerCase();
  // Grocery synonyms
  if (w === 'veggies' || w === 'veg' || w === 'veges' || w === 'vegetable' || w === 'vegetables') return 'veget';
  if (w === 'chook' || w === 'chicken' || w === 'chickens') return 'chicken';
  if (w === 'snags' || w === 'sausages' || w === 'sausage') return 'sausag';
  if (w === 'potatoes' || w === 'potato' || w === 'spuds') return 'potato';
  if (w === 'tomatoes' || w === 'tomato') return 'tomato';
  if (w === 'onions' || w === 'onion') return 'onion';
  if (w === 'apples' || w === 'apple') return 'appl';
  if (w === 'bananas' || w === 'banana') return 'banana';
  if (w === 'strawberries' || w === 'strawberry') return 'strawberr';
  if (w === 'blueberries' || w === 'blueberry') return 'blueberr';
  if (w === 'berries' || w === 'berry') return 'berr';
  if (w === 'nappies' || w === 'nappy' || w === 'diapers' || w === 'diaper') return 'nappi';
  if (w === 'mince' || w === 'minced') return 'minc';
  if (w === 'bread' || w === 'loaves' || w === 'loaf') return 'bread';
  if (w === 'milk' || w === 'milks') return 'milk';
  if (w === 'egg' || w === 'eggs') return 'egg';
  // Common suffixes
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (w.endsWith('es') && w.length > 4) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) return w.slice(0, -1);
  if (w.endsWith('ing') && w.length > 5) return w.slice(0, -3);
  if (w.endsWith('ed') && w.length > 4) return w.slice(0, -2);
  return w;
}

/**
 * Normalizes raw input text from external lists/voice assistants.
 * Extracts quantity and cleans conversational prefixes/suffixes and grocery filler words.
 */
function normalizeText(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    return { normalizedText: '', quantity: 1 };
  }

  let text = rawText.trim().toLowerCase();

  // Strip conversational voice command prefixes (loop to catch "please add", "can you add", etc.)
  let prev;
  do {
    prev = text;
    text = text.replace(/^(please\s+|can\s+you\s+(please\s+)?|could\s+you\s+|add\s+|buy\s+|get\s+|need\s+|put\s+)+/i, '').trim();
  } while (text !== prev);

  do {
    prev = text;
    text = text.replace(/\s+(to\s+(my\s+|the\s+)?(shopping\s+|grocery\s+)?list|to\s+(the\s+)?cart|on\s+(my\s+|the\s+)?list)$/i, '').trim();
  } while (text !== prev);

  let quantity = 1;

  // Pattern: "3x item" or "3 x item"
  const multiplierMatch = text.match(/^(\d+)\s*[xX]\s+(.*)$/);
  if (multiplierMatch) {
    quantity = parseInt(multiplierMatch[1], 10) || 1;
    text = multiplierMatch[2];
  } else {
    // Pattern: "2 cans of tuna", "3 boxes of cereal", "2 cartons of milk", "4 packs of eggs"
    const containerMatch = text.match(/^(\d+)\s+(?:cans?|tins?|packs?|boxes?|cartons?|bottles?|bags?|loaves|tubes?|jars?)\s+(?:of\s+)?(.*)$/i);
    if (containerMatch) {
      quantity = parseInt(containerMatch[1], 10) || 1;
      text = containerMatch[2];
    } else {
      // Pattern: "2 milk", "3 bananas"
      const leadingNumberMatch = text.match(/^(\d+)\s+([a-zA-Z].*)$/);
      if (leadingNumberMatch) {
        quantity = parseInt(leadingNumberMatch[1], 10) || 1;
        text = leadingNumberMatch[2];
      }
    }
  }

  // Remove common filler words
  text = text
    .replace(/\b(can|tin|pack|box|carton|bottle|bag|jar|of|the|a|an)\b/gi, ' ')
    .replace(/[^\w\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    normalizedText: text || rawText.trim().toLowerCase(),
    quantity: Math.max(1, quantity)
  };
}

/**
 * Tokenize a string into alphanumeric words, ignoring stop words and applying stemming.
 */
function tokenize(str) {
  if (!str) return [];
  const stopWords = new Set(['and', 'or', 'with', 'for', 'in', 'on', 'at', 'to', 'from', 'a', 'an', 'the', 'of']);
  return str
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 1 && !stopWords.has(w))
    .map(stemWord);
}

/**
 * Computes word overlap / similarity score between two strings (0.0 to 1.0).
 */
function computeSimilarity(query, target) {
  if (!query || !target) return 0;
  const qLower = query.toLowerCase().trim();
  const tLower = target.toLowerCase().trim();

  // Exact match
  if (qLower === tLower) return 1.0;
  // Substring inclusion
  if (tLower.includes(qLower)) return 0.92;
  if (qLower.includes(tLower)) return 0.88;

  const qTokens = tokenize(qLower);
  const tTokens = tokenize(tLower);

  if (qTokens.length === 0 || tTokens.length === 0) return 0;

  // Exact token match (e.g. ['frozen', 'veget'] === ['frozen', 'veget'])
  if (qTokens.length === tTokens.length && qTokens.every((t, i) => t === tTokens[i])) {
    return 1.0;
  }

  const targetSet = new Set(tTokens);
  let matches = 0;

  for (const token of qTokens) {
    if (targetSet.has(token)) {
      matches++;
    } else {
      // Partial prefix/stem match (e.g. "kangaroo" vs "kangaroos", "mince" vs "minced")
      const hasPrefix = tTokens.some(t => t.startsWith(token) || token.startsWith(t));
      if (hasPrefix) matches += 0.8;
    }
  }

  // Jaccard-like score with query bias
  const recall = matches / qTokens.length;
  const precision = matches / tTokens.length;
  return (recall * 0.75) + (precision * 0.25);
}

function getRetailerName(url) {
  if (!url) return 'Unknown';
  const lower = url.toLowerCase();
  if (lower.includes('coles.com.au')) return 'Coles';
  if (lower.includes('woolworths.com.au')) return 'Woolworths';
  if (lower.includes('aldi.com.au')) return 'ALDI';
  if (lower.includes('amazon.')) return 'Amazon';
  if (lower.includes('chemistwarehouse.com.au')) return 'Chemist Warehouse';
  if (lower.includes('petcircle.com.au')) return 'Pet Circle';
  if (lower.includes('bunnings.com.au')) return 'Bunnings';
  if (lower.includes('jbhifi.com.au')) return 'JB Hi-Fi';
  if (lower.includes('thegoodguys.com.au')) return 'The Good Guys';
  if (lower.includes('petbarn.com.au')) return 'Petbarn';
  if (lower.includes('petstock.com.au')) return 'Petstock';
  if (lower.includes('petchemist.com.au')) return 'Pet Chemist';
  if (lower.includes('budgetpetproducts.com.au')) return 'Budget Pet Products';
  return 'Online Store';
}

/**
 * Find candidate product groups in StockSense for a given raw text.
 * @param {string} rawText Raw voice/list item text (e.g. "kangaroo mince")
 * @param {object} db SQLite database instance
 * @returns {Promise<{ mapping: object|null, normalizedText: string, quantity: number, candidates: Array }>}
 */
function findCandidates(rawText, db) {
  return new Promise((resolve, reject) => {
    const { normalizedText, quantity } = normalizeText(rawText);

    // 1. Check if an explicit mapping exists in list_mappings
    db.get(
      `SELECT lm.*, pg.name as groupName, pg.currentPrice, pg.lowestPrice, pg.isOnSale
       FROM list_mappings lm
       JOIN product_groups pg ON lm.group_id = pg.id
       WHERE lm.raw_text = ? OR lm.normalized_text = ?`,
      [rawText.trim().toLowerCase(), normalizedText],
      (err, mapping) => {
        if (err) return reject(err);

        // Fetch all product groups and their items
        db.all(
          `SELECT 
             pg.id as groupId,
             pg.name as groupName,
             pg.currentPrice as groupPrice,
             pg.lowestPrice as groupLowestPrice,
             pg.isOnSale as groupOnSale,
             pg.unitPriceDisplay,
             i.id as itemId,
             i.name as itemName,
             i.url as itemUrl,
             i.currentPrice as itemPrice,
             i.rawPrice as itemRawPrice,
             i.lowestPrice as itemLowestPrice,
             i.isOnSale as itemOnSale,
             i.imageUrl as itemImageUrl
           FROM product_groups pg
           LEFT JOIN items i ON i.group_id = pg.id
           ORDER BY pg.name ASC`,
          [],
          (err, rows) => {
            if (err) return reject(err);

            // Group rows by groupId
            const groupsMap = new Map();
            for (const row of rows) {
              if (!groupsMap.has(row.groupId)) {
                groupsMap.set(row.groupId, {
                  id: row.groupId,
                  name: row.groupName,
                  lowestPrice: row.groupLowestPrice || row.groupPrice || null,
                  isOnSale: !!row.groupOnSale,
                  unitPriceDisplay: row.unitPriceDisplay || null,
                  imageUrl: null,
                  items: []
                });
              }
              const g = groupsMap.get(row.groupId);
              if (row.itemId) {
                if (!g.imageUrl && row.itemImageUrl) {
                  g.imageUrl = row.itemImageUrl;
                }
                const retailerName = getRetailerName(row.itemUrl);
                g.items.push({
                  id: row.itemId,
                  name: row.itemName,
                  retailer: retailerName,
                  currentPrice: row.itemPrice,
                  rawPrice: row.itemRawPrice,
                  lowestPrice: row.itemLowestPrice,
                  isOnSale: !!row.itemOnSale,
                  url: row.itemUrl,
                  imageUrl: row.itemImageUrl
                });
              }
            }

            const candidateList = [];

            for (const group of groupsMap.values()) {
              // Score against group name
              let groupScore = computeSimilarity(normalizedText, group.name);

              // Also score against individual item names under this group
              let maxItemScore = 0;
              let bestItem = null;
              for (const it of group.items) {
                const itScore = computeSimilarity(normalizedText, it.name);
                if (itScore > maxItemScore) {
                  maxItemScore = itScore;
                  bestItem = it;
                }
              }

              const bestScore = Math.max(groupScore, maxItemScore);
              if (bestScore >= 0.25 || (mapping && mapping.group_id === group.id)) {
                // Determine lowest price and store across items
                let cheapestPrice = null;
                let cheapestRetailer = null;
                for (const it of group.items) {
                  if (it.currentPrice != null && (cheapestPrice == null || it.currentPrice < cheapestPrice)) {
                    cheapestPrice = it.currentPrice;
                    cheapestRetailer = it.retailer;
                  }
                }

                candidateList.push({
                  id: group.id,
                  name: group.name,
                  score: Math.round(bestScore * 100) / 100,
                  lowestPrice: cheapestPrice ?? group.lowestPrice,
                  lowestRetailer: cheapestRetailer,
                  unitPriceDisplay: group.unitPriceDisplay,
                  imageUrl: group.imageUrl,
                  itemCount: group.items.length,
                  items: group.items.map(it => ({
                    id: it.id,
                    retailer: it.retailer,
                    name: it.name,
                    price: it.currentPrice,
                    isOnSale: it.isOnSale,
                    url: it.url
                  }))
                });
              }
            }

            // Sort candidates by match score descending
            candidateList.sort((a, b) => b.score - a.score);

            resolve({
              rawText,
              normalizedText,
              quantity,
              isMapped: !!mapping,
              mapping: mapping || null,
              candidates: candidateList.slice(0, 5)
            });
          }
        );
      }
    );
  });
}

/**
 * Finds the single best auto-match product group for an incoming voice or shopping list item.
 * Evaluates:
 * 1. Saved explicit mappings (list_mappings) - exact
 * 2. Saved mappings (list_mappings) - fuzzy/stemmed similarity
 * 3. Purchase history (purchase_history)
 * 4. Routine & previously purchased products in StockSense
 * 5. High-confidence catalog matches
 */
async function findBestMatch(rawText, db) {
  const { normalizedText, quantity } = normalizeText(rawText);
  if (!normalizedText) return null;

  // 1. Exact list_mappings check
  const exactMapping = await new Promise((res) => {
    db.get(
      `SELECT lm.*, pg.name as groupName 
       FROM list_mappings lm
       JOIN product_groups pg ON lm.group_id = pg.id
       WHERE lm.raw_text = ? OR lm.normalized_text = ?
       ORDER BY lm.purchase_count DESC, lm.id DESC LIMIT 1`,
      [rawText.trim().toLowerCase(), normalizedText],
      (err, row) => res(row || null)
    );
  });
  if (exactMapping) {
    return {
      groupId: exactMapping.group_id,
      groupName: exactMapping.groupName,
      quantity: exactMapping.quantity || quantity,
      confidence: 1.0,
      matchReason: 'Saved item mapping'
    };
  }

  // 2. Fuzzy / stemmed check against list_mappings
  const allMappings = await new Promise((res) => {
    db.all(
      `SELECT lm.*, pg.name as groupName, pg.lastPurchased, pg.isRoutine
       FROM list_mappings lm
       JOIN product_groups pg ON lm.group_id = pg.id`,
      [],
      (err, rows) => res(rows || [])
    );
  });

  let bestMapping = null;
  let bestMapScore = 0;
  for (const m of allMappings) {
    const s1 = computeSimilarity(normalizedText, m.normalized_text);
    const s2 = computeSimilarity(normalizedText, m.raw_text);
    const score = Math.max(s1, s2);
    if (score > bestMapScore) {
      bestMapScore = score;
      bestMapping = m;
    }
  }

  if (bestMapping && bestMapScore >= 0.72) {
    return {
      groupId: bestMapping.group_id,
      groupName: bestMapping.groupName,
      quantity: bestMapping.quantity || quantity,
      confidence: bestMapScore,
      matchReason: 'Previous item mapping'
    };
  }

  // 3. Check purchase history
  const pastPurchases = await new Promise((res) => {
    db.all(
      `SELECT ph.group_id, ph.product_name, ph.raw_text, pg.name as groupName
       FROM purchase_history ph
       JOIN product_groups pg ON ph.group_id = pg.id
       ORDER BY ph.purchased_at DESC LIMIT 60`,
      [],
      (err, rows) => res(rows || [])
    );
  });

  let bestPurchase = null;
  let bestPurchaseScore = 0;
  for (const p of pastPurchases) {
    const s1 = p.raw_text ? computeSimilarity(normalizedText, p.raw_text) : 0;
    const s2 = computeSimilarity(normalizedText, p.product_name || p.groupName);
    const score = Math.max(s1, s2);
    if (score > bestPurchaseScore) {
      bestPurchaseScore = score;
      bestPurchase = p;
    }
  }

  if (bestPurchase && bestPurchaseScore >= 0.72) {
    return {
      groupId: bestPurchase.group_id,
      groupName: bestPurchase.groupName,
      quantity,
      confidence: bestPurchaseScore,
      matchReason: 'Previous purchase memory'
    };
  }

  // 4. Catalog scoring (prioritizing previously purchased & routine products)
  const candidateResult = await findCandidates(rawText, db);
  if (candidateResult.candidates && candidateResult.candidates.length > 0) {
    const top = candidateResult.candidates[0];
    const groupDetails = await new Promise((res) => {
      db.get('SELECT isRoutine, lastPurchased FROM product_groups WHERE id = ?', [top.id], (e, r) => res(r || {}));
    });

    const isFrequent = groupDetails.isRoutine || groupDetails.lastPurchased;
    if ((isFrequent && top.score >= 0.65) || top.score >= 0.82) {
      return {
        groupId: top.id,
        groupName: top.name,
        quantity,
        confidence: top.score,
        matchReason: isFrequent ? 'Routinely purchased product' : 'Catalog match'
      };
    }
  }

  return null;
}

module.exports = {
  normalizeText,
  tokenize,
  stemWord,
  computeSimilarity,
  findCandidates,
  findBestMatch
};
