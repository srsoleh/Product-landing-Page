// Udhaar Khata - Rule-Based Natural Language Ledger Entry Parser
// Extracts customer, transaction type ('credit' | 'payment'), amount, and item_note
// from short shopkeeper sentences so the user can confirm before saving.

const PAYMENT_KEYWORDS = [
  'paid',
  'gave',
  'returned',
  'payment',
  'pay',
  'settled',
  'deposited',
  'sent',
  'cleared',
  'diya',
  'diye',
  'wapas',
];

const CREDIT_KEYWORDS = [
  'took',
  'bought',
  'udhaar',
  'udhar',
  'credit',
  'owes',
  'owed',
  'borrowed',
  'purchased',
  'got',
  'liya',
  'liye',
];

const ALL_ACTION_KEYWORDS = [...PAYMENT_KEYWORDS, ...CREDIT_KEYWORDS];

const STOP_WORDS = new Set([
  'for',
  'of',
  'on',
  'in',
  'at',
  'to',
  'from',
  'worth',
  'rs',
  'rs.',
  'pkr',
  'rupees',
  'rupee',
  'ka',
  'ke',
  'ki',
  'ne',
  'a',
  'an',
  'the',
]);

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toTitleCase(str) {
  return str
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function matchCustomerInText(text, customers) {
  if (!Array.isArray(customers) || customers.length === 0) {
    return null;
  }

  // Prefer longest customer names first so full names beat partial matches
  const sorted = customers
    .filter((c) => c && c.name)
    .slice()
    .sort((a, b) => b.name.length - a.name.length);

  // 1. Whole-word case-insensitive match against full customer name
  for (const customer of sorted) {
    const pattern = new RegExp(`\\b${escapeRegExp(customer.name.trim())}\\b`, 'i');
    const match = text.match(pattern);
    if (match) {
      return { customer, matchedText: match[0] };
    }
  }

  // 2. Whole-word match against the customer's first name
  for (const customer of sorted) {
    const firstName = customer.name.trim().split(/\s+/)[0];
    if (!firstName || firstName.length < 2) continue;
    const pattern = new RegExp(`\\b${escapeRegExp(firstName)}\\b`, 'i');
    const match = text.match(pattern);
    if (match) {
      return { customer, matchedText: match[0] };
    }
  }

  return null;
}

function detectTransactionType(text) {
  const lower = text.toLowerCase();
  const paymentPattern = new RegExp(`\\b(${PAYMENT_KEYWORDS.join('|')})\\b`, 'i');
  const creditPattern = new RegExp(`\\b(${CREDIT_KEYWORDS.join('|')})\\b`, 'i');

  const paymentMatch = lower.match(paymentPattern);
  const creditMatch = lower.match(creditPattern);

  if (paymentMatch && !creditMatch) {
    return { type: 'payment', keyword: paymentMatch[1], explicit: true };
  }
  if (creditMatch && !paymentMatch) {
    return { type: 'credit', keyword: creditMatch[1], explicit: true };
  }
  if (paymentMatch && creditMatch) {
    // Pick whichever keyword appears earlier in the sentence
    return paymentMatch.index <= creditMatch.index
      ? { type: 'payment', keyword: paymentMatch[1], explicit: true }
      : { type: 'credit', keyword: creditMatch[1], explicit: true };
  }
  return { type: 'credit', keyword: null, explicit: false };
}

function extractAmount(text) {
  // Match currency-prefixed or standalone numbers (supports commas and decimals)
  const amountRegex = /(?:(?:rs\.?|pkr)\s*)?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)(?:\s*(?:rs\.?|pkr|rupees?))?/i;
  const match = text.match(amountRegex);
  if (!match) return null;

  const numeric = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(numeric) || numeric <= 0) return null;

  return {
    amount: Math.round((numeric + Number.EPSILON) * 100) / 100,
    matchedText: match[0],
  };
}

function inferUnknownCustomerName(text, actionKeyword) {
  if (actionKeyword) {
    const idx = text.toLowerCase().search(new RegExp(`\\b${escapeRegExp(actionKeyword)}\\b`, 'i'));
    if (idx > 0) {
      const before = text.slice(0, idx).replace(/[^a-zA-Z\s'-]/g, ' ').trim();
      const tokens = before.split(/\s+/).filter((t) => t && !STOP_WORDS.has(t.toLowerCase()));
      if (tokens.length > 0) {
        return toTitleCase(tokens.slice(0, 2).join(' '));
      }
    }
  }

  // Fallback: first alphabetic token if it isn't a keyword or stop word
  const firstTokenMatch = text.match(/^\s*([a-zA-Z][a-zA-Z'-]{1,})/);
  if (firstTokenMatch) {
    const candidate = firstTokenMatch[1];
    if (
      !ALL_ACTION_KEYWORDS.includes(candidate.toLowerCase()) &&
      !STOP_WORDS.has(candidate.toLowerCase())
    ) {
      return toTitleCase(candidate);
    }
  }

  return null;
}

function extractItemNote(text, { matchedCustomerText, actionKeyword, matchedAmountText, type }) {
  let remainder = text;

  if (matchedCustomerText) {
    remainder = remainder.replace(new RegExp(`\\b${escapeRegExp(matchedCustomerText)}\\b`, 'i'), ' ');
  }

  if (actionKeyword) {
    remainder = remainder.replace(new RegExp(`\\b${escapeRegExp(actionKeyword)}\\b`, 'i'), ' ');
  }

  if (matchedAmountText) {
    remainder = remainder.replace(matchedAmountText, ' ');
  }

  // Clean punctuation and leading/trailing stop words
  const tokens = remainder
    .replace(/[,.;:!?()]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  while (tokens.length > 0 && STOP_WORDS.has(tokens[0].toLowerCase())) {
    tokens.shift();
  }
  while (tokens.length > 0 && STOP_WORDS.has(tokens[tokens.length - 1].toLowerCase())) {
    tokens.pop();
  }

  const note = tokens.join(' ').trim();
  if (note) {
    return note;
  }

  return type === 'payment' ? 'Payment received' : 'Credit purchase';
}

/**
 * Parses a natural-language ledger sentence into structured entry fields.
 *
 * Examples:
 * - "Ali took flour for 500" -> { valid: true, customerName: 'Ali', type: 'credit', amount: 500, item_note: 'flour', ... }
 * - "Fatima paid 1200" -> { valid: true, customerName: 'Fatima', type: 'payment', amount: 1200, item_note: 'Payment received', ... }
 * - "Bilal udhaar 350 sugar" -> { valid: true, customerName: 'Bilal', type: 'credit', amount: 350, item_note: 'sugar', ... }
 * - "Zainab gave 600 for rice" -> { valid: true, customerName: 'Zainab', type: 'payment', amount: 600, item_note: 'rice', ... }
 *
 * @param {string} text
 * @param {Array<{ id: string, name: string }>} [customers=[]]
 */
export function parseLedgerEntry(text, customers = []) {
  const raw = String(text ?? '').trim();

  if (!raw) {
    return {
      valid: false,
      error: 'Please enter a sentence like "Ali took flour for 500".',
      customerName: null,
      matchedCustomerId: null,
      type: null,
      amount: null,
      item_note: '',
      confidence: 'low',
      raw,
    };
  }

  const amountInfo = extractAmount(raw);
  if (!amountInfo) {
    return {
      valid: false,
      error: 'Could not find a valid amount greater than 0.',
      customerName: null,
      matchedCustomerId: null,
      type: null,
      amount: null,
      item_note: '',
      confidence: 'low',
      raw,
    };
  }

  const typeInfo = detectTransactionType(raw);
  const customerMatch = matchCustomerInText(raw, customers);

  let customerName = null;
  let matchedCustomerId = null;
  let matchedCustomerText = null;

  if (customerMatch) {
    customerName = customerMatch.customer.name;
    matchedCustomerId = customerMatch.customer.id;
    matchedCustomerText = customerMatch.matchedText;
  } else {
    customerName = inferUnknownCustomerName(raw, typeInfo.keyword);
    matchedCustomerText = customerName;
  }

  const item_note = extractItemNote(raw, {
    matchedCustomerText,
    actionKeyword: typeInfo.keyword,
    matchedAmountText: amountInfo.matchedText,
    type: typeInfo.type,
  });

  let confidence = 'low';
  if (matchedCustomerId && typeInfo.explicit && amountInfo.amount > 0) {
    confidence = 'high';
  } else if ((customerName || matchedCustomerId) && amountInfo.amount > 0) {
    confidence = 'medium';
  }

  return {
    valid: true,
    customerName,
    matchedCustomerId,
    type: typeInfo.type,
    amount: amountInfo.amount,
    item_note,
    confidence,
    raw,
  };
}
